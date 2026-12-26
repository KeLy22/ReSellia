const COMMISSION_RATE = 0.10;

function isTestRecord(item) {
  const email = String(item?.buyerEmail || item?.user_id?.email || item?.email || '').toLowerCase();
  const name = String(item?.buyerName || item?.user_id?.name || item?.name || '').trim();
  const invoice = String(item?.invoice_no || '').trim();
  if (email.endsWith('@example.com') || email.includes('@example.com')) return true;
  if (/^Test (Buyer|Seller)/i.test(name)) return true;
  if (/^INV-(COD|STRIPE|GATE|BLOCK|CONFIRM)-\d+$/i.test(invoice)) return true;
  return false;
}

function toNumber(value) {
  if (value && typeof value === 'object') {
    if ('$numberDecimal' in value) return Number(value.$numberDecimal);
    if (typeof value.toString === 'function') return Number(value.toString());
  }
  return Number(value) || 0;
}

function getOrderStatus(order) {
  return String(order?.order_status_id?.title || order?.status || 'Pending').trim();
}

function getGrossAmount(order) {
  return Math.round(toNumber(order?.total));
}

function getCommissionAmount(order) {
  if (order?.admin_commission !== undefined && order.admin_commission !== null) {
    return Math.round(toNumber(order.admin_commission));
  }
  return Math.round(toNumber(order?.subtotal) * COMMISSION_RATE);
}

function getOrderDate(order) {
  const value = order?.createdAt || order?.created_at;
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isFinanciallyEligible(order, paymentStatus) {
  return getOrderStatus(order).toLowerCase() !== 'cancelled' && paymentStatus === 'Paid';
}

function buildSellerWisePaymentEntries(payments, subOrders) {
  const subOrdersByParentId = new Map();
  const orderIdsWithPayments = new Set();

  payments.forEach((payment) => {
    const order = payment.order_id;
    const orderId = order?._id || order;
    if (orderId) orderIdsWithPayments.add(String(orderId));
  });

  subOrders.forEach((order) => {
    const parentId = order.parent_order_id ? String(order.parent_order_id) : '';
    if (!parentId) return;
    if (!subOrdersByParentId.has(parentId)) subOrdersByParentId.set(parentId, []);
    subOrdersByParentId.get(parentId).push(order);
  });

  const entries = [];
  payments.forEach((payment) => {
    const order = payment.order_id;
    if (!order || typeof order !== 'object' || !order._id) return;

    const children = subOrdersByParentId.get(String(order._id)) || [];
    const hasDirectChildPayments = children.some((child) => orderIdsWithPayments.has(String(child._id)));

    const paymentDate = payment.payment_datetime || payment.createdAt || null;
    if (!order.is_sub_order && children.length > 0) {
      children
        .filter((child) => !hasDirectChildPayments || !orderIdsWithPayments.has(String(child._id)))
        .forEach((child) => entries.push({ payment, order: child, paymentDate, expanded: true }));
      return;
    }

    entries.push({ payment, order, paymentDate, expanded: false });
  });

  return entries;
}

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function serializeDateRange(start, end) {
  return { startAt: start.toISOString(), endAt: end.toISOString() };
}

function buildOrderStatusBreakdown(orders) {
  const statusCounts = new Map();
  orders.forEach((order) => {
    const status = getOrderStatus(order);
    statusCounts.set(status, (statusCounts.get(status) || 0) + 1);
  });

  const total = orders.length;
  return Array.from(statusCounts.entries())
    .map(([status, count]) => ({
      status,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

function buildRevenueCharts(orders, now = new Date()) {
  const currentDay = now.getDay();
  const daysFromMonday = (currentDay + 6) % 7;
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysFromMonday);
  const endOfWeek = new Date(startOfWeek.getFullYear(), startOfWeek.getMonth(), startOfWeek.getDate() + 7);
  const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weeklyTotals = new Map(dayLabels.map((label) => [label, { grossSales: 0, commission: 0 }]));

  orders.forEach((order) => {
    const date = getOrderDate(order);
    if (!date || date < startOfWeek || date >= endOfWeek) return;
    const dayIndex = (date.getDay() + 6) % 7;
    const label = dayLabels[dayIndex];
    const totals = weeklyTotals.get(label);
    totals.grossSales += getGrossAmount(order);
    totals.commission += getCommissionAmount(order);
  });

  const weeklyChartPoints = dayLabels.map((label, index) => {
    const start = new Date(startOfWeek.getFullYear(), startOfWeek.getMonth(), startOfWeek.getDate() + index);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    const totals = weeklyTotals.get(label);
    return {
      label,
      date: formatDate(start),
      ...serializeDateRange(start, end),
      isToday: start.getTime() === new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
      isFuture: start > new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      grossSales: totals.grossSales,
      commission: totals.commission,
    };
  });

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const weeksInMonth = Math.ceil(daysInMonth / 7);
  const monthlyTotals = Array.from({ length: weeksInMonth }, () => 0);

  orders.forEach((order) => {
    const date = getOrderDate(order);
    if (!date || date < startOfMonth || date >= new Date(now.getFullYear(), now.getMonth() + 1, 1)) return;
    const weekIndex = Math.floor((date.getDate() - 1) / 7);
    monthlyTotals[weekIndex] += getCommissionAmount(order);
  });

  const maxWeekCommission = Math.max(1, ...monthlyTotals);
  const revenueBars = monthlyTotals.map((commission, index) => {
    const start = new Date(now.getFullYear(), now.getMonth(), index * 7 + 1);
    const end = new Date(now.getFullYear(), now.getMonth(), Math.min((index + 1) * 7 + 1, daysInMonth + 1));
    return {
      weekLabel: `Week ${index + 1}`,
      ...serializeDateRange(start, end),
      commission,
      heightPercentage: commission === 0 ? 0 : Math.min(100, Math.max(10, Math.round((commission / maxWeekCommission) * 100))),
    };
  });

  return { weeklyChartPoints, revenueBars };
}

function buildSellerPerformance(orders) {
  const sellers = new Map();
  orders.forEach((order) => {
    if (getOrderStatus(order).toLowerCase() !== 'delivered') return;

    const rawSeller = order.seller_id;
    const seller = rawSeller && typeof rawSeller === 'object' && (rawSeller._id || rawSeller.name || rawSeller.email)
      ? rawSeller
      : {};
    const id = seller._id || (rawSeller && typeof rawSeller.toString === 'function' ? rawSeller.toString() : rawSeller);
    const email = String(seller.email || '').trim();
    const name = String(seller.name || email || '').trim();
    const key = id ? String(id) : (email || name);
    if (!key) return;

    if (!sellers.has(key)) {
      sellers.set(key, {
        id: id ? String(id) : null,
        name: name || 'Seller',
        email,
        orderCount: 0,
        grossSales: 0,
        commissionContributed: 0,
      });
    }

    const performance = sellers.get(key);
    performance.orderCount += 1;
    performance.grossSales += getGrossAmount(order);
    performance.commissionContributed += getCommissionAmount(order);
  });

  return Array.from(sellers.values())
    .sort((a, b) => b.grossSales - a.grossSales || b.orderCount - a.orderCount);
}

module.exports = {
  buildOrderStatusBreakdown,
  buildSellerWisePaymentEntries,
  buildRevenueCharts,
  buildSellerPerformance,
  getCommissionAmount,
  getGrossAmount,
  isFinanciallyEligible,
  isTestRecord,
  getOrderDate,
  getOrderStatus,
  toNumber,
};
