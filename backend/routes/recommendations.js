const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const BuyerProductActivity = require('../models/BuyerProductActivity');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Category = require('../models/Category');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const Payment = require('../models/Payment');
const Product = require('../models/Product');
const ProductCategory = require('../models/ProductCategory');
const User = require('../models/User');
const { recordBuyerProductActivity } = require('../services/buyerActivityService');
const { rankRecommendations } = require('../utils/recommendationScoring');

const router = express.Router();
const RECOMMENDATION_LIMIT = 12;
const asId = (value) => String(value?._id || value || '');
const addScore = (scores, id, value) => {
  if (id) scores.set(id, (scores.get(id) || 0) + value);
};

router.use(authMiddleware);

router.post('/activity', async (req, res) => {
  try {
    const { product_id: productId, activity_type: activityType } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(productId) || activityType !== 'view') {
      return res.status(400).json({ success: false, message: 'A valid product_id and view activity are required.' });
    }

    const product = await Product.findOne({
      _id: productId,
      status: 1,
      seller_blocked: { $ne: true },
    }).select('_id user_id').lean();
    if (!product) return res.status(404).json({ success: false, message: 'Product not found or unavailable.' });

    if (asId(product.user_id) !== String(req.user.id)) {
      await recordBuyerProductActivity({
        userId: req.user.id,
        productId: product._id,
        activityType,
      });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('Unable to record product view activity:', error);
    return res.status(500).json({ success: false, message: 'Unable to record product activity.' });
  }
});

