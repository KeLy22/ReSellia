const mongoose = require('mongoose');

const sellerAppealSchema = new mongoose.Schema(
  {
    seller_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    blocked_at: { type: Date, default: null },
    block_reason: { type: String, default: '' },
    reason: {
      type: String,
      enum: ['incorrect_decision', 'review_dispute', 'account_misunderstanding', 'other'],
      required: true,
    },
    explanation: { type: String, required: true, trim: true, minlength: 20, maxlength: 2000 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    admin_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    admin_decision: { type: String, trim: true, maxlength: 1000, default: '' },
    decided_at: { type: Date, default: null },
  },
  { timestamps: true }
);

sellerAppealSchema.index(
  { seller_id: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
sellerAppealSchema.index({ seller_id: 1, createdAt: -1 });

module.exports = mongoose.model('SellerAppeal', sellerAppealSchema);
