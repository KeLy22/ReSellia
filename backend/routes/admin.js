const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const User = require('../models/User');
const Role = require('../models/Role');
const Product = require('../models/Product');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const Payment = require('../models/Payment');
const Brand = require('../models/Brand');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Type = require('../models/Type');
const Variant = require('../models/Variant');
const VariantOption = require('../models/VariantOption');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const { getConsistentPaymentStatus } = require('../utils/paymentStatusHelper');
const nlpWarningService = require('../services/nlpWarningService');
const { handleSellerBlock, unblockSellerProducts } = require('../services/sellerBlockService');
const { correctSellerWarningForRemovedReview } = require('../services/reviewModerationService');
const {
  buildOrderStatusBreakdown,
  buildSellerWisePaymentEntries,
  buildRevenueCharts,
  buildSellerPerformance,
  getCommissionAmount,
  getGrossAmount,
  isFinanciallyEligible,
  isTestRecord,
  getOrderDate,
  getOrderStatus,
  toNumber,
} = require('../utils/adminAnalytics');
const {
  buildAdminUserCounts,
  buildRolePrefixMap,
  getAdminSellerDirectory,
  getAdminUserDirectory,
} = require('../utils/adminUserDirectory');

const router = express.Router();
router.use(authMiddleware);

// Flexible Admin Authorization Middleware
const adminOnly = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).populate('role_id').lean();
    const isAdmin = user && (
      user.role_id?.prefix === 'admin' ||
      user.role === 'admin' ||
      (Array.isArray(user.roles) && user.roles.includes('admin'))
    );
    if (!isAdmin) {
      return res.status(403).json({ success: false, message: 'Access denied: Admin role required' });
    }
    req.adminUser = user;
    next();
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Authorization check failed' });
  }
};

const COMMISSION_RATE = 0.10;

function isDashboardTestProduct(product) {
  const title = String(product?.title || '').trim();
  const slug = String(product?.slug || '').trim();
  const sellerName = String(product?.user_id?.name || '').trim();
  const sellerEmail = String(product?.user_id?.email || '').toLowerCase();
  return /^Gold Ring \d{10,}$/i.test(title)
    || /^gold-ring-\d{10,}$/i.test(slug)
    || /^Test Seller/i.test(sellerName)
    || sellerEmail.includes('@example.com');
}

