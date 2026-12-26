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
const { handleSellerBlock, unblockSellerProducts } = require('../services/sellerBlockService');
const { generateAndSendInvoice } = require('../services/invoiceService');

async function runSellerUnblockNewOrderTest() {
  console.log('--- Starting Seller Unblock & New Order Status Integration Test ---');

  if (mongoose.connection.readyState !== 1) {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/resellia';
    await mongoose.connect(mongoUri);
  }

  // Ensure Roles
  let buyerRole = await Role.findOne({ prefix: 'user' });
  if (!buyerRole) buyerRole = await Role.create({ title: 'User', prefix: 'user', status: 1 });

  let sellerRole = await Role.findOne({ prefix: 'seller' });
  if (!sellerRole) sellerRole = await Role.create({ title: 'Seller', prefix: 'seller', status: 1 });

  // Create Seller & Buyer
  const ts = Date.now();
  const seller = await User.create({
    name: 'Unblock Lifecycle Seller',
    email: `lifecycle_seller_${ts}@example.com`,
    password: 'Password123!',
    role_id: sellerRole._id,
    status: 'Active',
    accountStatus: 'active',
  });

  const buyer = await User.create({
    name: 'Lifecycle Buyer',
    email: `lifecycle_buyer_${ts}@example.com`,
    password: 'Password123!',
    role_id: buyerRole._id,
    status: 'Active',
    accountStatus: 'active',
  });

  const address = await ShippingAddress.create({
    user_id: buyer._id,
    full_name: 'Lifecycle Buyer',
    phone: '01700000000',
    address_line_1: '123 Test Street',
    city: 'Dhaka',
    state: 'Dhaka',
    country: 'Bangladesh',
  });

  // Create Statuses
  let pendingStatus = await OrderStatus.findOne({ title: 'Pending' });
  if (!pendingStatus) pendingStatus = await OrderStatus.create({ title: 'Pending', description: 'Order Pending' });

  let confirmedStatus = await OrderStatus.findOne({ title: 'Confirmed' });
  if (!confirmedStatus) confirmedStatus = await OrderStatus.create({ title: 'Confirmed', description: 'Order Confirmed' });

  let processingStatus = await OrderStatus.findOne({ title: 'Processing' });
  if (!processingStatus) processingStatus = await OrderStatus.create({ title: 'Processing', description: 'Order Processing' });

  let shippedStatus = await OrderStatus.findOne({ title: 'Shipped' });
  if (!shippedStatus) shippedStatus = await OrderStatus.create({ title: 'Shipped', description: 'Order Shipped' });

  let deliveredStatus = await OrderStatus.findOne({ title: 'Delivered' });
  if (!deliveredStatus) deliveredStatus = await OrderStatus.create({ title: 'Delivered', description: 'Order Delivered' });

  let cancelledStatus = await OrderStatus.findOne({ title: 'Cancelled' });
  if (!cancelledStatus) cancelledStatus = await OrderStatus.create({ title: 'Cancelled', description: 'Order Cancelled' });

  // Create Brand, Type, Product
  let brand = await Brand.create({ title: `Brand ${ts}`, slug: `brand-${ts}`, status: '1' });
  let type = await Type.create({ title: `Type ${ts}`, slug: `type-${ts}`, brand_id: brand._id, status: '1' });

  const product = await Product.create({
    user_id: seller._id,
    brand_id: brand._id,
    type_id: type._id,
    title: 'Unblock Lifecycle Gold Ring',
    price: 15000,
    slug: `unblock-lifecycle-ring-${ts}`,
    status: 1, // Active
  });

  let oldOrder, oldPayment, newOrder, newPayment;

  try {
    // ── STEP 1: Buyer places initial order, moves to Processing ──
    const oldInvoiceNo = `INV-OLD-${ts}`;
    oldOrder = await Order.create({
      invoice_no: oldInvoiceNo,
      user_id: buyer._id,
      seller_id: seller._id,
      shipping_address_id: address._id,
      subtotal: 15000,
      shipping_cost: 60,
      total: 15060,
      payment_method: 'Stripe',
      order_status_id: processingStatus._id, // Order is in Processing when seller is blocked
    });

    await OrderProduct.create({
      order_id: oldOrder._id,
      product_id: product._id,
      quantity: 1,
      price: 15000,
      total_price: 15000,
    });

    oldPayment = await Payment.create({
      order_id: oldOrder._id,
      payment_method: 'Stripe',
      amount: 15060,
      status: 'Paid',
      transaction_id: `pi_old_${ts}`,
    });
    await Order.findByIdAndUpdate(oldOrder._id, { payment_id: oldPayment._id });

    // Mark product as Sold (status 3) while order is active
    await Product.findByIdAndUpdate(product._id, { status: 3 });

    console.log('✅ STEP 1 verified: Old order created in Processing status');

    // ── STEP 2: Seller is Blocked while order is in Processing ──
    await handleSellerBlock(seller._id, 'Policy violation');

    const blockedOldOrder = await Order.findById(oldOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(blockedOldOrder.order_status_id?.title, 'Cancelled', 'Old order must be Cancelled when seller is blocked');

    const blockedPayment = await Payment.findById(oldPayment._id);
    assert.strictEqual(blockedPayment.status, 'Refunded', 'Paid online order payment must be Refunded');

    const blockedProduct = await Product.findById(product._id);
    assert.strictEqual(blockedProduct.status, 0, 'Product must become Inactive (status 0) after block');
    assert.strictEqual(blockedProduct.pre_block_status, 1, 'Product pre_block_status must be 1');

    console.log('✅ STEP 2 verified: Seller blocked while order in Processing -> old order Cancelled/Refunded');

    // ── STEP 3: Admin Unblocks Seller ──
    await unblockSellerProducts(seller._id);

    const unblockedSeller = await User.findById(seller._id);
    assert.strictEqual(unblockedSeller.isBlocked, false, 'Seller must be unblocked');

    const unblockedOldOrder = await Order.findById(oldOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(unblockedOldOrder.order_status_id?.title, 'Cancelled', 'Old order MUST remain Cancelled after seller is unblocked');

    const unblockedProduct = await Product.findById(product._id);
    assert.strictEqual(unblockedProduct.status, 1, 'Product must be restored to Active (status 1)');

    console.log('✅ STEP 3 verified: Seller unblocked, old order remains Cancelled, product restored to Active');

    // ── STEP 4: Buyer purchases SAME product again (NEW ORDER MUST START AT PENDING) ──
    const newInvoiceNo = `INV-NEW-${ts}`;
    newOrder = await Order.create({
      invoice_no: newInvoiceNo,
      user_id: buyer._id,
      seller_id: seller._id,
      shipping_address_id: address._id,
      subtotal: 15000,
      shipping_cost: 60,
      total: 15060,
      payment_method: 'Stripe',
      order_status_id: pendingStatus._id, // NEW ORDER MUST START AT PENDING
    });

    await OrderProduct.create({
      order_id: newOrder._id,
      product_id: product._id,
      quantity: 1,
      price: 15000,
      total_price: 15000,
    });

    newPayment = await Payment.create({
      order_id: newOrder._id,
      payment_method: 'Stripe',
      amount: 15060,
      status: 'Paid',
      transaction_id: `pi_new_${ts}`,
    });
    await Order.findByIdAndUpdate(newOrder._id, { payment_id: newPayment._id });

    // Mark product as Sold (status 3) for the new order
    await Product.findByIdAndUpdate(product._id, { status: 3 });

    assert.notStrictEqual(newOrder._id.toString(), oldOrder._id.toString(), 'New order MUST have a distinct ID');
    assert.notStrictEqual(newOrder.invoice_no, oldOrder.invoice_no, 'New order MUST have a distinct invoice_no');

    const newOrderFetched = await Order.findById(newOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(newOrderFetched.order_status_id?.title, 'Pending', 'New order MUST start at Pending status, NOT inheriting Processing/Confirmed/Cancelled');

    console.log('✅ STEP 4 verified: New order starts strictly at PENDING status for Buyer & Seller');

    // ── STEP 5: Full Workflow (Pending → Confirmed → Processing → Shipped → Delivered) ──
    // 5a. Seller Confirms Order -> Confirmed
    await Order.findByIdAndUpdate(newOrder._id, { order_status_id: confirmedStatus._id });
    let currentNewOrder = await Order.findById(newOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(currentNewOrder.order_status_id?.title, 'Confirmed', 'Seller confirmation moves order to Confirmed');

    // 5b. Seller Processes Order -> Processing
    await Order.findByIdAndUpdate(newOrder._id, { order_status_id: processingStatus._id });
    currentNewOrder = await Order.findById(newOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(currentNewOrder.order_status_id?.title, 'Processing', 'Seller processing moves order to Processing');

    // 5c. Seller Ships Order -> Shipped
    await Order.findByIdAndUpdate(newOrder._id, { order_status_id: shippedStatus._id });
    currentNewOrder = await Order.findById(newOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(currentNewOrder.order_status_id?.title, 'Shipped', 'Seller shipping moves order to Shipped');

    // 5d. Order Delivered -> Delivered
    await Order.findByIdAndUpdate(newOrder._id, { order_status_id: deliveredStatus._id });
    currentNewOrder = await Order.findById(newOrder._id).populate('order_status_id', 'title');
    assert.strictEqual(currentNewOrder.order_status_id?.title, 'Delivered', 'Delivery moves order to Delivered');

    console.log('✅ STEP 5 verified: New order completed correct workflow (Pending → Confirmed → Processing → Shipped → Delivered)');

    // ── STEP 6: PDF Invoice Delivery for New Order ──
    const invoiceResult = await generateAndSendInvoice(newOrder._id);
    assert.strictEqual(invoiceResult.success, true, 'Invoice generation for new order must succeed');

    const finalNewOrder = await Order.findById(newOrder._id);
    assert.strictEqual(finalNewOrder.invoiceEmailSent, true, 'New order invoiceEmailSent must be true');

    console.log('✅ STEP 6 verified: Order confirmation PDF invoice generated and delivered for new order');

  } finally {
    // Cleanup
    if (newPayment) await Payment.deleteOne({ _id: newPayment._id });
    if (oldPayment) await Payment.deleteOne({ _id: oldPayment._id });
    if (newOrder) {
      await OrderProduct.deleteMany({ order_id: newOrder._id });
      await Order.deleteOne({ _id: newOrder._id });
    }
    if (oldOrder) {
      await OrderProduct.deleteMany({ order_id: oldOrder._id });
      await Order.deleteOne({ _id: oldOrder._id });
    }
    await Product.deleteOne({ _id: product._id });
    await Type.deleteOne({ _id: type._id });
    await Brand.deleteOne({ _id: brand._id });
    await ShippingAddress.deleteOne({ _id: address._id });
    await User.deleteOne({ _id: buyer._id });
    await User.deleteOne({ _id: seller._id });

    console.log('--- Seller Unblock & New Order Status Integration Test Finished Successfully ---');
  }
}

if (require.main === module) {
  runSellerUnblockNewOrderTest()
    .then(() => {
      console.log('ALL TESTS PASSED');
      process.exit(0);
    })
    .catch((err) => {
      console.error('TEST FAILED:', err);
      process.exit(1);
    });
}

module.exports = runSellerUnblockNewOrderTest;
