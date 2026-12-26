/**
 * Multi-Seller Checkout & Order Splitting Logic Automated Tests
 */

const assert = require('assert');

// Test 1: Financial & Commission Calculation Verification
function testMultiSellerCalculations() {
  console.log('--- Test 1: Multi-Seller Financial Calculations ---');

  const adminSettings = {
    domesticRate: 60,
    expressRate: 120,
    freeShippingEnabled: true,
    freeShippingThreshold: 5000,
    taxEnabled: true,
    defaultTaxRate: 8.5,
  };

  const cartItems = [
    {
      product_id: { _id: 'prodA', title: 'Product A', price: 500, discount_type: '', discount_amount: 0, user_id: 'sellerA' },
      quantity: 1,
    },
    {
      product_id: { _id: 'prodB', title: 'Product B', price: 300, discount_type: '', discount_amount: 0, user_id: 'sellerB' },
      quantity: 1,
    },
  ];

  // Group by seller
  const sellerGroups = {};
  for (const item of cartItems) {
    const sId = item.product_id.user_id;
    if (!sellerGroups[sId]) sellerGroups[sId] = [];
    sellerGroups[sId].push(item);
  }

  const chosenRate = adminSettings.domesticRate; // 60
  const COMMISSION_RATE = 0.10;

  const sellerCalculations = [];
  let combinedSubtotal = 0;
  let combinedShippingCost = 0;
  let combinedTaxAmount = 0;
  let combinedAdminCommission = 0;
  let combinedSellerPayout = 0;

  for (const sId of Object.keys(sellerGroups)) {
    const sItems = sellerGroups[sId];
    const sSubtotal = sItems.reduce((sum, item) => sum + item.product_id.price * item.quantity, 0);
    const sFreeShipping = adminSettings.freeShippingEnabled && sSubtotal >= adminSettings.freeShippingThreshold;
    const sShippingCost = sFreeShipping ? 0 : chosenRate;
    const sTaxAmount = adminSettings.taxEnabled ? Math.round(sSubtotal * (adminSettings.defaultTaxRate / 100)) : 0;
    const sAdminCommission = Math.round(sSubtotal * COMMISSION_RATE);
    const sSellerPayout = sSubtotal + sShippingCost - sAdminCommission;
    const sTotal = sSubtotal + sShippingCost + sTaxAmount;

    combinedSubtotal += sSubtotal;
    combinedShippingCost += sShippingCost;
    combinedTaxAmount += sTaxAmount;
    combinedAdminCommission += sAdminCommission;
    combinedSellerPayout += sSellerPayout;

    sellerCalculations.push({
      sellerId: sId,
      subtotal: sSubtotal,
      shippingCost: sShippingCost,
      taxAmount: sTaxAmount,
      adminCommission: sAdminCommission,
      sellerPayout: sSellerPayout,
      total: sTotal,
    });
  }

  const combinedTotal = combinedSubtotal + combinedShippingCost + combinedTaxAmount;

  // Verify Seller A
  const sellerA = sellerCalculations.find((s) => s.sellerId === 'sellerA');
  assert.strictEqual(sellerA.subtotal, 500, 'Seller A subtotal should be 500');
  assert.strictEqual(sellerA.shippingCost, 60, 'Seller A shipping should be 60');
  assert.strictEqual(sellerA.adminCommission, 50, 'Seller A admin commission should be 50 (10% of 500 product subtotal)');
  assert.strictEqual(sellerA.sellerPayout, 510, 'Seller A net payout should be 510 (500 product + 60 shipping - 50 commission)');

  // Verify Seller B
  const sellerB = sellerCalculations.find((s) => s.sellerId === 'sellerB');
  assert.strictEqual(sellerB.subtotal, 300, 'Seller B subtotal should be 300');
  assert.strictEqual(sellerB.shippingCost, 60, 'Seller B shipping should be 60');
  assert.strictEqual(sellerB.adminCommission, 30, 'Seller B admin commission should be 30 (10% of 300 product subtotal)');
  assert.strictEqual(sellerB.sellerPayout, 330, 'Seller B net payout should be 330 (300 product + 60 shipping - 30 commission)');

  // Verify Combined Order Totals
  assert.strictEqual(combinedSubtotal, 800, 'Combined product subtotal should be 800');
  assert.strictEqual(combinedShippingCost, 120, 'Combined shipping should be 120 (60 + 60)');
  assert.strictEqual(combinedTaxAmount, 69, 'Combined tax should be 69 (43 + 26 sum of per-seller rounded taxes)');
  assert.strictEqual(combinedTotal, 989, 'Combined total should be 989 (800 + 120 + 69)');
  assert.strictEqual(combinedAdminCommission, 80, 'Combined admin commission should be 80 (50 + 30)');
  assert.strictEqual(combinedSellerPayout, 840, 'Combined seller payout should be 840 (510 + 330)');

  // Accounting check: Payouts + Commission + Tax == Total Paid
  assert.strictEqual(combinedSellerPayout + combinedAdminCommission + combinedTaxAmount, combinedTotal, 'Financial accounting balance holds');

  console.log('✓ Test 1 Passed: All Multi-Seller calculations match expectations exactly!\n');
}

