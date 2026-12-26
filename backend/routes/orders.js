const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const OrderStatus = require('../models/OrderStatus');
const Payment = require('../models/Payment');
const ShippingAddress = require('../models/ShippingAddress');
const Product = require('../models/Product');
const Review = require('../models/Review');
const { createNotification } = require('../utils/notificationService');
const paymentService = require('../services/paymentService');
const { getConsistentPaymentStatus } = require('../utils/paymentStatusHelper');
const nlpWarningService = require('../services/nlpWarningService');
const { validateBangladeshAddress } = require('../utils/bangladeshAddress');
const {
  acquireCheckoutLock,
  expireCartItems,
  finalizeProductSale,
  hasAvailableCartStock,
  normalizeSelectedCartItemIds,
  releaseCheckoutLocks,
  removeCartItemsForProducts,
} = require('../utils/cartLifecycle');

const getLiveCommissionRate = async () => {
  try {
    const Settings = require('../models/Settings');
    const adminSettings = await Settings.findOne().sort({ updatedAt: -1 }).lean();
    if (adminSettings && adminSettings.platformCommissionRate !== undefined && adminSettings.platformCommissionRate !== null) {
      const rate = Number(adminSettings.platformCommissionRate.$numberDecimal || adminSettings.platformCommissionRate);
      if (Number.isFinite(rate) && rate >= 0) {
        return rate / 100;
      }
    }
  } catch (err) {
    console.error('Error fetching live commission rate:', err);
  }
  return 0.10;
};

const router = express.Router();
router.use(authMiddleware);

const productFields = 'title cover_image price discount_type discount_amount status user_id';

const toNumber = (value) => {
  if (value && typeof value === 'object') {
    if ('$numberDecimal' in value) return Number(value.$numberDecimal);
    if (typeof value.toString === 'function') return Number(value.toString());
  }
  return Number(value);
};

const getEffectivePrice = (product) => {
  const price = Math.max(0, toNumber(product?.price) || 0);
  const amount = Math.max(0, toNumber(product?.discount_amount) || 0);
  const type = String(product?.discount_type || '').toLowerCase();
  if (!price || !amount || !['percentage', 'fixed'].includes(type)) return price;
  const discount = type === 'percentage' ? price * Math.min(amount, 100) / 100 : amount;
  return Math.max(0, price - discount);
};

const generateInvoiceNo = () => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `INV-${ts}-${rand}`;
};

// GET /api/orders — buyer's order history
// GET /api/orders — buyer's order history (returns top-level orders with sub-order details)
router.get('/', async (req, res) => {
  try {
    const orders = await Order.find({ user_id: req.user.id, is_sub_order: { $ne: true } })
      .sort({ createdAt: -1 })
      .populate('order_status_id', 'title')
      .populate('shipping_address_id')
      .populate('payment_id')
      .lean();

    const orderIds = orders.map((o) => o._id);
    const orderProducts = await OrderProduct.find({ order_id: { $in: orderIds } })
      .populate('product_id', productFields)
      .lean();

    const productIds = orderProducts.map((op) => op.product_id?._id || op.product_id);
    const userReviews = await Review.find({ user_id: req.user.id, product_id: { $in: productIds } }).lean();
    const reviewsByProduct = userReviews.reduce((acc, r) => {
      acc[String(r.product_id)] = r;
      return acc;
    }, {});

    const productsByOrder = orderProducts.reduce((acc, op) => {
      const key = String(op.order_id);
      if (!acc[key]) acc[key] = [];
      const pId = String(op.product_id?._id || op.product_id);
      acc[key].push({ ...op, review: reviewsByProduct[pId] || null });
      return acc;
    }, {});

    // Fetch sub-orders for multi-seller checkouts
    const subOrders = await Order.find({ parent_order_id: { $in: orderIds } })
      .populate('order_status_id', 'title')
      .populate('seller_id', 'name email')
      .lean();

    const subOrderIds = subOrders.map((so) => so._id);
    const subOrderProducts = subOrderIds.length > 0
      ? await OrderProduct.find({ order_id: { $in: subOrderIds } }).populate('product_id', productFields).lean()
      : [];

    const subProductsByOrder = subOrderProducts.reduce((acc, op) => {
      const key = String(op.order_id);
      if (!acc[key]) acc[key] = [];
      acc[key].push(op);
      return acc;
    }, {});

    const subOrdersByParent = subOrders.reduce((acc, so) => {
      const pKey = String(so.parent_order_id);
      if (!acc[pKey]) acc[pKey] = [];
      const soMethod = so.payment_id?.payment_method || so.payment_method || 'Cash on Delivery';
      const soOrderStatus = so.order_status_id?.title || 'Pending';
      const soPaymentStatus = getConsistentPaymentStatus(soMethod, soOrderStatus, so.payment_id?.status, so.refund_status || so.payment_id?.refund_status);
      acc[pKey].push({
        ...so,
        payment_method: soMethod,
        payment_status: soPaymentStatus,
        items: subProductsByOrder[String(so._id)] || [],
      });
      return acc;
    }, {});

    const result = orders.map((o) => {
      const pMethod = o.payment_id?.payment_method || o.payment_method || 'Cash on Delivery';
      const oStatus = o.order_status_id?.title || 'Pending';
      const pStatus = getConsistentPaymentStatus(pMethod, oStatus, o.payment_id?.status, o.refund_status || o.payment_id?.refund_status);
      return {
        ...o,
        payment_method: pMethod,
        payment_status: pStatus,
        items: productsByOrder[String(o._id)] || [],
        sub_orders: subOrdersByParent[String(o._id)] || [],
      };
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('Fetch buyer orders error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch orders.' });
  }
});

// GET /api/orders/seller/list — seller's received orders
router.get('/seller/list', async (req, res) => {
  try {
    const sellerProducts = await Product.find({ user_id: req.user.id }).select('_id');
    const sellerProductIds = sellerProducts.map((p) => p._id);

    const orderProducts = await OrderProduct.find({ product_id: { $in: sellerProductIds } })
      .populate('product_id', productFields)
      .lean();

    const orderIds = [...new Set(orderProducts.map((op) => String(op.order_id)))];

    // Fetch orders matching seller_id or order_id
    const orders = await Order.find({
      $or: [
        { seller_id: req.user.id },
        { _id: { $in: orderIds } },
      ],
    })
      .sort({ createdAt: -1 })
      .populate('order_status_id', 'title')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('user_id', 'name email')
      .lean();

    // Filter out parent orders if seller sub-orders exist for this seller
    const filteredOrders = orders.filter((o) => {
      if (o.is_sub_order) return true;
      const hasSubOrderForSeller = orders.some(
        (other) => other.is_sub_order && String(other.parent_order_id) === String(o._id) && String(other.seller_id) === String(req.user.id)
      );
      return !hasSubOrderForSeller;
    });

    const productsByOrder = orderProducts.reduce((acc, op) => {
      const key = String(op.order_id);
      if (!acc[key]) acc[key] = [];
      acc[key].push(op);
      return acc;
    }, {});

    const COMMISSION_RATE = await getLiveCommissionRate();
    const result = filteredOrders.map((o) => {
      const oItems = productsByOrder[String(o._id)] || [];
      const sellerSubtotal = o.subtotal !== undefined
        ? toNumber(o.subtotal)
        : oItems.reduce((sum, item) => sum + (toNumber(item.total_price) || (toNumber(item.price) * (item.quantity || 1)) || 0), 0);

      const shippingCost = o.shipping_cost !== undefined ? toNumber(o.shipping_cost) : 60;
      const adminCommission = o.admin_commission !== undefined
        ? toNumber(o.admin_commission)
        : Math.round(sellerSubtotal * COMMISSION_RATE);
      const sellerPayout = o.seller_payout !== undefined
        ? toNumber(o.seller_payout)
        : (sellerSubtotal + shippingCost - adminCommission);
      const sellerOrderTotal = o.total !== undefined ? toNumber(o.total) : (sellerSubtotal + shippingCost);

      const pMethod = o.payment_id?.payment_method || o.payment_method || 'Cash on Delivery';
      const oStatus = o.order_status_id?.title || 'Pending';
      const pStatus = getConsistentPaymentStatus(pMethod, oStatus, o.payment_id?.status, o.refund_status || o.payment_id?.refund_status);

      return {
        ...o,
        items: oItems,
        seller_subtotal: sellerSubtotal,
        shipping_cost: shippingCost,
        seller_order_total: sellerOrderTotal,
        admin_commission: adminCommission,
        seller_payout: sellerPayout,
        payment_method: pMethod,
        payment_status: pStatus,
      };
    });

    return res.json({
      success: true,
      count: result.length,
      data: result,
    });
  } catch (error) {
    console.error('Fetch seller orders error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch seller orders.' });
  }
});

