const mongoose = require('mongoose');

const warningDetailsSchema = new mongoose.Schema(
  {
    warning_number: { type: Number, min: 1 },
    warning_limit: { type: Number, min: 1 },
    reason: { type: String, default: '' },
    review_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Review', default: null },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    buyer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    product_title: { type: String, default: '' },
    product_image: { type: String, default: '' },
    buyer_name: { type: String, default: '' },
    review_rating: { type: Number, min: 1, max: 5 },
    review_comment: { type: String, default: '' },
    review_date: { type: Date, default: null },
    report_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ReviewReport', default: null },
    report_reason_category: { type: String, default: '' },
    report_reason: { type: String, default: '' },
    admin_decision: { type: String, default: '' },
  },
  { _id: false }
);

const notificationSchema = new mongoose.Schema(
  {
    recipient_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    recipient_role: {
      type: String,
      enum: ['buyer', 'seller', 'admin', 'all'],
      default: 'all',
    },
    type: {
      type: String,
      enum: [
        'order_placed',
        'payment_success',
        'order_confirmed',
        'order_processing',
        'order_shipped',
        'order_delivered',
        'order_cancelled',
        'refund_processed',
        'new_order',
        'payment_received',
        'shipping_reminder',
        'product_sold',
        'review_added',
        'new_message',
        'request_approved',
        'user_registered',
        'seller_registered',
        'product_listed',
        'payment_issue',
        'product_reported',
        'seller_reported',
        'category_request',
        'review_reported',
        'system_alert',
        'general'
      ],
      default: 'general',
    },
    warning_type: {
      type: String,
      enum: ['seller_review', 'buyer_review'],
      default: undefined,
    },
    warning_details: {
      type: warningDetailsSchema,
      default: undefined,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
    },
    link: {
      type: String,
      default: '',
      trim: true,
    },
    is_read: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ recipient_id: 1, createdAt: -1 });
notificationSchema.index({ recipient_role: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