// Helper to compute statistics payload
async function buildAdminStatsData() {
  // 1. Users Statistics
  const [allUsers, roles] = await Promise.all([
    User.find().populate('role_id', 'prefix title').lean(),
    Role.find().select('prefix').lean(),
  ]);
  const rolePrefixById = buildRolePrefixMap(roles);
  const directoryUsers = getAdminUserDirectory(allUsers, rolePrefixById);
  const userOverview = buildAdminUserCounts(allUsers, rolePrefixById);
  const { total: totalUsersCount, buyers: buyerCount, sellers: sellerCount } = userOverview;

  // 2. Catalog & Products
  const [activeListingDocs, brandsCount, categoriesCount, subcategoriesCount, typesCount, variantsCount, variantOptionsCount] = await Promise.all([
    Product.find({ status: 1, seller_blocked: { $ne: true } })
      .select('title slug user_id')
      .populate('user_id', 'name email')
      .lean(),
    Brand.countDocuments({ status: { $in: [1, '1'] } }),
    Category.countDocuments({ status: { $in: [1, '1'] } }),
    Subcategory.countDocuments({ status: { $in: [1, '1'] } }),
    Type.countDocuments({ status: { $in: [1, '1'] } }),
    Variant.countDocuments({ status: { $in: [1, '1'] } }),
    VariantOption.countDocuments({ status: { $in: [1, '1'] } }),
  ]);
  const activeListingsCount = activeListingDocs.filter((product) => !isDashboardTestProduct(product)).length;
  const catalogGroupsCount = brandsCount + categoriesCount + subcategoriesCount + typesCount + variantsCount + variantOptionsCount;

  // 3. Orders & Platform 10% Commission Calculations (filtering out sub-orders to avoid double counting)
  const allOrders = await Order.find({ is_sub_order: { $ne: true } })
    .sort({ createdAt: -1 })
    .populate('order_status_id', 'title')
    .populate('user_id', 'name email')
    .populate('shipping_address_id')
    .populate('payment_id')
    .populate('seller_id', 'name email')
    .lean();

  const genuineOrders = allOrders.filter((o) => !isTestRecord(o));
  const genuineOrderIds = genuineOrders.map((order) => order._id);
  const subOrders = genuineOrderIds.length
    ? await Order.find({ parent_order_id: { $in: genuineOrderIds } })
      .populate('order_status_id', 'title')
      .populate('seller_id', 'name email')
      .populate('user_id', 'name email')
      .populate('payment_id')
      .lean()
    : [];
  const subOrdersByParentId = new Map();
  subOrders.forEach((order) => {
    const parentId = String(order.parent_order_id);
    if (!subOrdersByParentId.has(parentId)) subOrdersByParentId.set(parentId, []);
    subOrdersByParentId.get(parentId).push(order);
  });

  const paidOrders = genuineOrders.filter((o) => {
    const pMethod = o.payment_id?.payment_method || o.payment_method || 'Cash on Delivery';
    const oStatus = getOrderStatus(o);
    const pStatus = getConsistentPaymentStatus(pMethod, oStatus, o.payment_id?.status, o.refund_status || o.payment_id?.refund_status);
    return isFinanciallyEligible(o, pStatus);
  });
  const completedOrdersCount = genuineOrders.filter((order) => getOrderStatus(order).toLowerCase() === 'delivered').length;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const currentDay = now.getDay();
  const diffToMon = (currentDay === 0 ? -6 : 1) - currentDay;
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
  const startOfNextWeek = new Date(startOfWeek.getFullYear(), startOfWeek.getMonth(), startOfWeek.getDate() + 7);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  let totalGrossSales = 0;
  let todaysGrossSales = 0;
  let thisWeekGrossSales = 0;
  let thisMonthGrossSales = 0;

  let totalCommission = 0;
  let todaysCommission = 0;
  let thisWeekCommission = 0;
  let thisMonthCommission = 0;

  // Financial totals include only paid, non-cancelled logical orders.
  const targetOrders = paidOrders;

  targetOrders.forEach((o) => {
    const tot = getGrossAmount(o);
    const comm = getCommissionAmount(o);

    totalGrossSales += tot;
    totalCommission += comm;

    const orderDate = getOrderDate(o);
    if (!orderDate) return;
    if (orderDate >= startOfToday && orderDate < startOfTomorrow) {
      todaysGrossSales += tot;
      todaysCommission += comm;
    }
    if (orderDate >= startOfWeek && orderDate < startOfNextWeek) {
      thisWeekGrossSales += tot;
      thisWeekCommission += comm;
    }
    if (orderDate >= startOfMonth && orderDate < startOfNextMonth) {
      thisMonthGrossSales += tot;
      thisMonthCommission += comm;
    }
  });

  const { weeklyChartPoints, revenueBars } = buildRevenueCharts(targetOrders, now);

  // 4. Recent Orders and recent commission-eligible orders.
  const recentOrdersDocs = genuineOrders.slice(0, 5);
  const recentCommissionOrderDocs = paidOrders.slice(0, 5);
  const orderProductDocIds = [...new Map(
    [...recentOrdersDocs, ...recentCommissionOrderDocs].map((order) => [String(order._id), order._id])
  ).values()];
  const orderProducts = await OrderProduct.find({ order_id: { $in: orderProductDocIds } })
    .populate('product_id', 'title user_id')
    .lean();

  const sellerIds = [...new Set(orderProducts.map((op) => op.product_id?.user_id?.toString()).filter(Boolean))];
  const sellerUsers = await User.find({ _id: { $in: sellerIds } }).select('name email').lean();
  const sellerUserMap = new Map(sellerUsers.map((s) => [String(s._id), s]));

  const toRecentOrder = (o) => {
    const items = orderProducts.filter((op) => String(op.order_id) === String(o._id));
    const buyerName = o.user_id?.name || o.shipping_address_id?.full_name || 'Customer';
    const productTitle = items.map((i) => i.product_id?.title).filter(Boolean).join(', ') || 'Product Item';
    const firstProduct = items[0]?.product_id;
    const sellerIdStr = firstProduct?.user_id?.toString();
    const sellerObj = sellerIdStr ? sellerUserMap.get(sellerIdStr) : null;
    const childSellers = subOrdersByParentId.get(String(o._id)) || [];
    const sellerNames = childSellers
      .map((child) => child.seller_id?.name || child.seller_id?.email)
      .filter(Boolean);
    const sellerName = [...new Set(sellerNames)].join(', ') || o.seller_id?.name || o.seller_id?.email || sellerObj?.name || sellerObj?.email || 'Seller';
    const sellerEmail = o.seller_id?.email || sellerObj?.email || '';
    const grossAmount = getGrossAmount(o);
    const commissionAmount = getCommissionAmount(o);

    const pMethod = o.payment_id?.payment_method || o.payment_method || 'Cash on Delivery';
    const oStatus = getOrderStatus(o);
    const pStatus = getConsistentPaymentStatus(pMethod, oStatus, o.payment_id?.status, o.refund_status || o.payment_id?.refund_status);

    return {
      id: o._id,
      invoice_no: o.invoice_no || `#ORD-${String(o._id).slice(-6).toUpperCase()}`,
      buyerName,
      sellerName,
      sellerEmail,
      productTitle,
      grossAmount,
      commissionAmount,
      status: oStatus,
      payment_method: pMethod,
      payment_status: pStatus,
      createdAt: o.createdAt,
    };
  };
  const recentOrders = recentOrdersDocs.map(toRecentOrder);
  const recentCommissionOrders = recentCommissionOrderDocs.map(toRecentOrder);

  // 6. Recent Products (Top 4)
  const recentProductDocs = await Product.find()
    .sort({ createdAt: -1 })
    .populate('user_id', 'name email')
    .populate('brand_id', 'title')
    .populate('type_id', 'title')
    .lean();
  const recentProducts = recentProductDocs
    .filter((product) => !isDashboardTestProduct(product))
    .slice(0, 4);

  // 7. Top Selling Products
  const parentIdsWithSubOrders = new Set(subOrders.map((order) => String(order.parent_order_id)));
  const paidParentIds = new Set(paidOrders.map((order) => String(order._id)));
  const genuineOrdersById = new Map(genuineOrders.map((order) => [String(order._id), order]));
  const sellerLevelPaidOrders = [
    ...subOrders.filter((order) => {
      const parentId = String(order.parent_order_id);
      const parent = genuineOrdersById.get(parentId);
      if (!parent || !paidParentIds.has(parentId)) return false;

      const payment = order.payment_id || parent.payment_id;
      const paymentMethod = payment?.payment_method || order.payment_method || parent.payment_method || 'Cash on Delivery';
      const paymentStatus = getConsistentPaymentStatus(
        paymentMethod,
        getOrderStatus(order),
        payment?.status,
        order.refund_status || payment?.refund_status || parent.refund_status || parent.payment_id?.refund_status
      );
      return isFinanciallyEligible(order, paymentStatus);
    }),
    ...paidOrders.filter((order) => !parentIdsWithSubOrders.has(String(order._id))),
  ];
  const sellerLevelPaidOrderIds = sellerLevelPaidOrders.map((order) => order._id);
  const topSalesGroup = sellerLevelPaidOrderIds.length
    ? await OrderProduct.aggregate([
      { $match: { order_id: { $in: sellerLevelPaidOrderIds } } },
      { $group: { _id: '$product_id', totalSold: { $sum: '$quantity' } } },
      { $sort: { totalSold: -1 } },
    ])
    : [];
  const topProductsDocs = topSalesGroup.length
    ? await Product.find({ _id: { $in: topSalesGroup.map((group) => group._id) } })
      .populate('user_id', 'name email')
      .populate('brand_id', 'title')
      .lean()
    : [];
  const finalTopSellingProducts = topSalesGroup
    .map((group) => {
      const product = topProductsDocs.find((item) => String(item._id) === String(group._id));
      return product && !isDashboardTestProduct(product)
        ? { ...product, totalSold: group.totalSold }
        : null;
    })
    .filter(Boolean)
    .slice(0, 4);

  // 8. Recent Payments
  const recentPaymentsDocs = await Payment.find()
    .sort({ payment_datetime: -1 })
    .populate({
      path: 'order_id',
      populate: [
        { path: 'user_id', select: 'name email' },
        { path: 'order_status_id', select: 'title' },
      ],
    })
    .lean();

  const recentPaymentEntries = buildSellerWisePaymentEntries(recentPaymentsDocs, subOrders)
    .filter(({ payment, order }) => !isTestRecord({
      buyerEmail: order.user_id?.email || payment.order_id?.user_id?.email,
      buyerName: order.user_id?.name || payment.order_id?.user_id?.name,
      invoice_no: order.invoice_no,
    }))
    .sort((a, b) => new Date(b.paymentDate || 0) - new Date(a.paymentDate || 0))
    .slice(0, 5);

  const recentPayments = recentPaymentEntries.map(({ payment, order, paymentDate, expanded }) => {
    const buyerName = order.user_id?.name || payment.order_id?.user_id?.name || 'Customer';
    const grossAmt = expanded ? getGrossAmount(order) : Math.round(toNumber(payment.amount));
    const commissionAmt = getCommissionAmount(order);
    const orderStatusTitle = getOrderStatus(order);
    const payMethod = payment.payment_method || order.payment_method || payment.order_id?.payment_method || 'Cash on Delivery';
    const effectiveStatus = getConsistentPaymentStatus(
      payMethod,
      orderStatusTitle,
      payment.status,
      payment.refund_status || order.refund_status || payment.order_id?.refund_status
    );

    return {
      id: expanded ? `${payment._id}_${order._id}` : payment._id,
      paymentNo: order.invoice_no ? `#PAY-${order.invoice_no.split('-').slice(-2).join('-')}` : `#PAY-${String(payment._id).slice(-6).toUpperCase()}`,
      buyerName,
      grossAmount: grossAmt,
      commissionAmount: commissionAmt,
      status: effectiveStatus,
      createdAt: paymentDate,
    };
  });

  // 9. Customer Reviews
  const recentReviews = await Review.find()
    .sort({ createdAt: -1 })
    .limit(4)
    .populate('user_id', 'name avatar')
    .lean();

  const customerReviews = await Promise.all(recentReviews.map(async (r) => {
    const ml_sentiment = await nlpWarningService.ensureReviewSentiment(r);
    return {
      id: r._id,
      name: r.user_id?.name || 'Customer',
      initial: (r.user_id?.name || 'C').charAt(0).toUpperCase(),
      rating: '★'.repeat(r.rating || 5) + '☆'.repeat(5 - Math.min(5, r.rating || 5)),
      text: r.comment || r.text || '',
      ml_sentiment,
      createdAt: r.createdAt,
    };
  }));

  // 10. Platform Activities
  const recentOrderActivityDocs = genuineOrders
    .slice()
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .slice(0, 5);
  const activities = [
    ...recentProducts.map((product) => ({
      id: `product-${product._id}`,
      message: `Product “${product.title || 'Untitled'}” listed by ${product.user_id?.name || 'seller'}`,
      createdAt: product.createdAt,
    })),
    ...directoryUsers
      .slice()
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 5)
      .map((u) => ({
      id: `user-${u._id}`,
      message: `New account ${u.name || u.email} registered`,
      createdAt: u.createdAt,
    })),
    ...recentOrderActivityDocs.map((o) => ({
      id: `order-${o._id}`,
      message: `Order #${o.invoice_no || String(o._id).slice(-6)} · ${getOrderStatus(o)} · ৳${getGrossAmount(o).toLocaleString()} (Platform Commission: ৳${getCommissionAmount(o).toLocaleString()})`,
      createdAt: o.updatedAt || o.createdAt,
    })),
  ]
    .filter((act) => act.createdAt)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 6);

  // 10. Count one genuine top-level order per checkout.
  const totalOrdersCount = genuineOrders.length;
  const orderStatusBreakdown = buildOrderStatusBreakdown(genuineOrders);

  const averageOrderValue = Math.round(targetOrders.length > 0 ? totalGrossSales / targetOrders.length : 0);

  // Aggregate every delivered seller order, including multi-seller sub-orders.
  const sellerPerformanceOrders = [
    ...subOrders,
    ...genuineOrders.filter((order) => !parentIdsWithSubOrders.has(String(order._id))),
  ].filter((order) => getOrderStatus(order).toLowerCase() === 'delivered');
  const finalTopSellers = buildSellerPerformance(sellerPerformanceOrders).slice(0, 5);

  // 13. Category Distribution
  const categoriesDocs = await Category.find().lean();
  const categoryDistribution = categoriesDocs.map((cat) => ({
    id: cat._id,
    title: cat.title,
    icon: cat.icon || '💎',
  })).slice(0, 6);

  return {
    dashboardCounts: {
      activeListings: activeListingsCount,
      sellerAccounts: sellerCount,
      completedOrders: completedOrdersCount,
      catalogGroups: catalogGroupsCount,
    },
    revenueStats: {
      todaysCommission,
      thisWeekCommission,
      thisMonthCommission,
      totalCommission,
      todaysGrossSales,
      thisWeekGrossSales,
      thisMonthGrossSales,
      totalGrossSales,
      commissionRate: '10%',
      averageOrderValue,
      totalOrdersCount,
    },
    userOverview: {
      total: totalUsersCount,
      buyers: buyerCount,
      sellers: sellerCount,
      buyerPercentage: userOverview.buyerPercentage,
      sellerPercentage: userOverview.sellerPercentage,
    },
    weeklyChartPoints,
    revenueBars,
    recentOrders,
    recentCommissionOrders,
    recentProducts,
    topSellingProducts: finalTopSellingProducts,
    recentPayments,
    customerReviews,
    activities,
    orderStatusBreakdown,
    topSellers: finalTopSellers,
    categoryDistribution,
  };
}

