const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    invoice_no: { type: String, required: true, unique: true, trim: true },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    shipping_address_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShippingAddress',
      required: true,
    },
    purchase_datetime: { type: Date, default: Date.now },
    subtotal: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    has_coupon: { type: Boolean, default: false },
    coupon_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
    discount_type: { type: String },
    discount_amount: { type: mongoose.Schema.Types.Decimal128, min: 0, default: 0 },
    shipping_cost: { type: mongoose.Schema.Types.Decimal128, min: 0, default: 0 },
    shipping_method: { type: String, default: 'Standard Shipping' },
    tax_amount: { type: mongoose.Schema.Types.Decimal128, min: 0, default: 0 },
    tax_rate: { type: Number, default: 0 },
    total: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    order_status_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OrderStatus',
      required: true,
      index: true,
    },
    payment_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    tracking_number: { type: String, default: '' },
    seller_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    parent_order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
      index: true,
    },
    is_sub_order: { type: Boolean, default: false },
    admin_commission: { type: mongoose.Schema.Types.Decimal128, min: 0, default: 0 },
    seller_payout: { type: mongoose.Schema.Types.Decimal128, min: 0, default: 0 },
    invoiceGenerated: { type: Boolean, default: false },
    invoiceEmailSent: { type: Boolean, default: false },
    invoiceEmailSentAt: { type: Date, default: null },
    cancellation_reason: { type: String, default: '' },
    cancelled_due_to_seller_block: { type: Boolean, default: false },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, default: '' },
    cancellationEmailSent: { type: Boolean, default: false },
    cancellationEmailSentAt: { type: Date, default: null },
    refund_amount: { type: mongoose.Schema.Types.Decimal128, default: 0 },
    refund_status: { type: String, default: '' },
    refund_transaction_id: { type: String, default: '' },
    refund_datetime: { type: Date, default: null },
    refundEmailSent: { type: Boolean, default: false },
    refundEmailSentAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ user_id: 1, createdAt: -1 });
orderSchema.index({ seller_id: 1, createdAt: -1 });
orderSchema.index({ order_status_id: 1, createdAt: -1 });

module.exports = mongoose.model('Order', orderSchema);