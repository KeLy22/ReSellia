const mongoose = require('mongoose');

const productVariantOptionSchema = new mongoose.Schema(
  {
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    variant_option_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VariantOption',
      required: true,
    },
  },
  { timestamps: false }
);

productVariantOptionSchema.index(
  { product_id: 1, variant_option_id: 1 },
  { unique: true }
);
productVariantOptionSchema.index({ variant_option_id: 1, product_id: 1 });

module.exports = mongoose.model('ProductVariantOption', productVariantOptionSchema);