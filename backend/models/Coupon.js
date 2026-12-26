const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    discount_type: { type: String, required: true },
    discount_amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    status: { type: Number, default: 1 },
  },
  { timestamps: false }
);

module.exports = mongoose.model('Coupon', couponSchema);