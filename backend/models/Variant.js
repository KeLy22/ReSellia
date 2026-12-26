const mongoose = require('mongoose');

const variantSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    status: { type: String, default: '1' },
    type_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Type' },
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
    subcategory_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Subcategory' },
  },
  { timestamps: false }
);

module.exports = mongoose.model('Variant', variantSchema);
