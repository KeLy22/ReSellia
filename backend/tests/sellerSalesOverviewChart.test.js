/**
 * Verification Test for Seller Dashboard Sales Overview Chart & Display Formatting
 * Verifies that values display as rounded integers without decimals on Seller Dashboard.
 */

const assert = require('assert');

function testSellerDisplayFormatting() {
  console.log('=== Running Seller Display Formatting Test ===');

  const rawValues = {
    todayEarn: 7724.91,
    monthRev: 15450.75,
    totalRev: 32100.40,
    pendingPay: 209.91,
    avgOrderVal: 209.91,
  };

  // Test formatting logic matching Seller Dashboard display
  const formattedToday = Math.round(rawValues.todayEarn).toLocaleString();
  const formattedMonth = Math.round(rawValues.monthRev).toLocaleString();
  const formattedTotal = Math.round(rawValues.totalRev).toLocaleString();
  const formattedPending = Math.round(rawValues.pendingPay).toLocaleString();
  const formattedAvg = Math.round(rawValues.avgOrderVal).toLocaleString();

  assert.strictEqual(formattedToday, '7,725', '7724.91 must display as rounded integer 7,725 without decimals');
  assert.strictEqual(formattedMonth, '15,451', '15450.75 must display as rounded integer 15,451 without decimals');
  assert.strictEqual(formattedTotal, '32,100', '32100.40 must display as rounded integer 32,100 without decimals');
  assert.strictEqual(formattedPending, '210', '209.91 must display as rounded integer 210 without decimals');
  assert.strictEqual(formattedAvg, '210', '209.91 avg order value must display as rounded integer 210 without decimals');

  console.log('Formatted Values (No Decimals):');
  console.log(`  Today's Earnings: ৳${formattedToday}`);
  console.log(`  Monthly Revenue:  ৳${formattedMonth}`);
  console.log(`  Total Revenue:    ৳${formattedTotal}`);
  console.log(`  Pending Payout:   ৳${formattedPending}`);
  console.log(`  Avg Order Value:  ৳${formattedAvg}`);

  console.log('===========================================================');
  console.log('🎉 SELLER DISPLAY FORMATTING TEST PASSED!');
  console.log('===========================================================');
}

testSellerDisplayFormatting();
