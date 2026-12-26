const mongoose = require('mongoose');

const productVariantSchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true },
  },
  { timestamps: false }
);

productVariantSchema.index({ product_id: 1, variant_id: 1 }, { unique: true });
productVariantSchema.index({ variant_id: 1, product_id: 1 });

module.exports = mongoose.model('ProductVariant', productVariantSchema);