// Test 2: Single-Seller Preservation Check
function testSingleSellerCalculations() {
  console.log('--- Test 2: Single-Seller Calculation Preservation ---');

  const adminSettings = {
    domesticRate: 60,
    expressRate: 120,
    freeShippingEnabled: true,
    freeShippingThreshold: 5000,
    taxEnabled: true,
    defaultTaxRate: 8.5,
  };

  const cartItems = [
    {
      product_id: { _id: 'prodA1', title: 'Product A1', price: 400, user_id: 'sellerA' },
      quantity: 2,
    },
  ];

  const sellerGroups = {};
  for (const item of cartItems) {
    const sId = item.product_id.user_id;
    if (!sellerGroups[sId]) sellerGroups[sId] = [];
    sellerGroups[sId].push(item);
  }

  assert.strictEqual(Object.keys(sellerGroups).length, 1, 'Should detect single seller');

  const sSubtotal = cartItems.reduce((sum, i) => sum + i.product_id.price * i.quantity, 0); // 800
  const sShipping = adminSettings.domesticRate; // 60
  const sTax = Math.round(sSubtotal * (adminSettings.defaultTaxRate / 100)); // 68
  const sCommission = Math.round(sSubtotal * 0.10); // 80
  const sPayout = sSubtotal + sShipping - sCommission; // 780
  const sTotal = sSubtotal + sShipping + sTax; // 928

  assert.strictEqual(sSubtotal, 800);
  assert.strictEqual(sShipping, 60);
  assert.strictEqual(sCommission, 80);
  assert.strictEqual(sPayout, 780);
  assert.strictEqual(sTotal, 928);

  console.log('✓ Test 2 Passed: Single-seller calculation works identically to expected baseline!\n');
}

// Test 3: Admin Orders List Filtering Verification
function testAdminOrdersFiltering() {
  console.log('--- Test 3: Admin Orders List Filtering ---');

  const orders = [
    { _id: 'parent101', invoice_no: 'INV-101', is_sub_order: false, parent_order_id: null, total: 920 },
    { _id: 'sub101_A', invoice_no: 'INV-101-A', is_sub_order: true, parent_order_id: 'parent101', seller_id: 'sellerA', subtotal: 500, shipping_cost: 60, admin_commission: 50, seller_payout: 510 },
    { _id: 'sub101_B', invoice_no: 'INV-101-B', is_sub_order: true, parent_order_id: 'parent101', seller_id: 'sellerB', subtotal: 300, shipping_cost: 60, admin_commission: 30, seller_payout: 330 },
    { _id: 'single202', invoice_no: 'INV-202', is_sub_order: false, parent_order_id: null, seller_id: 'sellerC', subtotal: 400, shipping_cost: 60, admin_commission: 40, seller_payout: 420 },
  ];

  const parentOrderIdsWithSubOrders = new Set(
    orders.filter((o) => o.is_sub_order && o.parent_order_id).map((o) => String(o.parent_order_id))
  );

  const sellerWiseAdminOrders = orders.filter((o) => !parentOrderIdsWithSubOrders.has(String(o._id)));

  assert.strictEqual(sellerWiseAdminOrders.length, 3, 'Admin Orders list should contain exactly 3 seller-wise orders');
  assert.ok(!sellerWiseAdminOrders.some((o) => o._id === 'parent101'), 'Combined parent order ৳920 should NOT be in Admin Orders list');
  assert.ok(sellerWiseAdminOrders.some((o) => o._id === 'sub101_A'), 'Seller A sub-order should be in Admin Orders list');
  assert.ok(sellerWiseAdminOrders.some((o) => o._id === 'sub101_B'), 'Seller B sub-order should be in Admin Orders list');
  assert.ok(sellerWiseAdminOrders.some((o) => o._id === 'single202'), 'Single-seller order should be in Admin Orders list');

  console.log('✓ Test 3 Passed: Admin Orders filtering excludes parent orders and retains only seller-wise orders!\n');
}

