const assert = require('assert');
const { getConsistentPaymentStatus } = require('../utils/paymentStatusHelper');

function runPaymentStatusTests() {
  console.log('--- Running Payment Status Consistency Tests ---');

  // Case 1: COD Delivered -> Paid
  assert.strictEqual(
    getConsistentPaymentStatus('Cash on Delivery', 'Delivered', 'Pending'),
    'Paid',
    'COD delivered order should have Paid payment status'
  );

  // Case 2: COD Not Delivered (Shipped/Processing/Pending/Confirmed) -> Pending
  assert.strictEqual(
    getConsistentPaymentStatus('Cash on Delivery', 'Shipped', 'Pending'),
    'Pending',
    'COD shipped order should remain Pending'
  );
  assert.strictEqual(
    getConsistentPaymentStatus('COD', 'Processing', 'Pending'),
    'Pending',
    'COD processing order should remain Pending'
  );

  // Case 3: Online Payment Delivered but payment was NOT confirmed -> Pending
  assert.strictEqual(
    getConsistentPaymentStatus('bKash', 'Delivered', 'Pending'),
    'Pending',
    'Unconfirmed online payment delivered order should stay Pending'
  );
  assert.strictEqual(
    getConsistentPaymentStatus('Stripe', 'Delivered', 'Pending'),
    'Pending',
    'Unconfirmed Stripe payment delivered order should stay Pending'
  );

  // Case 4: Online Payment Delivered and payment WAS confirmed -> Paid
  assert.strictEqual(
    getConsistentPaymentStatus('Stripe', 'Delivered', 'Paid'),
    'Paid',
    'Confirmed Stripe payment delivered order should be Paid'
  );
  assert.strictEqual(
    getConsistentPaymentStatus('Nagad', 'Delivered', 'Paid'),
    'Paid',
    'Confirmed Nagad payment delivered order should be Paid'
  );

  // Case 5: Cancelled Orders
  assert.strictEqual(
    getConsistentPaymentStatus('Cash on Delivery', 'Cancelled', 'Paid'),
    'Refunded',
    'Cancelled paid order should become Refunded'
  );
  assert.strictEqual(
    getConsistentPaymentStatus('Cash on Delivery', 'Cancelled', 'Pending'),
    'Cancelled',
    'Cancelled pending order should become Cancelled'
  );

  // Case 6: Stats & Analytics Revenue Filter Verification
  const mockOrders = [
    { id: '1', method: 'Cash on Delivery', status: 'Delivered', paymentStatus: 'Pending', payout: 500 }, // COD Delivered -> Paid -> Revenue 500
    { id: '2', method: 'Cash on Delivery', status: 'Shipped', paymentStatus: 'Pending', payout: 300 },   // COD Shipped -> Pending -> Pending Payout 300
    { id: '3', method: 'bKash', status: 'Delivered', paymentStatus: 'Pending', payout: 400 },            // Online Delivered but Pending -> Pending Payout 400
    { id: '4', method: 'Stripe', status: 'Processing', paymentStatus: 'Paid', payout: 600 },             // Online Paid -> Paid -> Revenue 600
  ];

  let completedRevenue = 0;
  let pendingPayout = 0;

  mockOrders.forEach((o) => {
    const effectiveStatus = getConsistentPaymentStatus(o.method, o.status, o.paymentStatus);
    if (effectiveStatus === 'Paid') {
      completedRevenue += o.payout;
    } else if (effectiveStatus === 'Pending') {
      pendingPayout += o.payout;
    }
  });

  assert.strictEqual(completedRevenue, 1100, 'Completed revenue should only include Paid orders (500 + 600 = 1100)');
  assert.strictEqual(pendingPayout, 700, 'Pending payout should include Pending payment orders (300 + 400 = 700)');

  console.log('✅ All Payment Status & Revenue Consistency tests passed successfully!');
}

runPaymentStatusTests();
