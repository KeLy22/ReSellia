const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    transaction_id: { type: String, trim: true, default: null },
    payment_method: { type: String, required: true, trim: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    status: {
      type: String,
      enum: ['Pending', 'Processing', 'Paid', 'Failed', 'Refunded', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    payment_datetime: { type: Date, default: Date.now },
    refund_id: { type: String, trim: true, default: null },
    refund_status: { type: String, trim: true, default: null },
    refund_datetime: { type: Date, default: null },
  },
  { timestamps: false }
);

paymentSchema.index({ order_id: 1 }, { unique: true });

module.exports = mongoose.model('Payment', paymentSchema);