// GET /api/orders/seller/stats — live seller dashboard statistics
router.get('/seller/stats', async (req, res) => {
  try {
    const sellerProducts = await Product.find({ user_id: req.user.id }).select('_id price').lean();
    const sellerProductIds = sellerProducts.map((p) => p._id);

    const totalProducts = sellerProducts.length;

    // Find all OrderProducts for this seller's products
    const sellerOrderProducts = await OrderProduct.find({ product_id: { $in: sellerProductIds } }).lean();
    const orderIds = [...new Set(sellerOrderProducts.map((op) => String(op.order_id)))];

    // Fetch all related orders matching seller_id or order_id
    const orders = await Order.find({
      $or: [
        { seller_id: req.user.id },
        { _id: { $in: orderIds } },
      ],
    })
      .populate('order_status_id', 'title')
      .populate('payment_id')
      .lean();

    // Filter out parent orders if sub-orders exist for this seller
    const filteredOrders = orders.filter((o) => {
      if (o.is_sub_order) return true;
      const hasSubOrderForSeller = orders.some(
        (other) => other.is_sub_order && String(other.parent_order_id) === String(o._id) && String(other.seller_id) === String(req.user.id)
      );
      return !hasSubOrderForSeller;
    });

    const orderMap = new Map();
    filteredOrders.forEach((o) => {
      orderMap.set(String(o._id), {
        status: o.order_status_id?.title || 'Pending',
        createdAt: new Date(o.createdAt),
      });
    });

    let todaysNet = 0;
    let todaysGross = 0;
    let todaysCommission = 0;

    let thisWeekNet = 0;
    let thisMonthNet = 0;
    let monthlyGross = 0;
    let monthlyCommission = 0;

    let totalNet = 0;
    let totalGross = 0;
    let totalCommission = 0;

    let pendingOrdersCount = 0;
    let completedOrdersCount = 0;
    let pendingPayout = 0;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const currentDay = now.getDay();
    const diffToMon = (currentDay === 0 ? -6 : 1) - currentDay;
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weeklySales = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const yearlySales = { Jan: 0, Feb: 0, Mar: 0, Apr: 0, May: 0, Jun: 0, Jul: 0, Aug: 0, Sep: 0, Oct: 0, Nov: 0, Dec: 0 };
    const monthlyWeeks = { 'Week 1': 0, 'Week 2': 0, 'Week 3': 0, 'Week 4': 0 };

    const COMMISSION_RATE = await getLiveCommissionRate();

    // Group OrderProducts by order_id
    const sellerProductsByOrder = sellerOrderProducts.reduce((acc, op) => {
      const k = String(op.order_id);
      if (!acc[k]) acc[k] = [];
      acc[k].push(op);
      return acc;
    }, {});

    filteredOrders.forEach((o) => {
      const oItems = sellerProductsByOrder[String(o._id)] || [];
      const sellerSubtotal = o.subtotal !== undefined
        ? toNumber(o.subtotal)
        : oItems.reduce((sum, item) => sum + (toNumber(item.total_price) || (toNumber(item.price) * (item.quantity || 1)) || 0), 0);

      const shippingCost = o.shipping_cost !== undefined ? toNumber(o.shipping_cost) : 60;
      const adminCommission = o.admin_commission !== undefined
        ? toNumber(o.admin_commission)
        : Math.round(sellerSubtotal * COMMISSION_RATE);
      const sellerPayout = o.seller_payout !== undefined
        ? toNumber(o.seller_payout)
        : (sellerSubtotal + shippingCost - adminCommission);
      const sellerOrderTotal = o.total !== undefined ? toNumber(o.total) : (sellerSubtotal + shippingCost);

      const status = o.order_status_id?.title || 'Pending';
      const pMethod = o.payment_id?.payment_method || o.payment_method || 'Cash on Delivery';
      const effectivePayStatus = getConsistentPaymentStatus(pMethod, status, o.payment_id?.status, o.refund_status || o.payment_id?.refund_status);
      const orderDate = new Date(o.createdAt || o.purchase_datetime || Date.now());

      if (effectivePayStatus === 'Paid') {
        completedOrdersCount++;
        totalNet += sellerPayout;
        totalGross += sellerOrderTotal;
        totalCommission += adminCommission;

        if (orderDate >= startOfToday) {
          todaysNet += sellerPayout;
          todaysGross += sellerOrderTotal;
          todaysCommission += adminCommission;
        }
        if (orderDate >= startOfWeek) {
          thisWeekNet += sellerPayout;
          const dayName = daysOfWeek[orderDate.getDay()];
          if (weeklySales[dayName] !== undefined) {
            weeklySales[dayName] += sellerPayout;
          }
        }
        if (orderDate >= startOfMonth) {
          thisMonthNet += sellerPayout;
          monthlyGross += sellerOrderTotal;
          monthlyCommission += adminCommission;
          const dayOfMonth = orderDate.getDate();
          if (dayOfMonth <= 7) monthlyWeeks['Week 1'] += sellerPayout;
          else if (dayOfMonth <= 14) monthlyWeeks['Week 2'] += sellerPayout;
          else if (dayOfMonth <= 21) monthlyWeeks['Week 3'] += sellerPayout;
          else monthlyWeeks['Week 4'] += sellerPayout;
        }
        if (orderDate >= startOfYear) {
          const mName = monthNames[orderDate.getMonth()];
          if (yearlySales[mName] !== undefined) {
            yearlySales[mName] += sellerPayout;
          }
        }
      } else if (effectivePayStatus === 'Pending') {
        pendingOrdersCount++;
        pendingPayout += sellerPayout;
      }
    });

    const weeklyData = [
      { day: 'Mon', amount: weeklySales.Mon },
      { day: 'Tue', amount: weeklySales.Tue },
      { day: 'Wed', amount: weeklySales.Wed },
      { day: 'Thu', amount: weeklySales.Thu },
      { day: 'Fri', amount: weeklySales.Fri },
      { day: 'Sat', amount: weeklySales.Sat },
      { day: 'Sun', amount: weeklySales.Sun },
    ];

    const monthlyData = [
      { day: 'Week 1', amount: monthlyWeeks['Week 1'] },
      { day: 'Week 2', amount: monthlyWeeks['Week 2'] },
      { day: 'Week 3', amount: monthlyWeeks['Week 3'] },
      { day: 'Week 4', amount: monthlyWeeks['Week 4'] },
    ];

    const yearlyData = monthNames.map((m) => ({ day: m, amount: yearlySales[m] }));

    let averageRating = 0;
    let reviews = [];
    if (Review) {
      const dbReviews = await Review.find({ product_id: { $in: sellerProductIds } })
        .populate('user_id', 'name avatar')
        .populate('product_id', 'title cover_image sku price')
        .sort({ createdAt: -1 })
        .lean();

      // Check verified purchase across seller's orders
      const userIdsInReviews = dbReviews.map((r) => String(r.user_id?._id || r.user_id)).filter(Boolean);
      const verifiedPurchases = new Set();

      if (userIdsInReviews.length > 0) {
        const buyerOrders = await Order.find({ user_id: { $in: userIdsInReviews } }).select('_id user_id').lean();
        const buyerOrderIds = buyerOrders.map((o) => o._id);
        const userByOrderMap = new Map(buyerOrders.map((o) => [String(o._id), String(o.user_id)]));

        const matchingOrderProducts = await OrderProduct.find({
          order_id: { $in: buyerOrderIds },
          product_id: { $in: sellerProductIds }
        }).lean();

        matchingOrderProducts.forEach((op) => {
          const userId = userByOrderMap.get(String(op.order_id));
          const prodId = String(op.product_id);
          if (userId && prodId) {
            verifiedPurchases.add(`${userId}_${prodId}`);
          }
        });
      }

      reviews = await Promise.all(dbReviews.map(async (r) => {
        const prod = r.product_id || {};
        const uId = String(r.user_id?._id || r.user_id || '');
        const pId = String(r.product_id?._id || r.product_id || '');
        const ml_sentiment = await nlpWarningService.ensureReviewSentiment(r);
        return {
          _id: r._id,
          name: r.user_id?.name || 'Customer',
          av: (r.user_id?.name || 'C').charAt(0).toUpperCase(),
          avatar: r.user_id?.avatar || null,
          rating: r.rating || 5,
          subRatings: r.subRatings || { quality: 5, value: 5, shipping: 5, seller: 5 },
          text: r.comment || r.text || '',
          ml_sentiment,
          createdAt: r.createdAt,
          isVerifiedPurchase: verifiedPurchases.has(`${uId}_${pId}`),
          product: {
            _id: prod._id || pId,
            title: prod.title || 'Product',
            cover_image: prod.cover_image || null,
            sku: prod.sku || (prod._id ? `SKU-${String(prod._id).slice(-6).toUpperCase()}` : 'N/A'),
          }
        };
      }));

      if (reviews.length > 0) {
        const sumRating = reviews.reduce((acc, r) => acc + (r.rating || 0), 0);
        averageRating = Number((sumRating / reviews.length).toFixed(1));
      }
    }

    return res.json({
      success: true,
      data: {
        totalProducts,
        pendingOrders: pendingOrdersCount,
        completedOrders: completedOrdersCount,
        todaysEarnings: todaysNet,
        monthlyRevenue: thisMonthNet,
        totalRevenue: totalNet,
        grossTotalRevenue: totalGross,
        totalAdminCommission: totalCommission,
        todaysSales: todaysNet,
        thisWeekSales: thisWeekNet,
        thisMonthSales: thisMonthNet,
        totalSales: totalNet,
        pendingPayout,
        averageRating,
        totalReviews: reviews.length,
        weeklyData,
        monthlyData,
        yearlyData,
        reviews,
      },
    });
  } catch (error) {
    console.error('Fetch seller stats error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch seller stats.' });
  }
});