// Handler for GET /api/admin/stats
router.get('/stats', adminOnly, async (req, res) => {
  try {
    const data = await buildAdminStatsData();
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Fetch admin stats error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch admin statistics.' });
  }
});

// Handler for GET /api/admin/analytics (dedicated analytics endpoint)
router.get('/analytics', adminOnly, async (req, res) => {
  try {
    const data = await buildAdminStatsData();
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Fetch admin analytics error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch admin analytics data.' });
  }
});

router.get('/analytics/orders', adminOnly, async (req, res) => {
  try {
    const orders = await Order.find({ is_sub_order: { $ne: true } })
      .sort({ createdAt: -1 })
      .populate('order_status_id', 'title')
      .populate('user_id', 'name email')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('seller_id', 'name email')
      .lean();
    const genuineOrders = orders.filter((order) => !isTestRecord(order));
    const genuineOrderIds = genuineOrders.map((order) => order._id);
    const subOrders = genuineOrderIds.length
      ? await Order.find({ parent_order_id: { $in: genuineOrderIds } })
        .sort({ createdAt: -1 })
        .populate('order_status_id', 'title')
        .populate('user_id', 'name email')
        .populate('seller_id', 'name email')
        .populate('payment_id')
        .lean()
      : [];
    const orderIds = [...genuineOrders, ...subOrders].map((order) => order._id);
    const orderProducts = orderIds.length
      ? await OrderProduct.find({ order_id: { $in: orderIds } })
        .populate('product_id', 'title')
        .lean()
      : [];
    const productsByOrderId = new Map();
    orderProducts.forEach((item) => {
      const orderId = String(item.order_id);
      if (!productsByOrderId.has(orderId)) productsByOrderId.set(orderId, []);
      productsByOrderId.get(orderId).push(item);
    });

    const subOrdersByParentId = new Map();
    subOrders.forEach((order) => {
      const parentId = String(order.parent_order_id);
      if (!subOrdersByParentId.has(parentId)) subOrdersByParentId.set(parentId, []);
      subOrdersByParentId.get(parentId).push(order);
    });

    const toAnalyticsRow = (order, parent = null) => {
      const payment = order.payment_id;
      const orderStatus = getOrderStatus(order);
      const paymentMethod = payment?.payment_method || order.payment_method || 'Cash on Delivery';
      const paymentStatus = getConsistentPaymentStatus(
        paymentMethod,
        orderStatus,
        payment?.status,
        order.refund_status || payment?.refund_status
      );
      const sellerNames = (subOrdersByParentId.get(String(order._id)) || [])
        .map((subOrder) => subOrder.seller_id?.name || subOrder.seller_id?.email)
        .filter(Boolean);
      const items = productsByOrderId.get(String(order._id)) || [];
      const buyer = parent || order;

      return {
        _id: order._id,
        invoice_no: order.invoice_no,
        parentInvoice: parent?.invoice_no || null,
        buyerName: buyer.user_id?.name || buyer.shipping_address_id?.full_name || 'Customer',
        buyerEmail: buyer.user_id?.email || 'N/A',
        sellerId: order.seller_id?._id ? String(order.seller_id._id) : null,
        sellerName: order.seller_id?.name || order.seller_id?.email || [...new Set(sellerNames)].join(', ') || 'Seller',
        sellerEmail: order.seller_id?.email || '',
        productTitle: items.map((item) => item.product_id?.title).filter(Boolean).join(', ') || 'Product Item',
        subtotal: Math.round(toNumber(order.subtotal)),
        grossAmount: getGrossAmount(order),
        commissionAmount: getCommissionAmount(order),
        status: orderStatus,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        financiallyEligible: isFinanciallyEligible(order, paymentStatus),
        createdAt: order.createdAt,
      };
    };

    const genuineOrdersById = new Map(genuineOrders.map((order) => [String(order._id), order]));
    const sellerRowsByParent = new Map();
    subOrders.forEach((order) => {
      const parent = genuineOrdersById.get(String(order.parent_order_id));
      if (parent) {
        sellerRowsByParent.set(String(parent._id), true);
      }
    });
    const sellerOrders = [
      ...subOrders.map((order) => {
        const parent = genuineOrdersById.get(String(order.parent_order_id));
        return parent ? toAnalyticsRow(order, parent) : null;
      }).filter(Boolean),
      ...genuineOrders
        .filter((order) => !sellerRowsByParent.has(String(order._id)))
        .map((order) => toAnalyticsRow(order)),
    ];

    return res.json({
      success: true,
      data: genuineOrders.map((order) => toAnalyticsRow(order)),
      sellerOrders,
    });
  } catch (error) {
    console.error('Fetch analytics order details error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch analytics order details.' });
  }
});

