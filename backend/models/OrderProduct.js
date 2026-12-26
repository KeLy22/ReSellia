const mongoose = require('mongoose');

const orderProductSchema = new mongoose.Schema(
  {
    order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    price: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    total_price: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
  },
  { timestamps: false, collection: 'order_products' }
);

orderProductSchema.index({ order_id: 1, product_id: 1 });

module.exports = mongoose.model('OrderProduct', orderProductSchema);