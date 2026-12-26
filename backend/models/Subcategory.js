const mongoose = require('mongoose');

const subcategorySchema = new mongoose.Schema(
  {
    icon: { type: String },
    title: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true },
    status: { type: String, default: '1' },
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  },
  { timestamps: false }
);

module.exports = mongoose.model('Subcategory', subcategorySchema);