// GET /api/orders/:id — single order detail
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order id.' });
    }

    const orderProducts = await OrderProduct.find({ order_id: req.params.id }).populate('product_id', productFields).lean();
    const isSellerOfOrder = orderProducts.some(op => String(op.product_id?.user_id || '') === String(req.user.id));

    const order = await Order.findOne({
      _id: req.params.id,
      ...(isSellerOfOrder ? {} : { $or: [{ user_id: req.user.id }, { seller_id: req.user.id }] })
    })
      .populate('order_status_id', 'title')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('user_id', 'name email')
      .lean();

    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

    const items = orderProducts;

    // Fetch sub-orders if present
    let sub_orders = [];
    if (!order.is_sub_order) {
      const dbSubOrders = await Order.find({ parent_order_id: order._id })
        .populate('order_status_id', 'title')
        .populate('seller_id', 'name email')
        .lean();

      for (const sub of dbSubOrders) {
        const subItems = await OrderProduct.find({ order_id: sub._id })
          .populate('product_id', productFields)
          .lean();
        sub_orders.push({ ...sub, items: subItems });
      }
    }

    const COMMISSION_RATE = await getLiveCommissionRate();
    const sellerSubtotal = order.subtotal !== undefined
      ? toNumber(order.subtotal)
      : items.reduce((sum, item) => sum + (toNumber(item.total_price) || (toNumber(item.price) * (item.quantity || 1)) || 0), 0);

    const shippingCost = order.shipping_cost !== undefined ? toNumber(order.shipping_cost) : 60;
    const adminCommission = order.admin_commission !== undefined
      ? toNumber(order.admin_commission)
      : Math.round(sellerSubtotal * COMMISSION_RATE);
    const sellerPayout = order.seller_payout !== undefined
      ? toNumber(order.seller_payout)
      : (sellerSubtotal + shippingCost - adminCommission);

    const pMethod = order.payment_id?.payment_method || order.payment_method || 'Cash on Delivery';
    const oStatus = order.order_status_id?.title || 'Pending';
    const pStatus = getConsistentPaymentStatus(pMethod, oStatus, order.payment_id?.status, order.refund_status || order.payment_id?.refund_status);

    return res.json({
      success: true,
      data: {
        ...order,
        items,
        sub_orders,
        seller_subtotal: sellerSubtotal,
        shipping_cost: shippingCost,
        admin_commission: adminCommission,
        seller_payout: sellerPayout,
        payment_method: pMethod,
        payment_status: pStatus,
      },
    });
  } catch (error) {
    console.error('Fetch single order error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch order details.' });
  }
});