// Handler for GET /api/admin/orders
router.get('/orders', adminOnly, async (req, res) => {
  try {
    const orders = await Order.find()
      .sort({ createdAt: -1 })
      .populate('order_status_id', 'title')
      .populate('user_id', 'name email')
      .populate('seller_id', 'name email')
      .populate('shipping_address_id')
      .populate('payment_id')
      .lean();

    // Identify parent order IDs that have sub-orders
    const parentOrderIdsWithSubOrders = new Set(
      orders.filter((o) => o.is_sub_order && o.parent_order_id).map((o) => String(o.parent_order_id))
    );

    // Filter out top-level parent orders of multi-seller checkouts so only individual seller orders appear
    // And filter out dummy test buyer records from displayed data
    const sellerWiseOrders = orders.filter((o) => {
      if (parentOrderIdsWithSubOrders.has(String(o._id))) return false;
      if (isTestRecord({
        buyerEmail: o.user_id?.email || o.shipping_address_id?.email,
        buyerName: o.user_id?.name || o.shipping_address_id?.full_name,
        invoice_no: o.invoice_no,
      })) return false;
      return true;
    });

    const orderIds = sellerWiseOrders.map((o) => o._id);
    const orderProducts = await OrderProduct.find({ order_id: { $in: orderIds } })
      .populate('product_id', 'title user_id price cover_image')
      .lean();

    const productsByOrder = orderProducts.reduce((acc, op) => {
      const key = String(op.order_id);
      if (!acc[key]) acc[key] = [];
      acc[key].push(op);
      return acc;
    }, {});

    const allPayments = await Payment.find().lean();
    const paymentByOrderId = new Map();
    for (const p of allPayments) {
      if (p.order_id) paymentByOrderId.set(String(p.order_id), p);
    }

    const data = sellerWiseOrders.map((o) => {
      const items = productsByOrder[String(o._id)] || [];
      const productTitles = items.map((i) => i.product_id?.title).filter(Boolean).join(', ') || 'Product Item';
      const sSubtotal = o.subtotal !== undefined
        ? Math.round(toNumber(o.subtotal))
        : items.reduce((sum, i) => sum + (toNumber(i.price) * (i.quantity || 1)), 0);
      const sShipping = Math.round(toNumber(o.shipping_cost));
      const grossAmt = Math.round(toNumber(o.total));
      const commissionAmt = o.admin_commission !== undefined
        ? Math.round(toNumber(o.admin_commission))
        : Math.round(sSubtotal * COMMISSION_RATE);
      const sellerPayout = o.seller_payout !== undefined
        ? Math.round(toNumber(o.seller_payout))
        : (sSubtotal + sShipping - commissionAmt);

      const paymentDoc = o.payment_id || paymentByOrderId.get(String(o._id)) || (o.parent_order_id ? paymentByOrderId.get(String(o.parent_order_id)) : null);
      const pMethod = paymentDoc?.payment_method || o.payment_method || 'Cash on Delivery';
      const oStatus = o.order_status_id?.title || 'Pending';
      const refundSt = o.refund_status || paymentDoc?.refund_status;
      const pStatus = getConsistentPaymentStatus(pMethod, oStatus, paymentDoc?.status, refundSt);

      return {
        ...o,
        items,
        productTitle: productTitles,
        buyerName: o.user_id?.name || o.shipping_address_id?.full_name || 'Customer',
        buyerEmail: o.user_id?.email || 'N/A',
        sellerName: o.seller_id?.name || 'Seller',
        sellerEmail: o.seller_id?.email || 'N/A',
        subtotal: sSubtotal,
        shippingCost: sShipping,
        grossAmount: grossAmt,
        commissionAmount: commissionAmt,
        sellerPayout: sellerPayout,
        status: oStatus,
        payment_method: pMethod,
        payment_status: pStatus,
      };
    });

    return res.json({ success: true, data });
  } catch (error) {
    console.error('Fetch admin orders error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch admin orders.' });
  }
});

