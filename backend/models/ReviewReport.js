const mongoose = require('mongoose');

const reviewReportSchema = new mongoose.Schema(
  {
    review_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Review', required: true },
    seller_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    buyer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
    reason: {
      type: String,
      enum: ['false_information', 'abusive_language', 'irrelevant_content', 'conflict_of_interest', 'other'],
      required: true,
    },
    explanation: { type: String, required: true, trim: true, minlength: 20, maxlength: 2000 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    admin_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    admin_decision: { type: String, trim: true, maxlength: 1000, default: '' },
    buyer_warned: { type: Boolean, default: false },
    warning_adjusted: { type: Boolean, default: false },
    review_removed: { type: Boolean, default: false },
    seller_unblocked: { type: Boolean, default: false },
    decided_at: { type: Date, default: null },
  },
  { timestamps: true }
);

reviewReportSchema.index({ review_id: 1, seller_id: 1 }, { unique: true });
reviewReportSchema.index({ seller_id: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('ReviewReport', reviewReportSchema);
