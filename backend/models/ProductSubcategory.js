const mongoose = require('mongoose');

const productSubcategorySchema = new mongoose.Schema(
  {
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    subcategory_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Subcategory', required: true },
  },
  { timestamps: false }
);

productSubcategorySchema.index({ product_id: 1, subcategory_id: 1 }, { unique: true });
productSubcategorySchema.index({ subcategory_id: 1, product_id: 1 });

module.exports = mongoose.model('ProductSubcategory', productSubcategorySchema);