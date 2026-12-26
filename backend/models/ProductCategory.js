const mongoose = require('mongoose');

const productCategorySchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  },
  { timestamps: false }
);

productCategorySchema.index({ product_id: 1, category_id: 1 }, { unique: true });
productCategorySchema.index({ category_id: 1, product_id: 1 });

module.exports = mongoose.model('ProductCategory', productCategorySchema);