/**
 * PATCH /api/admin/orders/:id/cancel
 * Admin manually cancels an order with a reason:
 * Sends Cancellation PDF immediately to Buyer, processes refund and sends Refund PDF if paid online.
 */
router.patch('/orders/:id/cancel', adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID.' });
    }

    const { processOrderCancellationAndRefund } = require('../services/cancellationService');
    const result = await processOrderCancellationAndRefund({
      orderId: id,
      cancelledBy: 'admin',
      reason: reason || 'Order cancelled by Administrator',
      restoreProducts: true,
      autoEmail: true,
    });

    return res.json({
      success: true,
      message: 'Order cancelled successfully by admin.',
      ...result,
    });
  } catch (error) {
    console.error('Admin cancel order error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Could not cancel order.' });
  }
});

/**
 * PATCH /api/admin/orders/:id/status
 * Admin updates order status. If status is Cancelled, invokes processOrderCancellationAndRefund.
 */
router.patch('/orders/:id/status', adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID.' });
    }
    if (!status) {
      return res.status(400).json({ success: false, message: 'Status is required.' });
    }

    if (status === 'Cancelled') {
      const { processOrderCancellationAndRefund } = require('../services/cancellationService');
      const result = await processOrderCancellationAndRefund({
        orderId: id,
        cancelledBy: 'admin',
        reason: reason || 'Order cancelled by Administrator',
        restoreProducts: true,
        autoEmail: true,
      });

      return res.json({
        success: true,
        message: 'Order cancelled successfully by admin.',
        ...result,
      });
    }

    const OrderStatus = require('../models/OrderStatus');
    let statusDoc = await OrderStatus.findOne({ title: status });
    if (!statusDoc) {
      statusDoc = await OrderStatus.create({ title: status, description: `Order ${status.toLowerCase()}` });
    }

    const updatedOrder = await Order.findByIdAndUpdate(
      id,
      { order_status_id: statusDoc._id },
      { new: true }
    ).populate('order_status_id', 'title').populate('user_id', 'name email').lean();

    if (!updatedOrder) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    // Synchronize associated payment document
    let payment = await Payment.findOne({ order_id: id });
    if (!payment && updatedOrder.payment_id) {
      payment = await Payment.findById(updatedOrder.payment_id);
    }
    if (payment) {
      const newPayStatus = getConsistentPaymentStatus(payment.payment_method, status, payment.status, payment.refund_status);
      if (payment.status !== newPayStatus) {
        payment.status = newPayStatus;
        if (newPayStatus === 'Paid' && !payment.payment_datetime) {
          payment.payment_datetime = new Date();
        }
        await payment.save();
      }
    }

    // Sub-order parent sync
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

          const parentPayment = await Payment.findOne({ order_id: updatedOrder.parent_order_id });
          if (parentPayment) {
            const newParentPayStatus = getConsistentPaymentStatus(parentPayment.payment_method, targetParentTitle, parentPayment.status, parentPayment.refund_status);
            if (parentPayment.status !== newParentPayStatus) {
              parentPayment.status = newParentPayStatus;
              if (newParentPayStatus === 'Paid' && !parentPayment.payment_datetime) {
                parentPayment.payment_datetime = new Date();
              }
              await parentPayment.save();
            }
          }
        }
      } catch (syncErr) {
        console.error('Admin sub-order parent sync error:', syncErr);
      }
    }

    // Notify buyer
    const { createNotification } = require('../utils/notificationService');
    const notifMap = {
      Confirmed: { type: 'order_confirmed', title: 'Order Confirmed', msg: `Your order #${updatedOrder.invoice_no} has been confirmed.` },
      Processing: { type: 'order_processing', title: 'Order Processing', msg: `Your order #${updatedOrder.invoice_no} is being processed.` },
      Shipped: { type: 'order_shipped', title: 'Order Shipped', msg: `Your order #${updatedOrder.invoice_no} has been shipped!` },
      Delivered: { type: 'order_delivered', title: 'Order Delivered', msg: `Your order #${updatedOrder.invoice_no} has been delivered!` },
    };
    const notif = notifMap[status];
    if (notif && updatedOrder.user_id) {
      try {
        await createNotification({
          recipientId: updatedOrder.user_id._id || updatedOrder.user_id,
          recipientRole: 'buyer',
          type: notif.type,
          title: notif.title,
          message: notif.msg,
          link: '/buyer/orders',
        });
      } catch (nErr) {
        console.error('Notification error:', nErr);
      }
    }

    return res.json({ success: true, message: `Order status updated to ${status}.`, order: updatedOrder });
  } catch (error) {
    console.error('Admin update order status error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Could not update order status.' });
  }
});

