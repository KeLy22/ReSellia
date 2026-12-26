const mongoose = require('mongoose');

const buyerProductActivitySchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    activity_type: { type: String, enum: ['view', 'cart'], required: true },
    count: { type: Number, min: 1, default: 1 },
    last_activity_at: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

buyerProductActivitySchema.index(
  { user_id: 1, product_id: 1, activity_type: 1 },
  { unique: true }
);
buyerProductActivitySchema.index({ user_id: 1, activity_type: 1, last_activity_at: -1 });

module.exports = mongoose.model('BuyerProductActivity', buyerProductActivitySchema);
