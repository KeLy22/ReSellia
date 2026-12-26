require('dotenv').config();
const assert = require('assert');
const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const Order = require('../models/Order');
const OrderStatus = require('../models/OrderStatus');
const ShippingAddress = require('../models/ShippingAddress');
const OrderProduct = require('../models/OrderProduct');
const Product = require('../models/Product');
const Brand = require('../models/Brand');
const Type = require('../models/Type');
const Payment = require('../models/Payment');
const { generateInvoicePDF } = require('../utils/pdfGenerator');
const { generateAndSendInvoice } = require('../services/invoiceService');

async function runStripeOrderPdfEmailTest() {
  console.log('--- Starting Stripe Order Confirmation PDF Email Test ---');

  if (mongoose.connection.readyState !== 1) {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/resellia_test';
    await mongoose.connect(mongoUri);
  }

  // Set up buyer role
  let buyerRole = await Role.findOne({ prefix: 'user' });
  if (!buyerRole) {
    buyerRole = await Role.create({ title: 'User', prefix: 'user', status: 1 });
  }

  const buyer = await User.create({
    name: 'Stripe Buyer Test',
    email: `stripe_buyer_${Date.now()}@example.com`,
    password: 'Password123!',
    role_id: buyerRole._id,
    status: 'Active'
  });

  const address = await ShippingAddress.create({
    user_id: buyer._id,
    full_name: 'Stripe Buyer Test',
    phone: '01711002233',
    address_line_1: 'House 12, Road 5',
    city: 'Dhaka',
    state: 'Dhaka',
    country: 'Bangladesh'
  });

  let confirmedStatus = await OrderStatus.findOne({ title: 'Confirmed' });
  if (!confirmedStatus) {
    confirmedStatus = await OrderStatus.create({ title: 'Confirmed', description: 'Order Confirmed' });
  }

  let brand = await Brand.findOne();
  if (!brand) brand = await Brand.create({ title: 'Test Brand', slug: `test-brand-${Date.now()}`, status: '1' });
  let type = await Type.findOne();
  if (!type) type = await Type.create({ title: 'Test Type', slug: `test-type-${Date.now()}`, brand_id: brand._id, status: '1' });

  const product = await Product.create({
    user_id: buyer._id,
    brand_id: brand._id,
    type_id: type._id,
    title: 'Diamond Necklace',
    price: 5000,
    slug: `diamond-necklace-${Date.now()}`,
    status: 1
  });

  const invoiceNo = `RS-${Date.now()}`;
  const order = await Order.create({
    invoice_no: invoiceNo,
    user_id: buyer._id,
    shipping_address_id: address._id,
    order_status_id: confirmedStatus._id,
    subtotal: 5000,
    shipping_cost: 60,
    tax_amount: 425,
    total: 5485,
    payment_method: 'Stripe',
  });

  const orderProduct = await OrderProduct.create({
    order_id: order._id,
    product_id: product._id,
    quantity: 1,
    price: 5000,
    total_price: 5000
  });

  const payment = await Payment.create({
    order_id: order._id,
    payment_method: 'Stripe',
    amount: 5485,
    status: 'Paid',
    transaction_id: `pi_test_${Date.now()}`
  });

  await Order.findByIdAndUpdate(order._id, { payment_id: payment._id });

  try {
    // 1. Verify PDF generation creates valid Buffer
    const orderProducts = await OrderProduct.find({ order_id: order._id }).populate('product_id');
    const populatedOrder = await Order.findById(order._id).populate('user_id').populate('shipping_address_id');
    const pdfBuffer = await generateInvoicePDF(populatedOrder, orderProducts);

    assert(Buffer.isBuffer(pdfBuffer), 'generateInvoicePDF must return a Buffer');
    assert(pdfBuffer.length > 100, 'PDF buffer length must be > 100 bytes');
    console.log('✅ PDF Generation verified: Buffer size =', pdfBuffer.length, 'bytes');

    // 2. Run generateAndSendInvoice
    await generateAndSendInvoice(order._id);

    const updatedOrder = await Order.findById(order._id);
    assert.strictEqual(updatedOrder.invoiceEmailSent, true, 'Order invoiceEmailSent flag must be true');
    assert.strictEqual(updatedOrder.invoiceGenerated, true, 'Order invoiceGenerated flag must be true');
    console.log('✅ Invoice delivery workflow verified: invoiceEmailSent=true, invoiceGenerated=true');

  } finally {
    await Payment.deleteOne({ _id: payment._id });
    await OrderProduct.deleteOne({ _id: orderProduct._id });
    await Order.deleteOne({ _id: order._id });
    await Product.deleteOne({ _id: product._id });
    await ShippingAddress.deleteOne({ _id: address._id });
    await User.deleteOne({ _id: buyer._id });
    console.log('--- Stripe Order Confirmation PDF Email Test Finished Successfully ---');
  }
}

if (require.main === module) {
  runStripeOrderPdfEmailTest()
    .then(() => {
      console.log('ALL TESTS PASSED');
      process.exit(0);
    })
    .catch((err) => {
      console.error('TEST FAILED:', err);
      process.exit(1);
    });
}

module.exports = runStripeOrderPdfEmailTest;