// Handler for GET /api/admin/payments
router.get('/payments', adminOnly, async (req, res) => {
  try {
    const paymentsDocs = await Payment.find()
      .sort({ payment_datetime: -1 })
      .populate({
        path: 'order_id',
        populate: [
          { path: 'user_id', select: 'name email' },
          { path: 'seller_id', select: 'name email' },
          { path: 'order_status_id', select: 'title' },
        ],
      })
      .lean();

    const subOrdersList = await Order.find({ is_sub_order: true })
      .populate('user_id', 'name email')
      .populate('seller_id', 'name email')
      .populate('order_status_id', 'title')
      .lean();

    const data = [];
    const paymentEntries = buildSellerWisePaymentEntries(paymentsDocs, subOrdersList);

    for (const { payment: p, order, paymentDate, expanded } of paymentEntries) {
      const parentOrder = !order.is_sub_order && !expanded ? order : p.order_id;

      // Filter out test records safely
      if (isTestRecord({
        buyerEmail: order.user_id?.email || parentOrder?.user_id?.email,
        buyerName: order.user_id?.name || parentOrder?.user_id?.name,
        invoice_no: order.invoice_no,
      })) {
        continue;
      }

      const orderStatusTitle = getOrderStatus(order);
      const payMethod = p.payment_method || order.payment_method || 'Cash on Delivery';
      const effectiveStatus = getConsistentPaymentStatus(
        payMethod,
        orderStatusTitle,
        p.status,
        p.refund_status || order.refund_status || parentOrder?.refund_status
      );
      const subtotal = Math.round(toNumber(order.subtotal ?? p.amount));
      const shippingCost = Math.round(toNumber(order.shipping_cost || 0));
      const grossAmount = expanded ? getGrossAmount(order) : Math.round(toNumber(p.amount));
      const commissionAmount = getCommissionAmount(order);
      const sellerPayout = order.seller_payout !== undefined
        ? Math.round(toNumber(order.seller_payout))
        : (subtotal + shippingCost - commissionAmount);
      const invoiceNo = order.invoice_no || 'N/A';

      data.push({
        _id: expanded ? `${p._id}_${order._id}` : p._id,
        paymentNo: invoiceNo !== 'N/A'
          ? `#PAY-${(expanded || order.is_sub_order ? invoiceNo.split('-').slice(-2) : invoiceNo.split('-').slice(-1)).join('-')}`
          : `#PAY-${String(p._id).slice(-6).toUpperCase()}`,
        invoice_no: invoiceNo,
        buyerName: order.user_id?.name || parentOrder?.user_id?.name || order.user_id?.email || 'Customer',
        buyerEmail: order.user_id?.email || parentOrder?.user_id?.email || 'N/A',
        sellerName: order.seller_id?.name || 'Seller',
        sellerEmail: order.seller_id?.email || 'N/A',
        subtotal,
        shippingCost,
        grossAmount,
        commissionAmount,
        sellerPayout,
        status: effectiveStatus,
        payment_method: payMethod,
        refund_status: p.refund_status || order.refund_status || parentOrder?.refund_status || null,
        createdAt: paymentDate,
      });
    }

    const uniquePaymentsMap = new Map();
    for (const item of data) {
      const key = String(item.invoice_no && item.invoice_no !== 'N/A' ? item.invoice_no : item._id);
      if (!uniquePaymentsMap.has(key)) {
        uniquePaymentsMap.set(key, item);
      }
    }
    const deduplicatedData = Array.from(uniquePaymentsMap.values());

    deduplicatedData.sort((a, b) => {
      const timeA = new Date(a.createdAt || 0).getTime();
      const timeB = new Date(b.createdAt || 0).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return String(b._id).localeCompare(String(a._id));
    });

    return res.json({ success: true, data: deduplicatedData });
  } catch (error) {
    console.error('Fetch admin payments error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch admin payments.' });
  }
});

