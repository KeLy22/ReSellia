const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Role = require('../models/Role');
const Product = require('../models/Product');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const OrderStatus = require('../models/OrderStatus');
const Payment = require('../models/Payment');
const ShippingAddress = require('../models/ShippingAddress');
const { generateCancellationPDF, generateRefundPDF, generateInvoicePDF } = require('../utils/pdfGenerator');
const { sendCancellationPDFEmail, sendRefundPDFEmail, processOrderCancellationAndRefund } = require('../services/cancellationService');
const { handleSellerBlock } = require('../services/sellerBlockService');
const { generateAndSendInvoice } = require('../services/invoiceService');

async function runTests() {
  console.log('--- Starting Cancellation & Refund Workflow Test Suite ---');
  await mongoose.connect(process.env.MONGO_URI);

  let passedCount = 0;
  let failedCount = 0;

  function assert(condition, message) {
    if (!condition) {
      console.error(`❌ FAIL: ${message}`);
      failedCount++;
      throw new Error(`Assertion failed: ${message}`);
    } else {
      console.log(`✅ PASS: ${message}`);
      passedCount++;
    }
  }

  try {
    // Setup test users & roles
    let buyerRole = await Role.findOne({ prefix: 'buyer' });
    if (!buyerRole) buyerRole = await Role.create({ title: 'Buyer', prefix: 'buyer', status: 1 });

    let sellerRole = await Role.findOne({ prefix: 'seller' });
    if (!sellerRole) sellerRole = await Role.create({ title: 'Seller', prefix: 'seller', status: 1 });

    const testTimestamp = Date.now();
    const testBuyer = await User.create({
      name: `Test Buyer ${testTimestamp}`,
      email: `buyer_${testTimestamp}@example.com`,
      password: 'password123',
      role_id: buyerRole._id,
      status: 'Active',
    });

    const testSeller = await User.create({
      name: `Test Seller ${testTimestamp}`,
      email: `seller_${testTimestamp}@example.com`,
      password: 'password123',
      role_id: sellerRole._id,
      status: 'Active',
    });

    const testAddress = await ShippingAddress.create({
      user_id: testBuyer._id,
      full_name: 'Test Buyer',
      phone: '+8801700000000',
      address_line_1: 'House 12, Road 4',
      city: 'Dhaka',
      state: 'Dhaka',
      postal_code: '1212',
      country: 'Bangladesh',
    });

    const Brand = require('../models/Brand');
    const Type = require('../models/Type');

    const testBrand = await Brand.create({
      title: `Brand ${testTimestamp}`,
      slug: `brand-${testTimestamp}`,
      status: '1',
    });

    const testType = await Type.create({
      title: `Type ${testTimestamp}`,
      slug: `type-${testTimestamp}`,
      brand_id: testBrand._id,
      status: '1',
    });

    const testProduct = await Product.create({
      title: `Gold Ring ${testTimestamp}`,
      slug: `gold-ring-${testTimestamp}`,
      user_id: testSeller._id,
      brand_id: testBrand._id,
      type_id: testType._id,
      price: 5000,
      status: 3, // Sold
    });

    let pendingStatus = await OrderStatus.findOne({ title: 'Pending' });
    if (!pendingStatus) pendingStatus = await OrderStatus.create({ title: 'Pending' });

    let confirmedStatus = await OrderStatus.findOne({ title: 'Confirmed' });
    if (!confirmedStatus) confirmedStatus = await OrderStatus.create({ title: 'Confirmed' });

    let deliveredStatus = await OrderStatus.findOne({ title: 'Delivered' });
    if (!deliveredStatus) deliveredStatus = await OrderStatus.create({ title: 'Delivered' });

    // ─────────────────────────────────────────────────────────
    // TEST 1: PDF Generation Buffers
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 1] Testing Cancellation & Refund PDF buffer generation...');
    const dummyOrder = {
      invoice_no: `INV-TEST-${testTimestamp}`,
      createdAt: new Date(),
      subtotal: 5000,
      shipping_cost: 60,
      total: 5060,
      user_id: { name: 'Test Buyer', email: 'buyer@example.com' },
      shipping_address_id: testAddress,
      payment_method: 'Stripe',
      cancelledAt: new Date(),
      cancelledBy: 'Seller',
      cancellation_reason: 'Item out of stock',
      refund_amount: 5060,
      refund_transaction_id: 're_test_12345',
      refund_datetime: new Date(),
    };

    const dummyItems = [{ product_id: { title: 'Gold Ring' }, quantity: 1, price: 5000, total_price: 5000 }];

    const cancelBuffer = await generateCancellationPDF(dummyOrder, dummyItems, {
      cancelledBy: 'Seller',
      reason: 'Item out of stock',
    });
    assert(Buffer.isBuffer(cancelBuffer) && cancelBuffer.length > 500, 'Cancellation PDF buffer created and non-empty');
    assert(cancelBuffer.toString('ascii', 0, 4) === '%PDF', 'Cancellation PDF has valid %PDF header');

    const refundBuffer = await generateRefundPDF(dummyOrder, dummyItems, {
      refundId: 're_test_12345',
      refundAmount: 5060,
    });
    assert(Buffer.isBuffer(refundBuffer) && refundBuffer.length > 500, 'Refund PDF buffer created and non-empty');
    assert(refundBuffer.toString('ascii', 0, 4) === '%PDF', 'Refund PDF has valid %PDF header');

    // ─────────────────────────────────────────────────────────
    // TEST 2: Cash on Delivery (COD) Order Cancellation
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 2] Testing Cash on Delivery (COD) cancellation workflow...');
    const codOrder = await Order.create({
      invoice_no: `INV-COD-${testTimestamp}`,
      user_id: testBuyer._id,
      seller_id: testSeller._id,
      shipping_address_id: testAddress._id,
      subtotal: 5000,
      shipping_cost: 60,
      total: 5060,
      order_status_id: pendingStatus._id,
    });

    const codPayment = await Payment.create({
      order_id: codOrder._id,
      payment_method: 'Cash on Delivery',
      amount: 5060,
      status: 'Pending',
    });
    codOrder.payment_id = codPayment._id;
    await codOrder.save();

    await OrderProduct.create({
      order_id: codOrder._id,
      product_id: testProduct._id,
      quantity: 1,
      price: 5000,
      total_price: 5000,
    });

    const codCancelResult = await processOrderCancellationAndRefund({
      orderId: codOrder._id,
      cancelledBy: 'seller',
      reason: 'Buyer changed mind (COD)',
      restoreProducts: true,
      autoEmail: true,
    });

    const refreshedCodOrder = await Order.findById(codOrder._id).populate('order_status_id', 'title');
    const refreshedCodPayment = await Payment.findById(codPayment._id);

    assert(refreshedCodOrder.order_status_id?.title === 'Cancelled', 'COD Order status changed to Cancelled');
    assert(refreshedCodOrder.cancellationEmailSent === true, 'COD Cancellation PDF email marked as sent');
    assert(refreshedCodOrder.refundEmailSent === false, 'COD Refund PDF email NOT sent (no advance payment)');
    assert(refreshedCodPayment.status === 'Cancelled', 'COD Payment status changed to Cancelled');
    assert(refreshedCodOrder.refund_amount.toString() === '0', 'COD refund_amount is 0');

    // ─────────────────────────────────────────────────────────
    // TEST 3: Stripe / Online Paid Order Cancellation
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 3] Testing Stripe/Online prepaid cancellation workflow...');
    const stripeOrder = await Order.create({
      invoice_no: `INV-STRIPE-${testTimestamp}`,
      user_id: testBuyer._id,
      seller_id: testSeller._id,
      shipping_address_id: testAddress._id,
      subtotal: 5000,
      shipping_cost: 60,
      total: 5060,
      order_status_id: confirmedStatus._id,
    });

    const stripePayment = await Payment.create({
      order_id: stripeOrder._id,
      payment_method: 'Stripe',
      amount: 5060,
      status: 'Paid',
      transaction_id: `pi_test_${testTimestamp}`,
    });
    stripeOrder.payment_id = stripePayment._id;
    await stripeOrder.save();

    await OrderProduct.create({
      order_id: stripeOrder._id,
      product_id: testProduct._id,
      quantity: 1,
      price: 5000,
      total_price: 5000,
    });

    const stripeCancelResult = await processOrderCancellationAndRefund({
      orderId: stripeOrder._id,
      cancelledBy: 'seller',
      reason: 'Damage discovered before shipment',
      restoreProducts: true,
      autoEmail: true,
    });

    const refreshedStripeOrder = await Order.findById(stripeOrder._id).populate('order_status_id', 'title');
    const refreshedStripePayment = await Payment.findById(stripePayment._id);

    assert(refreshedStripeOrder.order_status_id?.title === 'Cancelled', 'Stripe Order status changed to Cancelled');
    assert(refreshedStripeOrder.cancellationEmailSent === true, 'Stripe Cancellation PDF email dispatched');
    assert(refreshedStripePayment.status === 'Refunded', 'Stripe Payment status updated to Refunded');
    assert(refreshedStripeOrder.refund_status === 'Refunded', 'Stripe Order refund_status marked Refunded');
    assert(refreshedStripeOrder.refundEmailSent === true, 'Stripe Refund Confirmation PDF email dispatched after refund completion');
    assert(Boolean(refreshedStripeOrder.refund_transaction_id), 'Refund transaction ID saved on order');

    // ─────────────────────────────────────────────────────────
    // TEST 4: Strict Refund Gate (No premature Refund PDF)
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 4] Testing Strict Refund Gate on pending/unpaid order...');
    const pendingOrder = await Order.create({
      invoice_no: `INV-GATE-${testTimestamp}`,
      user_id: testBuyer._id,
      seller_id: testSeller._id,
      shipping_address_id: testAddress._id,
      subtotal: 3000,
      shipping_cost: 60,
      total: 3060,
      order_status_id: pendingStatus._id,
      refund_status: 'Processing', // Still processing, not yet Refunded
    });

    const pendingPayment = await Payment.create({
      order_id: pendingOrder._id,
      payment_method: 'Stripe',
      amount: 3060,
      status: 'Processing',
      transaction_id: `pi_test_gate_${testTimestamp}`,
    });
    pendingOrder.payment_id = pendingPayment._id;
    await pendingOrder.save();

    const gateResult = await sendRefundPDFEmail(pendingOrder._id);
    assert(gateResult.success === false, 'Strict gate prevented sending Refund PDF while status is still Processing');
    assert(gateResult.error.includes('Refund has not completed successfully yet'), 'Correct gate error message returned');

    // ─────────────────────────────────────────────────────────
    // TEST 5: Duplicate Email & Duplicate Refund Prevention
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 5] Testing duplicate prevention (idempotency)...');
    const dupCancelEmailResult = await sendCancellationPDFEmail(refreshedStripeOrder._id);
    assert(dupCancelEmailResult.success === true && dupCancelEmailResult.alreadySent === true, 'Duplicate cancellation email prevented');

    const dupRefundEmailResult = await sendRefundPDFEmail(refreshedStripeOrder._id);
    assert(dupRefundEmailResult.success === true && dupRefundEmailResult.alreadySent === true, 'Duplicate refund confirmation email prevented');

    // Re-running processOrderCancellationAndRefund on already refunded order
    const repeatCancelResult = await processOrderCancellationAndRefund({
      orderId: refreshedStripeOrder._id,
      cancelledBy: 'seller',
      reason: 'Repeated cancel call',
    });
    assert(repeatCancelResult.success === true, 'Idempotent repeated cancellation completed safely without error');

    // ─────────────────────────────────────────────────────────
    // TEST 6: Seller Blocking Integration
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 6] Testing seller blocking cancellation and refund workflow...');
    // Create an active undelivered order for the seller
    const blockOrderActive = await Order.create({
      invoice_no: `INV-BLOCK-ACT-${testTimestamp}`,
      user_id: testBuyer._id,
      seller_id: testSeller._id,
      shipping_address_id: testAddress._id,
      subtotal: 4000,
      shipping_cost: 60,
      total: 4060,
      order_status_id: confirmedStatus._id,
    });
    const blockPayActive = await Payment.create({
      order_id: blockOrderActive._id,
      payment_method: 'Stripe',
      amount: 4060,
      status: 'Paid',
      transaction_id: `pi_test_block_${testTimestamp}`,
    });
    blockOrderActive.payment_id = blockPayActive._id;
    await blockOrderActive.save();

    await OrderProduct.create({
      order_id: blockOrderActive._id,
      product_id: testProduct._id,
      quantity: 1,
      price: 4000,
      total_price: 4000,
    });

    // Create a delivered order (must NOT be cancelled)
    const blockOrderDelivered = await Order.create({
      invoice_no: `INV-BLOCK-DEL-${testTimestamp}`,
      user_id: testBuyer._id,
      seller_id: testSeller._id,
      shipping_address_id: testAddress._id,
      subtotal: 2000,
      shipping_cost: 60,
      total: 2060,
      order_status_id: deliveredStatus._id,
    });

    const blockResult = await handleSellerBlock(testSeller._id, 'Fraud investigation');
    assert(blockResult.success === true, 'Seller blocked successfully');

    const checkActiveOrder = await Order.findById(blockOrderActive._id).populate('order_status_id', 'title');
    const checkDeliveredOrder = await Order.findById(blockOrderDelivered._id).populate('order_status_id', 'title');

    assert(checkActiveOrder.order_status_id?.title === 'Cancelled', 'Active undelivered order cancelled on seller block');
    assert(checkActiveOrder.cancellationEmailSent === true, 'Cancellation PDF emailed on seller block');
    assert(checkActiveOrder.refund_status === 'Refunded', 'Paid order refunded on seller block');
    assert(checkActiveOrder.refundEmailSent === true, 'Refund Confirmation PDF emailed on seller block');
    assert(checkDeliveredOrder.order_status_id?.title === 'Delivered', 'Delivered order remains Delivered and untouched');

    // ─────────────────────────────────────────────────────────
    // TEST 7: Order Confirmation PDF Unchanged
    // ─────────────────────────────────────────────────────────
    console.log('\n[Test 7] Testing that existing Order Confirmation PDF functionality remains intact...');
    const confirmOrder = await Order.create({
      invoice_no: `INV-CONFIRM-${testTimestamp}`,
      user_id: testBuyer._id,
      seller_id: testSeller._id,
      shipping_address_id: testAddress._id,
      subtotal: 1500,
      shipping_cost: 60,
      total: 1560,
      order_status_id: confirmedStatus._id,
    });

    const invoiceResult = await generateAndSendInvoice(confirmOrder._id);
    assert(invoiceResult.success === true, 'Existing generateAndSendInvoice works properly');

    const checkConfirmOrder = await Order.findById(confirmOrder._id);
    assert(checkConfirmOrder.invoiceEmailSent === true, 'Order Confirmation invoice marked as sent');

    console.log(`\n========================================`);
    console.log(`Test Suite Complete: ${passedCount} passed, ${failedCount} failed.`);
    console.log(`========================================\n`);
  } finally {
    await mongoose.disconnect();
  }
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
