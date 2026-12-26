const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Product = require('../models/Product');
const { recordBuyerProductActivity } = require('../services/buyerActivityService');
const {
  expireCartItems,
  isProductInStock,
  removeCartItemsForProducts,
} = require('../utils/cartLifecycle');

const router = express.Router();

// Keep every field used by the product price/image mapper in the populated
// document. In particular, selecting only `price` made cart cards unable to
// calculate the same effective price as Product Details.
// user_id is included so the frontend can detect and block self-purchase.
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

const getUserCart = (userId) => Cart.findOneAndUpdate(
  { user_id: userId },
  { $setOnInsert: { user_id: userId } },
  { new: true, upsert: true, setDefaultsOnInsert: true },
);

const getCartPayload = async (cart) => {
  await expireCartItems(cart._id);
  let items = await CartItem.find({ cart_id: cart._id })
    .populate({
      path: 'product_id',
      select: productFields,
      match: { seller_blocked: { $ne: true } }
    })
    .sort({ createdAt: -1 });
  const soldProductIds = items
    .filter((item) => item.product_id?.status === 3)
    .map((item) => item.product_id._id);
  if (soldProductIds.length) {
    await removeCartItemsForProducts(soldProductIds);
    const soldIds = new Set(soldProductIds.map(String));
    items = items.filter((item) => !soldIds.has(String(item.product_id?._id)));
  }
  const subtotal = items.reduce((sum, item) => {
    return sum + getEffectivePrice(item.product_id) * (item.quantity || 1);
  }, 0);
  return { cart, items, subtotal };
};

const validId = (value) => mongoose.Types.ObjectId.isValid(value);

router.use(authMiddleware);

router.get('/', async (req, res) => {
  try {
    const cart = await getUserCart(req.user.id);
    return res.json({ success: true, data: await getCartPayload(cart) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load cart.' });
  }
});

router.post('/items', async (req, res) => {
  try {
    const { product_id: productId } = req.body;
    if (!validId(productId)) {
      return res.status(400).json({ success: false, message: 'A valid product_id is required.' });
    }

    const product = await Product.findOne({ _id: productId, status: 1, seller_blocked: { $ne: true } }).select(productFields + ' user_id');
    if (!product) return res.status(404).json({ success: false, message: 'Product not found or unavailable.' });

    if (product.user_id && product.user_id.toString() === req.user.id) {
      return res.status(400).json({ success: false, message: 'You cannot purchase your own product.' });
    }

    const cart = await getUserCart(req.user.id);
    await expireCartItems(cart._id);
    const item = await CartItem.findOne({ cart_id: cart._id, product_id: product._id, variant_option_id: null });
    if (item) return res.status(409).json({ success: false, message: 'Already in your cart.' });
    await CartItem.create({ cart_id: cart._id, product_id: product._id, quantity: 1 });
    try {
      await recordBuyerProductActivity({
        userId: req.user.id,
        productId: product._id,
        activityType: 'cart',
      });
    } catch (error) {
      console.error('Unable to record cart activity:', error);
    }
    return res.status(201).json({ success: true, data: await getCartPayload(cart), message: 'Product added to cart.' });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: 'Already in your cart.' });
    }
    return res.status(500).json({ success: false, message: 'Unable to add product to cart.' });
  }
});

router.patch('/items/:itemId', async (req, res) => {
  try {
    const { quantity } = req.body;
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ success: false, message: 'quantity must be a positive integer.' });
    }
    if (qty > 1) {
      return res.status(400).json({ success: false, message: 'Only one unit of this listing is available.' });
    }

    const cart = await getUserCart(req.user.id);
    await expireCartItems(cart._id);
    const existingItem = await CartItem.findOne({ _id: req.params.itemId, cart_id: cart._id });
    if (!existingItem) return res.status(404).json({ success: false, message: 'Cart item not found.' });

    const product = await Product.findById(existingItem.product_id).select('status');
    if (product?.status === 3) {
      await removeCartItemsForProducts([existingItem.product_id]);
      return res.status(409).json({ success: false, message: 'This product has sold out and was removed from your cart.' });
    }
    if (!isProductInStock(product, qty)) {
      return res.status(409).json({ success: false, message: 'This product is no longer available.' });
    }

    await CartItem.updateOne(
      { _id: existingItem._id, cart_id: cart._id },
      { $set: { quantity: qty } }
    );
    return res.json({ success: true, data: await getCartPayload(cart), message: 'Quantity updated.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to update quantity.' });
  }
});

router.delete('/items/:itemId', async (req, res) => {
  try {
    const cart = await getUserCart(req.user.id);
    const deleted = await CartItem.findOneAndDelete({ _id: req.params.itemId, cart_id: cart._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Cart item not found.' });
    return res.json({ success: true, data: await getCartPayload(cart), message: 'Item removed from cart.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to remove cart item.' });
  }
});

router.delete('/', async (req, res) => {
  try {
    const cart = await getUserCart(req.user.id);
    await CartItem.deleteMany({ cart_id: cart._id });
    return res.json({ success: true, data: await getCartPayload(cart), message: 'Cart cleared.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to clear cart.' });
  }
});

module.exports = router;