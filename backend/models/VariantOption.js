const mongoose = require('mongoose');

const variantOptionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    value: { type: String, default: '', trim: true },
    slug: { type: String, required: true, trim: true },
    status: { type: String, default: '1', trim: true },
    variant_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Variant', required: true, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('VariantOption', variantOptionSchema);