// POST /api/orders/checkout
router.post('/checkout', async (req, res) => {
  const lockedProductIds = [];
  const createdOrderIds = [];
  let checkoutLockId = null;
  let shippingAddressId = null;
  let checkoutCommitted = false;

  try {
    const body = req.body || {};
    const selectedCartItemIds = normalizeSelectedCartItemIds(body.cart_item_ids);
    if (!selectedCartItemIds) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one valid cart item to check out.',
      });
    }

    const {
      full_name, phone, address_line_1, address_line_2,
      city, district, state, postal_area, postal_code, country,
      payment_method,
    } = body;

    const requiredFields = [
      ['full_name', 'full name'],
      ['phone', 'phone number'],
      ['address_line_1', 'address line 1'],
      ['payment_method', 'payment method'],
    ];
    const missing = requiredFields
      .filter(([field]) => typeof body[field] !== 'string' || !body[field].trim())
      .map(([, label]) => label);
    if (missing.length) {
      return res.status(400).json({
        success: false,
        message: `Please provide the following required information: ${missing.join(', ')}.`,
      });
    }

    if ((address_line_2 != null && typeof address_line_2 !== 'string')
      || (postal_area != null && typeof postal_area !== 'string')
      || (postal_code != null && typeof postal_code !== 'string')) {
      return res.status(400).json({
        success: false,
        message: 'Address line 2, postal area, and postal code must be text values.',
      });
    }

    const normalizedName = full_name.trim();
    const normalizedAddressLine1 = address_line_1.trim();
    const normalizedAddressLine2 = typeof address_line_2 === 'string' ? address_line_2.trim() : '';
    const normalizedPostalCode = typeof postal_code === 'string' ? postal_code.trim() : '';
    if (normalizedName.length > 100 || normalizedAddressLine1.length > 250 || normalizedAddressLine2.length > 250) {
      return res.status(400).json({
        success: false,
        message: 'Name and address lines must be within their allowed lengths.',
      });
    }
    if (normalizedPostalCode && !/^\d{4}$/.test(normalizedPostalCode)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid 4-digit Bangladesh postal code.',
      });
    }

    const addressValidation = validateBangladeshAddress({
      state, district, city, postal_area, postal_code, country,
    });
    if (addressValidation.error) {
      return res.status(400).json({ success: false, message: addressValidation.error });
    }

    const normalizedPhone = phone.trim().replace(/\s/g, '');
    if (!/^01[3-9]\d{8}$/.test(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX).',
      });
    }

    const ALLOWED_METHODS = ['Cash on Delivery', 'Stripe', 'bKash', 'Nagad'];
    if (!ALLOWED_METHODS.includes(payment_method)) {
      return res.status(400).json({ success: false, message: 'Invalid payment method.' });
    }

    // ── Idempotency Guard ──────────────────────────────────────
    // Block duplicate orders from the same user within 5 minutes
    const IDEMPOTENCY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
    const recentOrder = await Order.findOne({
      user_id: req.user.id,
      createdAt: { $gte: new Date(Date.now() - IDEMPOTENCY_WINDOW_MS) },
    }).sort({ createdAt: -1 }).lean();

    if (recentOrder) {
      const secondsAgo = Math.round((Date.now() - new Date(recentOrder.createdAt).getTime()) / 1000);
      const waitSecs = Math.max(0, Math.ceil((IDEMPOTENCY_WINDOW_MS - (Date.now() - new Date(recentOrder.createdAt).getTime())) / 1000));
      return res.status(429).json({
        success: false,
        message: `You already placed an order ${secondsAgo}s ago (#${recentOrder.invoice_no}). Please wait ${waitSecs} more second(s) before placing another order.`,
        existingOrderId: recentOrder._id,
        retryAfterSeconds: waitSecs,
      });
    }

    // Load cart
    const cart = await Cart.findOne({ user_id: req.user.id });
    if (!cart) {
      return res.status(400).json({ success: false, message: 'Your cart is empty.' });
    }

    await expireCartItems(cart._id);
    const cartItems = await CartItem.find({
      cart_id: cart._id,
      _id: { $in: selectedCartItemIds },
    })
      .populate('product_id', productFields);

    if (!cartItems.length) {
      return res.status(409).json({
        success: false,
        message: 'Your selected cart items are no longer available. Refresh your cart and select items again.',
      });
    }
    if (cartItems.length !== selectedCartItemIds.length) {
      return res.status(409).json({
        success: false,
        message: 'One or more selected items have expired or are no longer in your cart. Refresh and select items again.',
      });
    }

    if (!hasAvailableCartStock(cartItems)) {
      const soldProductIds = cartItems
        .filter((item) => item.product_id?.status === 3)
        .map((item) => item.product_id._id);
      if (soldProductIds.length) await removeCartItemsForProducts(soldProductIds);
      return res.status(409).json({
        success: false,
        message: 'Some products in your cart are sold out or exceed the available stock. Refresh your cart before placing the order.',
      });
    }

    // Verify no self-purchase
    const selfPurchase = cartItems.filter(
      (item) => item.product_id && item.product_id.user_id && item.product_id.user_id.toString() === req.user.id
    );
    if (selfPurchase.length) {
      return res.status(400).json({
        success: false,
        message: 'You cannot purchase your own product.',
      });
    }

    // Load live admin settings
    const Settings = require('../models/Settings');
    let adminSettings = await Settings.findOne().sort({ updatedAt: -1 });

    const dRate = adminSettings?.domesticRate ? Number(adminSettings.domesticRate.$numberDecimal || adminSettings.domesticRate) : 60;
    const eRate = adminSettings?.expressRate ? Number(adminSettings.expressRate.$numberDecimal || adminSettings.expressRate) : (adminSettings?.internationalRate ? Number(adminSettings.internationalRate.$numberDecimal || adminSettings.internationalRate) : 120);
    const fsEnabled = adminSettings?.freeShippingEnabled !== undefined ? Boolean(adminSettings.freeShippingEnabled) : true;
    const fsThreshold = adminSettings?.freeShippingThreshold ? Number(adminSettings.freeShippingThreshold.$numberDecimal || adminSettings.freeShippingThreshold) : 5000;
    const taxEnabled = adminSettings?.taxEnabled !== undefined ? Boolean(adminSettings.taxEnabled) : true;
    const defaultTaxRate = adminSettings?.defaultTaxRate ? Number(adminSettings.defaultTaxRate.$numberDecimal || adminSettings.defaultTaxRate) : 8.5;

    // Group cart items by seller
    const sellerGroups = {};
    for (const item of cartItems) {
      const sellerId = item.product_id?.user_id ? item.product_id.user_id.toString() : 'unknown';
      if (!sellerGroups[sellerId]) sellerGroups[sellerId] = [];
      sellerGroups[sellerId].push(item);
    }

    const isExpressChoice = (req.body.shipping_method || '').toLowerCase() === 'express';
    const chosenRate = isExpressChoice ? eRate : dRate;
    const shipping_method_name = isExpressChoice ? 'Express Delivery' : 'Standard Shipping';
    const platformCommRate = adminSettings?.platformCommissionRate ? Number(adminSettings.platformCommissionRate.$numberDecimal || adminSettings.platformCommissionRate) : 10;
    const COMMISSION_RATE = platformCommRate / 100;

    const sellerCalculations = [];
    let combinedSubtotal = 0;
    let combinedShippingCost = 0;
    let combinedTaxAmount = 0;
    let combinedAdminCommission = 0;
    let combinedSellerPayout = 0;

    for (const sId of Object.keys(sellerGroups)) {
      const sItems = sellerGroups[sId];
      const sSubtotal = sItems.reduce((sum, item) => sum + getEffectivePrice(item.product_id) * (item.quantity || 1), 0);
      const sFreeShipping = fsEnabled && sSubtotal >= fsThreshold;
      const sShippingCost = sFreeShipping ? 0 : chosenRate;
      const sTaxAmount = taxEnabled ? Math.round(sSubtotal * (defaultTaxRate / 100)) : 0;
      const sAdminCommission = Math.round(sSubtotal * COMMISSION_RATE); // 10% strictly on product subtotal
      const sSellerPayout = sSubtotal + sShippingCost - sAdminCommission;
      const sTotal = sSubtotal + sShippingCost + sTaxAmount;

      combinedSubtotal += sSubtotal;
      combinedShippingCost += sShippingCost;
      combinedTaxAmount += sTaxAmount;
      combinedAdminCommission += sAdminCommission;
      combinedSellerPayout += sSellerPayout;

      sellerCalculations.push({
        sellerId: sId,
        items: sItems,
        subtotal: sSubtotal,
        shippingCost: sShippingCost,
        taxAmount: sTaxAmount,
        adminCommission: sAdminCommission,
        sellerPayout: sSellerPayout,
        total: sTotal,
      });
    }

    const combinedTotal = combinedSubtotal + combinedShippingCost + combinedTaxAmount;

    // Get/create default "Pending" order status
    let pendingStatus = await OrderStatus.findOne({ title: 'Pending' });
    if (!pendingStatus) {
      pendingStatus = await OrderStatus.create({ title: 'Pending', description: 'Order placed, awaiting processing' });
    }

    checkoutLockId = new mongoose.Types.ObjectId().toString();
    const productIds = [...new Set(cartItems.map((item) => String(item.product_id._id)))];
    for (const productId of productIds) {
      const lockedProduct = await acquireCheckoutLock(productId, checkoutLockId);
      if (!lockedProduct) {
        await releaseCheckoutLocks(lockedProductIds, checkoutLockId);
        lockedProductIds.length = 0;

        const latestProduct = await Product.findById(productId).select('status').lean();
        if (latestProduct?.status === 3) {
          await removeCartItemsForProducts([productId]);
          return res.status(409).json({
            success: false,
            message: 'A product in your cart has just sold out and was removed. Please refresh your cart.',
          });
        }
        return res.status(409).json({
          success: false,
          message: 'A product in your cart is currently being checked out or is no longer available. Please refresh and try again.',
        });
      }
      lockedProductIds.push(lockedProduct._id);
    }

    // Create shipping address
    const shippingAddress = await ShippingAddress.create({
      user_id: req.user.id,
      full_name: normalizedName,
      phone: normalizedPhone,
      address_line_1: normalizedAddressLine1,
      address_line_2: normalizedAddressLine2 || null,
      city: addressValidation.city,
      district: addressValidation.district,
      state: addressValidation.division,
      postal_area: addressValidation.postal_area,
      postal_code: addressValidation.postal_code,
      country: addressValidation.country,
    });
    shippingAddressId = shippingAddress._id;

    let mainOrder = null;
    const isMultiSeller = sellerCalculations.length > 1;

    if (!isMultiSeller) {
      // ── Single Seller Checkout ──
      const sData = sellerCalculations[0];
      mainOrder = await Order.create({
        invoice_no: generateInvoiceNo(),
        user_id: req.user.id,
        seller_id: sData.sellerId !== 'unknown' ? sData.sellerId : null,
        parent_order_id: null,
        is_sub_order: false,
        shipping_address_id: shippingAddress._id,
        subtotal: sData.subtotal,
        shipping_cost: sData.shippingCost,
        shipping_method: shipping_method_name,
        tax_amount: sData.taxAmount,
        tax_rate: taxEnabled ? defaultTaxRate : 0,
        total: sData.total,
        admin_commission: sData.adminCommission,
        seller_payout: sData.sellerPayout,
        order_status_id: pendingStatus._id,
      });
      createdOrderIds.push(mainOrder._id);

      await OrderProduct.insertMany(
        sData.items.map((item) => ({
          order_id: mainOrder._id,
          product_id: item.product_id._id,
          quantity: item.quantity || 1,
          price: getEffectivePrice(item.product_id),
          total_price: getEffectivePrice(item.product_id) * (item.quantity || 1),
        }))
      );
    } else {
      // ── Multi Seller Checkout ──
      const mainInvoiceNo = generateInvoiceNo();
      // 1. Create Parent Order for Buyer Combined Payment
      mainOrder = await Order.create({
        invoice_no: mainInvoiceNo,
        user_id: req.user.id,
        seller_id: null,
        parent_order_id: null,
        is_sub_order: false,
        shipping_address_id: shippingAddress._id,
        subtotal: combinedSubtotal,
        shipping_cost: combinedShippingCost,
        shipping_method: shipping_method_name,
        tax_amount: combinedTaxAmount,
        tax_rate: taxEnabled ? defaultTaxRate : 0,
        total: combinedTotal,
        admin_commission: combinedAdminCommission,
        seller_payout: combinedSellerPayout,
        order_status_id: pendingStatus._id,
      });
      createdOrderIds.push(mainOrder._id);

      // Insert OrderProducts for parent order (so buyer order details load cleanly)
      await OrderProduct.insertMany(
        cartItems.map((item) => ({
          order_id: mainOrder._id,
          product_id: item.product_id._id,
          quantity: item.quantity || 1,
          price: getEffectivePrice(item.product_id),
          total_price: getEffectivePrice(item.product_id) * (item.quantity || 1),
        }))
      );

      // 2. Create Seller-wise Sub-Orders
      for (let idx = 0; idx < sellerCalculations.length; idx++) {
        const sData = sellerCalculations[idx];
        const subOrder = await Order.create({
          invoice_no: `${mainInvoiceNo}-${idx + 1}`,
          user_id: req.user.id,
          seller_id: sData.sellerId !== 'unknown' ? sData.sellerId : null,
          parent_order_id: mainOrder._id,
          is_sub_order: true,
          shipping_address_id: shippingAddress._id,
          subtotal: sData.subtotal,
          shipping_cost: sData.shippingCost,
          shipping_method: shipping_method_name,
          tax_amount: sData.taxAmount,
          tax_rate: taxEnabled ? defaultTaxRate : 0,
          total: sData.total,
          admin_commission: sData.adminCommission,
          seller_payout: sData.sellerPayout,
          order_status_id: pendingStatus._id,
        });
        createdOrderIds.push(subOrder._id);

        await OrderProduct.insertMany(
          sData.items.map((item) => ({
            order_id: subOrder._id,
            product_id: item.product_id._id,
            quantity: item.quantity || 1,
            price: getEffectivePrice(item.product_id),
            total_price: getEffectivePrice(item.product_id) * (item.quantity || 1),
          }))
        );

        const subPayment = await Payment.create({
          order_id: subOrder._id,
          payment_method,
          amount: subOrder.total,
          status: payment_method === 'Stripe' && req.body.payment_intent_id ? 'Paid' : 'Pending',
          transaction_id: req.body.payment_intent_id || req.body.transaction_id || null,
        });
        await Order.findByIdAndUpdate(subOrder._id, { payment_id: subPayment._id });
      }
    }

    const isStripePaid = payment_method === 'Stripe' && Boolean(req.body.payment_intent_id);
    const paymentStatus = isStripePaid ? 'Paid' : 'Pending';

    // Create Payment record for main order
    const payment = await Payment.create({
      order_id: mainOrder._id,
      payment_method,
      amount: mainOrder.total,
      status: paymentStatus,
      transaction_id: req.body.payment_intent_id || req.body.transaction_id || null,
    });

    await Order.findByIdAndUpdate(mainOrder._id, { payment_id: payment._id });

    const saleUpdate = await finalizeProductSale(lockedProductIds, checkoutLockId);
    const markedSoldCount = saleUpdate.modifiedCount !== undefined
      ? saleUpdate.modifiedCount
      : saleUpdate.nModified;
    if (markedSoldCount !== lockedProductIds.length) {
      const error = new Error('Stock availability changed while placing your order. Please refresh your cart and try again.');
      error.statusCode = 409;
      throw error;
    }
    checkoutCommitted = true;
    lockedProductIds.length = 0;

    // Clear cart
    await CartItem.deleteMany({
      cart_id: cart._id,
      _id: { $in: selectedCartItemIds },
    });

    const soldProductIds = cartItems.map((item) => item.product_id._id).filter(Boolean);
    await removeCartItemsForProducts(soldProductIds);
    console.log(`[Auto-Sold] ${soldProductIds.length} product(s) marked as Sold (status: 3) after order placement.`);

    const order = mainOrder;
    const total = mainOrder.total;
    const isCOD = payment_method === 'Cash on Delivery';

    // ── Buyer Notifications ────────────────────────────────────
    if (isCOD) {
      // COD: inform buyer that order is placed and pending seller confirmation
      await createNotification({
        recipientId: req.user.id,
        recipientRole: 'buyer',
        type: 'order_placed',
        title: '🛍️ Order Placed',
        message: `Your order #${order.invoice_no} has been placed successfully with Cash on Delivery and is pending seller confirmation.`,
        link: '/buyer/orders',
      });
    } else {
      // Instant payment: order placed + payment confirmed
      await createNotification({
        recipientId: req.user.id,
        recipientRole: 'buyer',
        type: 'order_placed',
        title: '🛍️ Order Placed',
        message: `Your order #${order.invoice_no} has been placed successfully via ${payment_method} and is pending seller confirmation.`,
        link: '/buyer/orders',
      });
      await createNotification({
        recipientId: req.user.id,
        recipientRole: 'buyer',
        type: 'payment_success',
        title: '💳 Payment Successful',
        message: `Payment of ৳${total} confirmed via ${payment_method} for order #${order.invoice_no}.`,
        link: '/buyer/orders',
      });
    }

    // ── Seller Notifications ───────────────────────────────────
    const sellerIds = [...new Set(
      cartItems
        .map((item) => item.product_id?.user_id?.toString())
        .filter(Boolean)
    )];

    for (const sellerId of sellerIds) {
      await createNotification({
        recipientId: sellerId,
        recipientRole: 'seller',
        type: 'new_order',
        title: '📦 New Order Received',
        message: isCOD
          ? `New COD order #${order.invoice_no} received. Total amount: ৳${total}.`
          : `New order #${order.invoice_no} received. Total amount: ৳${total} via ${payment_method}.`,
        link: '/seller-dashboard',
      });
    }

    // ── Admin Notification ─────────────────────────────────────
    await createNotification({
      recipientRole: 'admin',
      type: 'new_order',
      title: 'New Order Placed',
      message: `Order #${order.invoice_no} was placed for ৳${total} via ${payment_method}.`,
      link: '/admin',
    });


    const populatedOrder = await Order.findById(order._id)
      .populate('order_status_id', 'title')
      .populate('shipping_address_id')
      .populate('payment_id')
      .lean();

    const items = await OrderProduct.find({ order_id: order._id })
      .populate('product_id', productFields)
      .lean();

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully.',
      data: { ...populatedOrder, items },
    });
  } catch (error) {
    console.error('Checkout error:', error);
    if (!checkoutCommitted) {
      if (lockedProductIds.length) {
        try {
          await releaseCheckoutLocks(lockedProductIds, checkoutLockId);
        } catch (releaseError) {
          console.error('Checkout stock lock release error:', releaseError);
        }
      }
      if (createdOrderIds.length) {
        const cleanupOperations = [
          OrderProduct.deleteMany({ order_id: { $in: createdOrderIds } }),
          Payment.deleteMany({ order_id: { $in: createdOrderIds } }),
          Order.deleteMany({ _id: { $in: createdOrderIds } }),
        ];
        if (shippingAddressId) {
          cleanupOperations.push(ShippingAddress.deleteOne({ _id: shippingAddressId }));
        }
        try {
          await Promise.all(cleanupOperations);
        } catch (cleanupError) {
          console.error('Failed checkout order cleanup error:', cleanupError);
        }
      }
    }
    const statusCode = error.statusCode === 409 ? 409 : 500;
    return res.status(statusCode).json({
      success: false,
      message: error.message || 'Could not place order. Please try again.',
    });
  }
});