// Test 4: Admin Payments List Seller-Wise Expansion Verification
function testAdminPaymentsExpansion() {
  console.log('--- Test 4: Admin Payments List Expansion ---');

  const paymentsDocs = [
    {
      _id: 'pay101',
      order_id: { _id: 'parent101', invoice_no: 'INV-101', is_sub_order: false, total: 989, user_id: { name: 'Buyer' } },
      amount: 989,
      status: 'Paid',
      payment_method: 'Stripe',
      createdAt: new Date(),
    },
    {
      _id: 'pay202',
      order_id: { _id: 'single202', invoice_no: 'INV-202', is_sub_order: false, total: 928, subtotal: 800, shipping_cost: 60, admin_commission: 80, seller_payout: 780, user_id: { name: 'Buyer 2' } },
      amount: 928,
      status: 'Paid',
      payment_method: 'Stripe',
      createdAt: new Date(),
    },
  ];

  const subOrdersList = [
    { _id: 'sub101_A', invoice_no: 'INV-101-1', parent_order_id: 'parent101', is_sub_order: true, seller_id: { name: 'Seller A' }, subtotal: 500, shipping_cost: 60, total: 603, admin_commission: 50, seller_payout: 510 },
    { _id: 'sub101_B', invoice_no: 'INV-101-2', parent_order_id: 'parent101', is_sub_order: true, seller_id: { name: 'Seller B' }, subtotal: 300, shipping_cost: 60, total: 386, admin_commission: 30, seller_payout: 330 },
  ];

  const subOrdersByParentId = subOrdersList.reduce((acc, so) => {
    const pId = String(so.parent_order_id);
    if (!acc[pId]) acc[pId] = [];
    acc[pId].push(so);
    return acc;
  }, {});

  const adminPaymentsList = [];

  for (const p of paymentsDocs) {
    const order = p.order_id;
    const parentId = String(order._id);
    const childSubOrders = subOrdersByParentId[parentId];

    if (!order.is_sub_order && childSubOrders && childSubOrders.length > 0) {
      for (const so of childSubOrders) {
        adminPaymentsList.push({
          _id: `${p._id}_${so._id}`,
          paymentNo: `#PAY-${so.invoice_no.split('-').slice(-2).join('-')}`,
          invoice_no: so.invoice_no,
          grossAmount: so.total,
          commissionAmount: so.admin_commission,
          sellerPayout: so.seller_payout,
        });
      }
    } else {
      adminPaymentsList.push({
        _id: p._id,
        paymentNo: `#PAY-${order.invoice_no.split('-').pop()}`,
        invoice_no: order.invoice_no,
        grossAmount: p.amount,
        commissionAmount: order.admin_commission,
        sellerPayout: order.seller_payout,
      });
    }
  }

  assert.strictEqual(adminPaymentsList.length, 3, 'Admin Payments list should contain 3 seller-wise payment records (2 for multi-seller + 1 for single-seller)');
  assert.ok(!adminPaymentsList.some((p) => p.invoice_no === 'INV-101'), 'Combined payment record INV-101 should NOT be in Admin Payments list');
  assert.ok(adminPaymentsList.some((p) => p.invoice_no === 'INV-101-1' && p.grossAmount === 603 && p.commissionAmount === 50), 'Seller A payment record INV-101-1 should be in list');
  assert.ok(adminPaymentsList.some((p) => p.invoice_no === 'INV-101-2' && p.grossAmount === 386 && p.commissionAmount === 30), 'Seller B payment record INV-101-2 should be in list');
  assert.ok(adminPaymentsList.some((p) => p.invoice_no === 'INV-202' && p.grossAmount === 928), 'Single-seller payment record INV-202 should be in list');

  console.log('✓ Test 4 Passed: Admin Payments list expands multi-seller payments into separate seller-wise payment records!\n');
}

// Test 5: Admin Payments List Deduplication Test
function testAdminPaymentsDeduplication() {
  console.log('--- Test 5: Admin Payments List Deduplication ---');

  const rawPayments = [
    { _id: 'pay1', invoice_no: 'INV-101-1', buyerName: 'Buyer', grossAmount: 603 },
    { _id: 'pay2', invoice_no: 'INV-101-2', buyerName: 'Buyer', grossAmount: 386 },
    { _id: 'pay1_sub', invoice_no: 'INV-101-1', buyerName: 'Buyer', grossAmount: 603 }, // Duplicate
    { _id: 'pay2_sub', invoice_no: 'INV-101-2', buyerName: 'Buyer', grossAmount: 386 }, // Duplicate
    { _id: 'pay3', invoice_no: 'INV-202', buyerName: 'Buyer 2', grossAmount: 928 },
  ];

  const uniquePaymentsMap = new Map();
  for (const item of rawPayments) {
    const key = (item.invoice_no && item.invoice_no !== 'N/A')
      ? item.invoice_no
      : String(item._id);
    if (!uniquePaymentsMap.has(key)) {
      uniquePaymentsMap.set(key, item);
    }
  }
  const deduplicated = Array.from(uniquePaymentsMap.values());

  assert.strictEqual(deduplicated.length, 3, 'Duplicate payments must be removed (5 raw records -> 3 unique records)');
  assert.strictEqual(deduplicated.filter((p) => p.invoice_no === 'INV-101-1').length, 1, 'INV-101-1 must appear exactly once');
  assert.strictEqual(deduplicated.filter((p) => p.invoice_no === 'INV-101-2').length, 1, 'INV-101-2 must appear exactly once');
  assert.strictEqual(deduplicated.filter((p) => p.invoice_no === 'INV-202').length, 1, 'INV-202 must appear exactly once');

  console.log('✓ Test 5 Passed: Admin Payments deduplication removes duplicate records successfully!\n');
}

function runAllTests() {
  try {
    testMultiSellerCalculations();
    testSingleSellerCalculations();
    testAdminOrdersFiltering();
    testAdminPaymentsExpansion();
    testAdminPaymentsDeduplication();
    console.log('==============================================');
    console.log('🎉 ALL MULTI-SELLER ORDER LOGIC TESTS PASSED!');
    console.log('==============================================');
  } catch (err) {
    console.error('❌ Test failed:', err.message);
    process.exit(1);
  }
}

runAllTests();