// Handler for GET /api/admin/reviews
router.get('/reviews', adminOnly, async (req, res) => {
  try {
    const reviewsDocs = await Review.find()
      .sort({ createdAt: -1 })
      .populate('user_id', 'name email avatar')
      .populate({
        path: 'product_id',
        select: 'title cover_image user_id',
        populate: {
          path: 'user_id',
          select: 'name'
        }
      })
      .lean();

    const data = await Promise.all(reviewsDocs.map(async (r) => {
      const ml_sentiment = await nlpWarningService.ensureReviewSentiment(r);
      const sellerId = r.product_id?.user_id?._id || r.product_id?.user_id || r.seller_id || r.sellerId || null;
      return {
        _id: r._id,
        buyerName: r.user_id?.name || 'Customer',
        buyerEmail: r.user_id?.email || 'N/A',
        sellerName: r.product_id?.user_id?.name || 'Unknown Seller',
        sellerId: sellerId ? String(sellerId) : null,
        productTitle: r.product_id?.title || 'Product Item',
        productImage: r.product_id?.cover_image || null,
        productId: r.product_id?._id || r.product_id || null,
        rating: Number(r.rating || 5),
        subRatings: r.subRatings,
        comment: (r.comment !== undefined && r.comment !== null && r.comment !== '') ? r.comment : (r.text || ''),
        ml_sentiment,
        createdAt: r.createdAt,
      };
    }));

    return res.json({ success: true, data });
  } catch (error) {
    console.error('Fetch admin reviews error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch admin reviews.' });
  }
});

// Handler for DELETE /api/admin/reviews/:id
router.delete('/reviews/:id', adminOnly, async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ success: false, message: 'Review not found.' });
    const product = await Product.findById(review.product_id).select('user_id').lean();
    const deleted = await Review.deleteOne({ _id: review._id });
    if (!deleted.deletedCount) return res.status(404).json({ success: false, message: 'Review not found.' });
    if (product?.user_id) await correctSellerWarningForRemovedReview(product.user_id, review);
    return res.json({ success: true, message: 'Review deleted successfully.' });
  } catch (error) {
    console.error('Delete review error:', error);
    return res.status(500).json({ success: false, message: 'Could not delete review.' });
  }
});