// PATCH /api/orders/:id/status — seller updates order status
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) return res.status(400).json({ success: false, message: 'Status is required.' });

    const ALLOWED_TRANSITIONS = ['Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
    if (!ALLOWED_TRANSITIONS.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status. Allowed: ${ALLOWED_TRANSITIONS.join(', ')}` });
    }

    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order id.' });
    }

    // Fetch the order first to get buyer's user_id (raw ObjectId, before any populate)
    const existingOrder = await Order.findById(req.params.id).select('user_id invoice_no').lean();
    if (!existingOrder) return res.status(404).json({ success: false, message: 'Order not found.' });

    const buyerUserId = existingOrder.user_id; // raw ObjectId
    const invoiceNo = existingOrder.invoice_no;

    // Verify seller owns at least one product in this order
    const sellerProducts = await Product.find({ user_id: req.user.id }).select('_id');
    const sellerProductIds = new Set(sellerProducts.map((p) => p._id.toString()));

    const orderItems = await OrderProduct.find({ order_id: req.params.id }).lean();
    const belongsToSeller = orderItems.some((item) =>
      sellerProductIds.has(item.product_id?.toString())
    );

    if (!belongsToSeller) {
      return res.status(403).json({ success: false, message: 'You are not authorized to update this order.' });
    }

    // If order is Cancelled → route through central cancellation & refund email workflow
    if (status === 'Cancelled') {
      const { processOrderCancellationAndRefund } = require('../services/cancellationService');
      const cancelResult = await processOrderCancellationAndRefund({
        orderId: req.params.id,
        cancelledBy: 'seller',
        reason: req.body.cancellation_reason || req.body.reason || 'Order cancelled by seller',
        restoreProducts: true,
        autoEmail: true,
      });

      const finalOrder = await Order.findById(req.params.id)
        .populate('order_status_id', 'title')
        .populate('shipping_address_id')
        .populate('payment_id')
        .lean();

      return res.json({
        success: true,
        message: 'Order status updated to Cancelled.',
        data: finalOrder,
      });
    }

    // Find or create the target status
    let statusDoc = await OrderStatus.findOne({ title: status });
    if (!statusDoc) {
      statusDoc = await OrderStatus.create({ title: status, description: `Order ${status.toLowerCase()}` });
    }

    const updateFields = { order_status_id: statusDoc._id };
    if (req.body.tracking_number !== undefined) {
      updateFields.tracking_number = String(req.body.tracking_number).trim();
    }

    const updatedOrder = await Order.findByIdAndUpdate(
      req.params.id,
      updateFields,
      { new: true }
    ).populate('order_status_id', 'title').lean();

    if (!updatedOrder) return res.status(404).json({ success: false, message: 'Order not found.' });

    // If updating a sub-order, synchronize parent order status based on all sub-orders
    if (updatedOrder.is_sub_order && updatedOrder.parent_order_id) {
      try {
        const siblingSubOrders = await Order.find({ parent_order_id: updatedOrder.parent_order_id })
          .populate('order_status_id', 'title')
          .lean();
        const siblingTitles = siblingSubOrders.map((so) => so.order_status_id?.title || 'Pending');

        let targetParentTitle = null;
        if (siblingTitles.every((t) => t === 'Delivered')) {
          targetParentTitle = 'Delivered';
        } else if (siblingTitles.every((t) => t === 'Cancelled')) {
          targetParentTitle = 'Cancelled';
        } else if (siblingTitles.some((t) => ['Shipped', 'Delivered'].includes(t))) {
          targetParentTitle = 'Shipped';
        } else if (siblingTitles.some((t) => ['Processing', 'Confirmed'].includes(t))) {
          targetParentTitle = 'Processing';
        }

        if (targetParentTitle) {
          let parentStatusDoc = await OrderStatus.findOne({ title: targetParentTitle });
          if (!parentStatusDoc) {
            parentStatusDoc = await OrderStatus.create({ title: targetParentTitle, description: `Order ${targetParentTitle.toLowerCase()}` });
          }
          await Order.findByIdAndUpdate(updatedOrder.parent_order_id, { order_status_id: parentStatusDoc._id });

          // Synchronize parent order's Payment document status consistently
          const parentPayment = await Payment.findOne({ order_id: updatedOrder.parent_order_id });
          if (parentPayment) {
            const newParentPayStatus = getConsistentPaymentStatus(parentPayment.payment_method, targetParentTitle, parentPayment.status, parentPayment.refund_status);
            if (parentPayment.status !== newParentPayStatus) {
              parentPayment.status = newParentPayStatus;
              await parentPayment.save();
            }
          }
        }
      } catch (syncErr) {
        console.error('Parent status sync error:', syncErr);
      }
    }

    // Send notification to buyer using the raw buyerUserId (ObjectId)
    const notifMap = {
      Confirmed: { type: 'order_confirmed', title: 'Order Confirmed', msg: `Your order #${invoiceNo} has been confirmed by the seller.` },
      Processing: { type: 'order_processing', title: 'Order Processing', msg: `Your order #${invoiceNo} is now being processed.` },
      Shipped: { type: 'order_shipped', title: 'Order Shipped', msg: `Your order #${invoiceNo} has been shipped and is on its way!` },
      Delivered: { type: 'order_delivered', title: 'Order Delivered', msg: `Your order #${invoiceNo} has been delivered. Enjoy your purchase!` },
      Cancelled: { type: 'order_cancelled', title: 'Order Cancelled', msg: `Your order #${invoiceNo} has been cancelled by the seller.` },
    };

    // Synchronize Payment status consistently with Order status & Payment Method
    try {
      const payment = await Payment.findOne({ order_id: req.params.id });
      if (payment) {
        const newPaymentStatus = getConsistentPaymentStatus(payment.payment_method, status, payment.status, payment.refund_status);
        if (payment.status !== newPaymentStatus) {
          payment.status = newPaymentStatus;
          await payment.save();
        }
      }
    } catch (payErr) {
      console.error('Error updating payment status for order:', payErr);
    }

    const notif = notifMap[status];
    if (notif && buyerUserId) {
      try {
        await createNotification({
          recipientId: buyerUserId,
          recipientRole: 'buyer',
          type: notif.type,
          title: notif.title,
          message: notif.msg,
          link: '/buyer/orders',
        });

        // When order is Delivered: notify buyer + sellers about payment completion if payment is Paid
        if (status === 'Delivered') {
          const payment = await Payment.findOne({ order_id: req.params.id });
          if (payment && payment.status === 'Paid') {
            const paymentAmt = payment.amount || updatedOrder.total;
            const isCOD = String(payment.payment_method || '').toLowerCase().includes('cash') || String(payment.payment_method || '').toLowerCase().includes('cod');

            // Buyer notification
            await createNotification({
              recipientId: buyerUserId,
              recipientRole: 'buyer',
              type: 'payment_received',
              title: isCOD ? '💰 Payment Collected' : '💰 Payment Received',
              message: isCOD
                ? `Cash payment of ৳${paymentAmt} was collected for order #${invoiceNo}.`
                : `Payment of ৳${paymentAmt} for order #${invoiceNo} has been finalized.`,
              link: '/buyer/orders',
            });

            // Seller notification(s)
            const orderSellers = [...new Set(
              orderItems.map((item) => item.product_id?.user_id?.toString() || item.product_id?.toString()).filter(Boolean)
            )];
            for (const sellerId of orderSellers) {
              await createNotification({
                recipientId: sellerId,
                recipientRole: 'seller',
                type: 'payment_received',
                title: isCOD ? '💰 Payment Collected' : '💰 Payment Received',
                message: isCOD
                  ? `Cash payment of ৳${paymentAmt} was collected for order #${invoiceNo}.`
                  : `Payment of ৳${paymentAmt} for order #${invoiceNo} has been finalized.`,
                link: '/seller-dashboard',
              });
            }
          }
        }

        console.log(`[Notification] Sent "${notif.title}" to buyer ${buyerUserId}`);
      } catch (notifErr) {
        console.error('[Notification] Failed to send buyer notification:', notifErr.message);
      }
    }

    // ── Generate & Email Order Confirmation PDF Invoice once Seller Confirms ──
    const CONFIRMED_STATUSES = ['Confirmed', 'Processing', 'Shipped', 'Delivered'];
    if (CONFIRMED_STATUSES.includes(status)) {
      try {
        const targetOrderId = updatedOrder.parent_order_id || updatedOrder._id;
        const { generateAndSendInvoice } = require('../services/invoiceService');
        await generateAndSendInvoice(targetOrderId);
      } catch (invoiceErr) {
        console.error('[Invoice Service] Failed to send order confirmation invoice PDF:', invoiceErr.message);
      }
    }


    return res.json({ success: true, message: `Order status updated to ${status}.`, data: updatedOrder });
  } catch (error) {
    console.error('Update order status error:', error);
    return res.status(500).json({ success: false, message: 'Could not update order status.' });
  }
});

