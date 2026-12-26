const mongoose = require('mongoose');

const wishlistItemSchema = new mongoose.Schema(
  {
    wishlist_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Wishlist',
      required: true,
      index: true,
    },
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

wishlistItemSchema.index({ wishlist_id: 1, product_id: 1 }, { unique: true });

module.exports = mongoose.model('WishlistItem', wishlistItemSchema);