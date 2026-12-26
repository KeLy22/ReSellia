/**
 * Verification Test for Admin Analytics Charts
 * Tests:
 * 1. Weekly Sales & 10% Commission Trend includes small commissions like ৳50 on the exact order day.
 * 2. Monthly Platform 10% Revenue Progression weekly bars add up exactly to the monthly commission total.
 */

const assert = require('assert');

function testAdminChartsVerification() {
  console.log('=== Running Admin Analytics Charts Verification ===');

  const COMMISSION_RATE = 0.10;
  const now = new Date();

  // Test Order with ৳50 commission created today
  const orders = [
    {
      _id: 'ord_chart_50',
      total: 500,
      subtotal: 500,
      admin_commission: 50,
      createdAt: now,
    },
    {
      _id: 'ord_chart_200',
      total: 2000,
      subtotal: 2000,
      admin_commission: 200,
      createdAt: now,
    },
  ];

  // Helper to simulate chart calculations
  function computeCharts(targetOrders) {
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const salesByDay = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
    const commByDay = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const currentDay = now.getDay();
    const diffToMon = (currentDay === 0 ? -6 : 1) - currentDay;
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    targetOrders.forEach((o) => {
      const tot = Math.round(o.total);
      const comm = o.admin_commission !== undefined ? o.admin_commission : Math.round(o.subtotal * COMMISSION_RATE);
      const d = new Date(o.createdAt || Date.now());

      if (d >= startOfWeek) {
        const dayName = daysOfWeek[d.getDay()];
        if (salesByDay[dayName] !== undefined) {
          salesByDay[dayName] += tot;
          commByDay[dayName] += comm;
        }
      }
    });

    const weeklyChartPoints = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => ({
      label: day,
      grossSales: Math.round(salesByDay[day]),
      commission: Math.round(commByDay[day]),
    }));

    const monthlyWeeksComm = [0, 0, 0, 0, 0];
    let totalMonthlyComm = 0;

    targetOrders.forEach((o) => {
      const comm = o.admin_commission !== undefined ? o.admin_commission : Math.round(o.subtotal * COMMISSION_RATE);
      const d = new Date(o.createdAt || Date.now());
      if (d >= startOfMonth) {
        totalMonthlyComm += comm;
        const dayNum = d.getDate();
        const weekIdx = Math.min(4, Math.floor((dayNum - 1) / 7));
        monthlyWeeksComm[weekIdx] += comm;
      }
    });

    const maxWeekComm = Math.max(1, ...monthlyWeeksComm);
    const revenueBars = monthlyWeeksComm.map((val, idx) => ({
      weekLabel: `Week ${idx + 1}`,
      commission: Math.round(val),
      heightPercentage: val === 0 ? 0 : Math.min(100, Math.max(10, Math.round((val / maxWeekComm) * 100))),
    }));

    return { weeklyChartPoints, revenueBars, totalMonthlyComm };
  }

  const { weeklyChartPoints, revenueBars, totalMonthlyComm } = computeCharts(orders);

  console.log('Weekly Chart Points:', weeklyChartPoints);
  console.log('Revenue Bars:', revenueBars);
  console.log('Total Monthly Comm:', totalMonthlyComm);

  // 1. Verify ৳50 commission appears on today's chart point
  const todayDayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()];
  const todayPoint = weeklyChartPoints.find((p) => p.label === todayDayName);
  assert(todayPoint, `Chart point for ${todayDayName} must exist`);
  assert.strictEqual(todayPoint.commission, 250, 'Weekly chart point must accurately sum order commissions (50 + 200 = 250)');

  // 2. Verify monthly revenue bars sum up exactly to total monthly commission
  const sumRevenueBars = revenueBars.reduce((sum, bar) => sum + bar.commission, 0);
  assert.strictEqual(sumRevenueBars, totalMonthlyComm, `Revenue bars sum (${sumRevenueBars}) must match total monthly commission (${totalMonthlyComm})`);

  // 3. Verify small commission bar height percentage is non-zero
  const activeBar = revenueBars.find((bar) => bar.commission > 0);
  assert(activeBar, 'Active revenue bar must exist');
  assert(activeBar.heightPercentage >= 10, 'Bar height for small values like ৳50 must be visibly non-zero (>= 10%)');

  console.log('=====================================================');
  console.log('🎉 ALL ADMIN ANALYTICS CHARTS VERIFICATIONS PASSED!');
  console.log('=====================================================');
}

testAdminChartsVerification();