// Handler for GET /api/admin/dashboard (alias)
router.get('/dashboard', adminOnly, async (req, res) => {
  try {
    const data = await buildAdminStatsData();
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Fetch admin dashboard error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch admin dashboard data.' });
  }
});

// ──────────────────────────────────────────────────────────
// Seller Warning Management Endpoints
// ──────────────────────────────────────────────────────────

/**
 * GET /api/admin/sellers/warnings
 * Returns all sellers with their warning count and block status.
 */
router.get('/sellers/warnings', adminOnly, async (req, res) => {
  try {
    const [users, roles] = await Promise.all([
      User.find()
        .select('name email avatar status warningCount isBlocked blockReason accountStatus blockedAt blockRecords createdAt role_id roles')
        .populate('role_id', 'prefix title')
        .lean(),
      Role.find().select('prefix').lean(),
    ]);
    const sellers = getAdminSellerDirectory(users, buildRolePrefixMap(roles));

    // Attach product counts per seller
    const sellerIds = sellers.map((s) => s._id);
    const [totalProductCounts, hiddenProductCounts] = await Promise.all([
      Product.aggregate([
        { $match: { user_id: { $in: sellerIds } } },
        { $group: { _id: '$user_id', count: { $sum: 1 } } },
      ]),
      Product.aggregate([
        { $match: { user_id: { $in: sellerIds }, seller_blocked: true } },
        { $group: { _id: '$user_id', count: { $sum: 1 } } },
      ]),
    ]);

    const totalByUser = new Map(totalProductCounts.map((r) => [String(r._id), r.count]));
    const hiddenByUser = new Map(hiddenProductCounts.map((r) => [String(r._id), r.count]));

    const data = sellers.map((s) => ({
      ...s,
      totalProducts: totalByUser.get(String(s._id)) || 0,
      hiddenProducts: hiddenByUser.get(String(s._id)) || 0,
    }));

    return res.json({ success: true, data });
  } catch (error) {
    console.error('Fetch seller warnings error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch seller warning data.' });
  }
});

/**
 * PATCH /api/admin/sellers/:userId/unblock
 * Unblocks a seller: clears isBlocked, restores accountStatus, shows all their products.
 */
router.patch('/sellers/:userId/unblock', adminOnly, async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    const seller = await User.findById(userId);
    if (!seller) {
      return res.status(404).json({ success: false, message: 'Seller not found.' });
    }

    // Restore seller account
    await User.updateOne(
      { _id: userId },
      {
        isBlocked: false,
        accountStatus: 'active',
        blockedAt: null,
      }
    );

    // Restore all seller products that were active prior to block
    const updateResult = await unblockSellerProducts(userId);

    // Send in-app notification to the seller
    await Notification.create({
      recipient_id: userId,
      recipient_role: 'seller',
      type: 'system_alert',
      title: '✅ Account Unblocked',
      message:
        'Your seller account has been reviewed and unblocked by the admin. ' +
        'Your products are now visible again on the marketplace.',
      link: '/seller-dashboard',
    });

    console.log(
      `[Admin] Unblocked seller ${userId}. ` +
      `${updateResult.modifiedCount} product(s) restored.`
    );

    return res.json({
      success: true,
      message: `Seller unblocked. ${updateResult.modifiedCount} product(s) restored.`,
    });
  } catch (error) {
    console.error('Unblock seller error:', error);
    return res.status(500).json({ success: false, message: 'Could not unblock seller.' });
  }
});

/**
 * PATCH /api/admin/sellers/:userId/block
 * Manually blocks a seller: cancels all active undelivered orders, processes refunds, stores block history records.
 */
router.patch('/sellers/:userId/block', adminOnly, async (req, res) => {
  try {
    const { userId } = req.params;
    const { reason } = req.body || {};
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    const seller = await User.findById(userId);
    if (!seller) {
      return res.status(404).json({ success: false, message: 'Seller not found.' });
    }

    const blockResult = await handleSellerBlock(userId, reason || 'Manually blocked by Admin');
    return res.json({
      success: true,
      message: `Seller blocked. ${blockResult.cancelledOrdersCount} active order(s) cancelled, total refunded: ৳${blockResult.totalRefundedAmount}.`,
      ...blockResult,
    });
  } catch (error) {
    console.error('Block seller error:', error);
    return res.status(500).json({ success: false, message: 'Could not block seller.' });
  }
});

/**
 * PATCH /api/admin/sellers/:userId/reset-warnings
 * Resets the seller's warningCount to 0 (does not auto-unblock).
 */
router.patch('/sellers/:userId/reset-warnings', adminOnly, async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }

    const seller = await User.findById(userId);
    if (!seller) {
      return res.status(404).json({ success: false, message: 'Seller not found.' });
    }

    await User.updateOne(
      { _id: userId },
      { warningCount: 0, accountStatus: seller.isBlocked ? 'blocked' : 'active' }
    );

    return res.json({ success: true, message: 'Warning count reset to 0.' });
  } catch (error) {
    console.error('Reset warnings error:', error);
    return res.status(500).json({ success: false, message: 'Could not reset warnings.' });
  }
});

module.exports = router;