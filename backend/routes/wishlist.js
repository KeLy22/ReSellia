const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const Wishlist = require('../models/Wishlist');
const WishlistItem = require('../models/WishlistItem');
const Product = require('../models/Product');

const router = express.Router();
// user_id is included so the frontend can detect and block self-purchase.
const productFields = 'title cover_image price discount_type discount_amount status user_id';
const validId = (value) => mongoose.Types.ObjectId.isValid(value);

const getUserWishlist = (userId) => Wishlist.findOneAndUpdate(
  { user_id: userId },
  { $setOnInsert: { user_id: userId } },
  { new: true, upsert: true, setDefaultsOnInsert: true },
);

const getWishlistPayload = async (wishlist) => ({
  wishlist,
  items: await WishlistItem.find({ wishlist_id: wishlist._id })
    .populate({
      path: 'product_id',
      select: productFields,
      match: { seller_blocked: { $ne: true } }
    })
    .sort({ createdAt: -1 }),
});

router.use(authMiddleware);

router.get('/', async (req, res) => {
  try {
    const wishlist = await getUserWishlist(req.user.id);
    return res.json({ success: true, data: await getWishlistPayload(wishlist) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load wishlist.' });
  }
});

router.post('/items', async (req, res) => {
  try {
    const { product_id: productId } = req.body;
    if (!validId(productId)) return res.status(400).json({ success: false, message: 'A valid product_id is required.' });
    const product = await Product.findOne({ _id: productId, status: 1, seller_blocked: { $ne: true } }).select(productFields);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found or unavailable.' });

    // Prevent sellers from adding their own listings to their wishlist
    if (product.user_id && product.user_id.toString() === req.user.id) {
      return res.status(400).json({ success: false, message: 'You cannot add your own listing to your wishlist.' });
    }

    const wishlist = await getUserWishlist(req.user.id);
    const exists = await WishlistItem.exists({ wishlist_id: wishlist._id, product_id: product._id });
    if (exists) return res.status(409).json({ success: false, message: 'Product is already in your wishlist.' });
    await WishlistItem.create({ wishlist_id: wishlist._id, product_id: product._id });
    return res.status(201).json({ success: true, data: await getWishlistPayload(wishlist), message: 'Product added to wishlist.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to add product to wishlist.' });
  }
});

router.delete('/items/:itemId', async (req, res) => {
  try {
    const wishlist = await getUserWishlist(req.user.id);
    const deleted = await WishlistItem.findOneAndDelete({ _id: req.params.itemId, wishlist_id: wishlist._id });
    if (!deleted) return res.status(404).json({ success: false, message: 'Wishlist item not found.' });
    return res.json({ success: true, data: await getWishlistPayload(wishlist), message: 'Item removed from wishlist.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to remove wishlist item.' });
  }
});

module.exports = router;