const mongoose = require('mongoose');

const PRODUCT_CONDITIONS = ['New', 'Like New', 'Excellent', 'Good', 'Fair', 'Antique'];
const DEFAULT_PRODUCT_CONDITION = 'Good';

const productSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    brand_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true },
    type_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Type', required: true },
    title: { type: String, required: true },
    subtitle: { type: String },
    cover_image: { type: String },
    more_images: { type: [String], default: [] },
    slug: { type: String, required: true, unique: true },
    description: { type: String },
    condition: {
      type: String,
      enum: PRODUCT_CONDITIONS,
      default: DEFAULT_PRODUCT_CONDITION,
    },
    price: { type: mongoose.Schema.Types.Decimal128, required: true },
    discount_type: { type: String, enum: ['', 'percentage', 'fixed'] },
    discount_amount: { type: mongoose.Schema.Types.Decimal128, min: 0 },
    admin_commission: {
      type: mongoose.Schema.Types.Decimal128,
      min: 0,
      max: 100,
      default: 10,
    },
    seller_blocked: {
      type: Boolean,
      default: false,
    },
    checkout_lock_id: { type: String, default: null, select: false },
    checkout_lock_expires_at: { type: Date, default: null, select: false },
    pre_block_status: {
      type: Number,
      default: null,
    },
    posted_datetime: { type: Date, default: Date.now },
    publish_datetime: { type: Date },
    status: { type: Number, default: 1 },
  },
  { timestamps: true }
);

productSchema.index({ user_id: 1, status: 1 });

const Product = mongoose.model('Product', productSchema);

Product.PRODUCT_CONDITIONS = PRODUCT_CONDITIONS;
Product.DEFAULT_PRODUCT_CONDITION = DEFAULT_PRODUCT_CONDITION;

module.exports = Product;