// POST /api/orders/:orderId/items/:productId/review
router.post('/:orderId/items/:productId/review', async (req, res) => {
  try {
    const { orderId, productId } = req.params;
    const { rating, comment, subRatings } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Valid rating between 1 and 5 is required.' });
    }

    if (!mongoose.Types.ObjectId.isValid(orderId) || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: 'Invalid order or product ID.' });
    }

    // Verify order belongs to user
    const order = await Order.findOne({ _id: orderId, user_id: req.user.id }).populate('order_status_id', 'title');
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (order.order_status_id?.title !== 'Delivered') {
      return res.status(400).json({ success: false, message: 'You can only review delivered items.' });
    }

    // Verify product is in this order
    const orderItems = await OrderProduct.find({ order_id: orderId, product_id: productId });
    if (!orderItems.length) {
      return res.status(400).json({ success: false, message: 'Product not found in this order.' });
    }

    const ml_sentiment = await nlpWarningService.predictSentiment(comment, rating);

    // Check if review already exists for this product by this user
    let review = await Review.findOne({ product_id: productId, user_id: req.user.id });
    if (review) {
      review.rating = Number(rating);
      review.comment = comment || '';
      if (subRatings) review.subRatings = subRatings;
      review.ml_sentiment = ml_sentiment;
      review.sentiment_version = nlpWarningService.SENTIMENT_VERSION;
      review.sentiment_version = nlpWarningService.SENTIMENT_VERSION;
      await review.save();
      // Fire NLP warning processing asynchronously (non-blocking)
      nlpWarningService.processReview(review, productId).catch((e) =>
        console.error('[NLP Warning] processReview error (update):', e.message)
      );
      return res.status(200).json({ success: true, message: 'Review updated successfully!', review });
    }

    review = new Review({
      product_id: productId,
      user_id: req.user.id,
      rating: Number(rating),
      comment: comment || '',
      subRatings: subRatings || undefined,
      ml_sentiment,
      sentiment_version: nlpWarningService.SENTIMENT_VERSION,
      sentiment_version: nlpWarningService.SENTIMENT_VERSION,
    });

    await review.save();

    // Fire NLP warning processing asynchronously (non-blocking)
    nlpWarningService.processReview(review, productId).catch((e) =>
      console.error('[NLP Warning] processReview error (new):', e.message)
    );

    return res.status(201).json({ success: true, message: 'Review submitted successfully!', review });
  } catch (error) {
    console.error('Submit review error:', error);
    return res.status(500).json({ success: false, message: 'Error: ' + error.message });
  }
});

