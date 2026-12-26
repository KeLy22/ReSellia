const mongoose = require('mongoose');
const { CART_ITEM_TTL_SECONDS } = require('../utils/cartConstants');

const cartItemSchema = new mongoose.Schema(
  {
    cart_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Cart',
      required: true,
      index: true,
    },
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    variant_option_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VariantOption',
      default: null,
    },
    quantity: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true }
);

cartItemSchema.index({ cart_id: 1, product_id: 1, variant_option_id: 1 }, { unique: true });
cartItemSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: CART_ITEM_TTL_SECONDS, name: 'cart_item_expiry_ttl' }
);

module.exports = mongoose.model('CartItem', cartItemSchema);