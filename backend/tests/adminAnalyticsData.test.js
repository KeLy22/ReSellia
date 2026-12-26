const assert = require('assert');
const {
  buildOrderStatusBreakdown,
  buildSellerWisePaymentEntries,
  buildRevenueCharts,
  buildSellerPerformance,
  getCommissionAmount,
  getGrossAmount,
  isFinanciallyEligible,
  isTestRecord,
} = require('../utils/adminAnalytics');

function testStatusBreakdownExcludesTestRecords() {
  const orders = [
    ...Array.from({ length: 7 }, (_, index) => ({
      invoice_no: `INV-LIVE-${index}`,
      order_status_id: { title: 'Cancelled' },
    })),
    ...Array.from({ length: 18 }, (_, index) => ({
      invoice_no: `INV-COD-${index}`,
      order_status_id: { title: 'Cancelled' },
    })),
  ];
  const genuineOrders = orders.filter((order) => !isTestRecord(order));
  const breakdown = buildOrderStatusBreakdown(genuineOrders);

  assert.strictEqual(genuineOrders.length, 7);
  assert.deepStrictEqual(breakdown, [{ status: 'Cancelled', count: 7, percentage: 100 }]);
}

function testCommissionUsesStoredProductSubtotalCommission() {
  const order = { total: 1093, subtotal: 1000, admin_commission: 100 };

  assert.strictEqual(getGrossAmount(order), 1093);
  assert.strictEqual(getCommissionAmount(order), 100);
  assert.strictEqual(isFinanciallyEligible({ status: 'Delivered' }, 'Paid'), true);
  assert.strictEqual(isFinanciallyEligible({ status: 'Cancelled' }, 'Paid'), false);
  assert.strictEqual(isFinanciallyEligible({ status: 'Delivered' }, 'Pending'), false);
}

function testRevenuePeriodsUseCurrentWeekAndMonth() {
  const now = new Date(2025, 4, 14, 12);
  const orders = [
    { total: 1100, admin_commission: 100, createdAt: new Date(2025, 4, 12, 9) },
    { total: 550, admin_commission: 50, createdAt: new Date(2025, 4, 13, 9) },
    { total: 300, admin_commission: 25, createdAt: new Date(2025, 4, 7, 9) },
  ];
  const { weeklyChartPoints, revenueBars } = buildRevenueCharts(orders, now);
  const monday = weeklyChartPoints.find((point) => point.label === 'Mon');
  const secondWeek = revenueBars.find((bar) => bar.weekLabel === 'Week 2');

  assert.strictEqual(monday.date, '2025-05-12');
  assert.strictEqual(monday.grossSales, 1100);
  assert.strictEqual(monday.commission, 100);
  assert.strictEqual(weeklyChartPoints.find((point) => point.isToday).label, 'Wed');
  assert.strictEqual(secondWeek.commission, 150);
  assert.strictEqual(revenueBars.reduce((sum, bar) => sum + bar.commission, 0), 175);
}

function testSellerRankingUsesAllDeliveredSellerOrders() {
  const orders = [
    { seller_id: { _id: 'seller-a', name: 'Seller A', email: 'a@example.test' }, order_status_id: { title: 'Delivered' }, total: 1000, admin_commission: 100 },
    { seller_id: { _id: 'seller-a', name: 'Seller A', email: 'a@example.test' }, order_status_id: { title: 'Delivered' }, total: 500, admin_commission: 50 },
    { seller_id: { _id: 'seller-b', name: 'Seller B', email: 'b@example.test' }, order_status_id: { title: 'Delivered' }, total: 1200, admin_commission: 120 },
    { seller_id: { _id: 'seller-a', name: 'Seller A', email: 'a@example.test' }, order_status_id: { title: 'Pending' }, total: 9000, admin_commission: 900 },
  ];
  const sellers = buildSellerPerformance(orders);

  assert.strictEqual(sellers[0].id, 'seller-a');
  assert.strictEqual(sellers[0].orderCount, 2);
  assert.strictEqual(sellers[0].grossSales, 1500);
  assert.strictEqual(sellers[0].commissionContributed, 150);
  assert.strictEqual(sellers[1].id, 'seller-b');
}

function testPaymentsUseOneSellerLevelRowPerMultiSellerOrder() {
  const parent = { _id: 'parent', invoice_no: 'INV-1', is_sub_order: false };
  const firstChild = { _id: 'child-a', parent_order_id: 'parent', invoice_no: 'INV-1-A', is_sub_order: true };
  const secondChild = { _id: 'child-b', parent_order_id: 'parent', invoice_no: 'INV-1-B', is_sub_order: true };
  const parentPayment = { _id: 'parent-payment', order_id: parent, payment_datetime: new Date('2025-01-01') };
  const firstChildPayment = { _id: 'child-payment', order_id: firstChild, payment_datetime: new Date('2025-01-02') };
  const secondChildPayment = { _id: 'second-child-payment', order_id: secondChild, payment_datetime: new Date('2025-01-03') };

  const allChildPayments = buildSellerWisePaymentEntries(
    [parentPayment, firstChildPayment, secondChildPayment],
    [firstChild, secondChild]
  );
  assert.deepStrictEqual(
    allChildPayments.map((entry) => String(entry.order._id)).sort(),
    ['child-a', 'child-b'],
    'Parent transaction must not be counted in addition to direct child payments.'
  );

  const partialChildPayments = buildSellerWisePaymentEntries(
    [parentPayment, firstChildPayment],
    [firstChild, secondChild]
  );
  assert.strictEqual(
    partialChildPayments.filter((entry) => String(entry.order._id) === 'child-b' && entry.expanded).length,
    1,
    'A parent transaction should cover a seller order that lacks its own payment document.'
  );

  const parentOnly = buildSellerWisePaymentEntries([parentPayment], [firstChild, secondChild]);
  assert.deepStrictEqual(
    parentOnly.map((entry) => String(entry.order._id)),
    ['child-a', 'child-b'],
    'Parent-only payment records should expand into seller-level entries.'
  );
}

testStatusBreakdownExcludesTestRecords();
testCommissionUsesStoredProductSubtotalCommission();
testRevenuePeriodsUseCurrentWeekAndMonth();
testSellerRankingUsesAllDeliveredSellerOrders();
testPaymentsUseOneSellerLevelRowPerMultiSellerOrder();
console.log('Admin analytics data tests passed.');