// GET /api/orders/:id/invoice — Download order invoice PDF
router.get('/:id/invoice', authMiddleware, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user_id')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('order_status_id');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    // Verify ownership (only buyer can download their invoice)
    const buyerId = String(order.user_id?._id || order.user_id);
    if (buyerId !== String(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to download this invoice.' });
    }

    const statusTitle = order.order_status_id?.title || 'Pending';
    if (statusTitle === 'Pending' || statusTitle === 'Cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Order Confirmation PDF is not available until the seller confirms the order.'
      });
    }

    const orderProducts = await OrderProduct.find({ order_id: order._id }).populate('product_id');

    const { generateInvoicePDF } = require('../utils/pdfGenerator');
    const pdfBuffer = await generateInvoicePDF(order, orderProducts);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=Invoice_${order.invoice_no}.pdf`);
    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Download Invoice Error:', error);
    return res.status(500).json({ success: false, message: 'Could not generate invoice.' });
  }
});

// GET /api/orders/:id/cancellation-pdf — Download order cancellation notice PDF
router.get('/:id/cancellation-pdf', authMiddleware, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user_id')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('order_status_id');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const buyerId = String(order.user_id?._id || order.user_id);
    const sellerId = String(order.seller_id?._id || order.seller_id);
    const currentUserId = String(req.user.id);

    const isBuyer = buyerId === currentUserId;
    const isSeller = sellerId === currentUserId;
    const isAdmin = req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));

    if (!isBuyer && !isSeller && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to download this cancellation notice.' });
    }

    const statusTitle = order.order_status_id?.title || 'Pending';
    if (statusTitle !== 'Cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Cancellation notice is only available for cancelled orders.'
      });
    }

    const orderProducts = await OrderProduct.find({ order_id: order._id }).populate('product_id');
    const { generateCancellationPDF } = require('../utils/pdfGenerator');
    const pdfBuffer = await generateCancellationPDF(order, orderProducts, {
      cancelledBy: order.cancelledBy,
      reason: order.cancellation_reason,
      cancelledAt: order.cancelledAt,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=Cancellation_${order.invoice_no}.pdf`);
    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Download Cancellation PDF Error:', error);
    return res.status(500).json({ success: false, message: 'Could not generate cancellation notice PDF.' });
  }
});