router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;
    const [activities, orders, cart, testUsers, popularSales] = await Promise.all([
      BuyerProductActivity.find({ user_id: userId }).sort({ last_activity_at: -1 }).limit(500).lean(),
      Order.find({
        user_id: userId,
        is_sub_order: { $ne: true },
        cancelledAt: null,
        cancelled_due_to_seller_block: { $ne: true },
        refund_status: { $ne: 'Refunded' },
      }).select('_id').lean(),
      Cart.findOne({ user_id: userId }).select('_id').lean(),
      User.find({
        $or: [{ email: /@example\.com$/i }, { name: /^Test Seller/i }],
      }).select('_id').lean(),
      OrderProduct.aggregate([
        {
          $lookup: {
            from: Order.collection.name,
            localField: 'order_id',
            foreignField: '_id',
            as: 'order',
          },
        },
        { $unwind: '$order' },
        {
          $lookup: {
            from: Payment.collection.name,
            localField: 'order._id',
            foreignField: 'order_id',
            as: 'payment',
          },
        },
        { $unwind: '$payment' },
        {
          $match: {
            'order.is_sub_order': { $ne: true },
            'order.cancelledAt': null,
            'order.cancelled_due_to_seller_block': { $ne: true },
            'order.refund_status': { $ne: 'Refunded' },
            'payment.status': { $nin: ['Failed', 'Cancelled', 'Refunded'] },
          },
        },
        { $group: { _id: '$product_id', sales: { $sum: '$quantity' } } },
        { $sort: { sales: -1 } },
        { $limit: 100 },
      ]),
    ]);

    const successfulPayments = orders.length
      ? await Payment.find({
        order_id: { $in: orders.map((order) => order._id) },
        status: { $nin: ['Failed', 'Cancelled', 'Refunded'] },
      }).select('order_id').lean()
      : [];
    const purchaseLines = successfulPayments.length
      ? await OrderProduct.find({ order_id: { $in: successfulPayments.map((payment) => payment.order_id) } })
        .select('product_id quantity')
        .lean()
      : [];
    const cartItems = cart ? await CartItem.find({ cart_id: cart._id }).select('product_id').lean() : [];
    const historyProductIds = new Set([
      ...purchaseLines.map((line) => asId(line.product_id)),
      ...activities.map((activity) => asId(activity.product_id)),
    ]);
    const historyObjectIds = [...historyProductIds]
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const [historyProducts, historyCategoryLinks] = historyObjectIds.length
      ? await Promise.all([
        Product.find({ _id: { $in: historyObjectIds } }).select('_id type_id').lean(),
        ProductCategory.find({ product_id: { $in: historyObjectIds } }).select('product_id category_id').lean(),
      ])
      : [[], []];

    const typeByProduct = new Map(
      historyProducts.map((product) => [asId(product._id), asId(product.type_id)])
    );
    const categoriesByHistoryProduct = new Map();
    historyCategoryLinks.forEach((link) => {
      const productId = asId(link.product_id);
      const categoryIds = categoriesByHistoryProduct.get(productId) || [];
      categoryIds.push(asId(link.category_id));
      categoriesByHistoryProduct.set(productId, categoryIds);
    });

    const categoryScores = new Map();
    const typeScores = new Map();
    purchaseLines.forEach((line) => {
      const productId = asId(line.product_id);
      const quantity = Math.max(1, Number(line.quantity) || 1);
      addScore(typeScores, typeByProduct.get(productId), quantity * 2);
      (categoriesByHistoryProduct.get(productId) || []).forEach((categoryId) => {
        addScore(categoryScores, categoryId, quantity * 5);
      });
    });

    const now = Date.now();
    activities.forEach((activity) => {
      const productId = asId(activity.product_id);
      const weight = activity.activity_type === 'cart' ? 3 : 1;
      const activityTime = new Date(activity.last_activity_at).getTime();
      const ageDays = Number.isFinite(activityTime)
        ? Math.max(0, (now - activityTime) / 86400000)
        : 0;
      const recency = Math.max(0.25, Math.exp(-ageDays / 120));
      const signal = Math.max(1, Number(activity.count) || 1) * weight * recency;
      addScore(typeScores, typeByProduct.get(productId), signal);
      (categoriesByHistoryProduct.get(productId) || []).forEach((categoryId) => {
        addScore(categoryScores, categoryId, signal);
      });
    });

    const strongestCategoryIds = [...categoryScores.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 20)
      .map(([id]) => new mongoose.Types.ObjectId(id));
    const strongestTypeIds = [...typeScores.keys()]
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const testUserIds = testUsers.map((user) => user._id);
    const publicProductFilter = {
      status: 1,
      seller_blocked: { $ne: true },
      user_id: { $nin: testUserIds, $ne: userId },
      title: { $not: /^Gold Ring \d{10,}$/i },
      slug: { $not: /^gold-ring-\d{10,}$/i },
    };
    const [relatedLinks, typeProducts, latestProducts] = await Promise.all([
      strongestCategoryIds.length
        ? ProductCategory.find({ category_id: { $in: strongestCategoryIds } })
          .select('product_id')
          .limit(500)
          .lean()
        : [],
      strongestTypeIds.length
        ? Product.find({ ...publicProductFilter, type_id: { $in: strongestTypeIds } })
          .select('_id')
          .limit(300)
          .lean()
        : [],
      Product.find(publicProductFilter).sort({ createdAt: -1 }).select('_id').limit(50).lean(),
    ]);

    const candidateIds = new Set([
      ...relatedLinks.map((link) => asId(link.product_id)),
      ...typeProducts.map((product) => asId(product._id)),
      ...latestProducts.map((product) => asId(product._id)),
      ...popularSales.map((entry) => asId(entry._id)),
    ]);
    const candidateObjectIds = [...candidateIds]
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const products = candidateObjectIds.length
      ? await Product.find({ ...publicProductFilter, _id: { $in: candidateObjectIds } }).lean()
      : [];
    const productCategoryLinks = products.length
      ? await ProductCategory.find({ product_id: { $in: products.map((product) => product._id) } })
        .select('product_id category_id')
        .lean()
      : [];
    const categoryIds = [...new Set(productCategoryLinks.map((link) => asId(link.category_id)))]
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const categories = categoryIds.length
      ? await Category.find({ _id: { $in: categoryIds }, status: '1' }).select('_id title slug icon type_id').lean()
      : [];
    const categoriesById = new Map(categories.map((category) => [asId(category._id), category]));
    const categoriesByProduct = new Map();
    productCategoryLinks.forEach((link) => {
      const category = categoriesById.get(asId(link.category_id));
      if (!category) return;
      const productId = asId(link.product_id);
      const productCategories = categoriesByProduct.get(productId) || [];
      productCategories.push(category);
      categoriesByProduct.set(productId, productCategories);
    });
    const productsWithCategories = products.map((product) => ({
      ...product,
      categories: categoriesByProduct.get(asId(product._id)) || [],
    }));
    const salesScores = new Map(popularSales.map((entry) => [asId(entry._id), Number(entry.sales) || 0]));
    const excludedProductIds = new Set([
      ...historyProductIds,
      ...cartItems.map((item) => asId(item.product_id)),
    ]);
    const personalized = categoryScores.size > 0 || typeScores.size > 0;
    const personalizedProducts = personalized
      ? rankRecommendations({
        products: productsWithCategories,
        categoryScores,
        typeScores,
        salesScores,
        excludedProductIds,
        limit: RECOMMENDATION_LIMIT,
      })
      : [];
    const popularProducts = rankRecommendations({
      products: productsWithCategories,
      salesScores,
      excludedProductIds,
      limit: RECOMMENDATION_LIMIT,
    });
    const recommendations = [];
    const recommendationIds = new Set();
    [...personalizedProducts, ...popularProducts].some((product) => {
      const productId = asId(product._id);
      if (!recommendationIds.has(productId)) {
        recommendations.push(product);
        recommendationIds.add(productId);
      }
      return recommendations.length >= RECOMMENDATION_LIMIT;
    });

    return res.json({
      success: true,
      data: { recommendations, personalized },
    });
  } catch (error) {
    console.error('Unable to load personalized recommendations:', error);
    return res.status(500).json({ success: false, message: 'Unable to load recommendations.' });
  }
});

module.exports = router;
