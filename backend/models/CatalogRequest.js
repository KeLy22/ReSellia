const mongoose = require('mongoose');

const catalogRequestSchema = new mongoose.Schema(
  {
    seller_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    request_type: {
      type: String,
      enum: ['brand', 'type', 'category', 'subcategory', 'variant', 'variant_option'],
      required: true,
    },
    requested_value: { type: String, required: true },
    parent_references: {
      brand_id: { type: String },
      type_id: { type: String },
      category_id: { type: String },
      subcategory_id: { type: String },
      variant_id: { type: String },
    },
    product_data: { type: Object, required: true },
    cover_image: { type: String },
    more_images: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CatalogRequest', catalogRequestSchema);