// GET /api/orders/:id/refund-pdf — Download refund confirmation PDF
router.get('/:id/refund-pdf', authMiddleware, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user_id')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('order_status_id');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const buyerId = String(order.user_id?._id || order.user_id);
    const sellerId = String(order.seller_id?._id || order.seller_id);
    const currentUserId = String(req.user.id);

    const isBuyer = buyerId === currentUserId;
    const isSeller = sellerId === currentUserId;
    const isAdmin = req.user.role === 'admin' || (Array.isArray(req.user.roles) && req.user.roles.includes('admin'));

    if (!isBuyer && !isSeller && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to download this refund confirmation.' });
    }

    const isRefunded = order.refund_status === 'Refunded' || order.payment_id?.status === 'Refunded';
    if (!isRefunded) {
      return res.status(400).json({
        success: false,
        message: 'Refund confirmation PDF is only available after refund has successfully completed.'
      });
    }

    const orderProducts = await OrderProduct.find({ order_id: order._id }).populate('product_id');
    const { generateRefundPDF } = require('../utils/pdfGenerator');
    const pdfBuffer = await generateRefundPDF(order, orderProducts, {
      refundId: order.refund_transaction_id || order.payment_id?.refund_id,
      refundAmount: order.refund_amount,
      refundDate: order.refund_datetime,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=Refund_${order.invoice_no}.pdf`);
    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Download Refund PDF Error:', error);
    return res.status(500).json({ success: false, message: 'Could not generate refund confirmation PDF.' });
  }
});

module.exports = router;
