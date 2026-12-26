import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import api from '../api/client';
import { useLocalization } from '../context/LocalizationContext';
import { getProductDisplayFields, PRODUCT_IMAGE_PLACEHOLDER } from '../utils/productMapper';
import './OrderSuccess.css';

const fmt = (n) => '৳' + Number(n?.$numberDecimal || n || 0).toLocaleString('en-BD', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

export default function OrderSuccess() {
  const { id } = useParams();
  const { state } = useLocation();
  const { t } = useLocalization();
  const [order, setOrder] = useState(state?.order || null);
  const [loading, setLoading] = useState(!state?.order);
  const [show, setShow] = useState(false);
  const [adminSettings, setAdminSettings] = useState({
    taxEnabled: true,
    defaultTaxRate: 8.5,
  });

  useEffect(() => {
    // Trigger entrance animation
    requestAnimationFrame(() => setShow(true));
  }, []);

  useEffect(() => {
    api.get('/api/auth/public-settings')
      .then((r) => {
        if (r.data?.success && r.data?.data) {
          const s = r.data.data;
          setAdminSettings({
            taxEnabled: s.taxEnabled !== undefined ? Boolean(s.taxEnabled) : true,
            defaultTaxRate: s.defaultTaxRate !== undefined ? Number(s.defaultTaxRate.$numberDecimal || s.defaultTaxRate) : 8.5,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (order) return;
    api.get(`/api/orders/${id}`)
      .then((r) => setOrder(r.data?.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id, order]);

  if (loading) {
    return (
      <div className="os-shell">
        <div className="os-loading">{t('Loading your order…')}</div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="os-shell">
        <div className="os-not-found">
          <h2>{t('Order not found')}</h2>
          <Link to="/dashboard" className="os-btn-gold">{t('Back to Dashboard')}</Link>
        </div>
      </div>
    );
  }

  const items = order.items || [];
  const addr = order.shipping_address_id || {};
  const payment = order.payment_id;
  const status = order.order_status_id?.title || 'Pending';

  const orderSubtotal = Number(order.subtotal?.$numberDecimal || order.subtotal || 0);
  const orderShippingCost = Number(order.shipping_cost?.$numberDecimal || order.shipping_cost || 0);
  const orderTotal = Number(order.total?.$numberDecimal || order.total || 0);

  const orderTaxAmount = order.tax_amount !== undefined
    ? Math.round(Number(order.tax_amount?.$numberDecimal || order.tax_amount || 0))
    : Math.round(Math.max(0, orderTotal - orderSubtotal - orderShippingCost));

  const orderTaxRate = order.tax_rate !== undefined && Number(order.tax_rate) > 0
    ? Number(order.tax_rate)
    : adminSettings.defaultTaxRate;

  const showTax = adminSettings.taxEnabled && orderTaxAmount > 0 && orderTaxRate > 0;
  const shippingMethodName = order.shipping_method || (orderShippingCost > 60 ? 'Express Delivery' : 'Standard Shipping');

  return (
    <div className={`os-shell${show ? ' os-shell--visible' : ''}`}>
      {/* Confetti particles */}
      <div className="os-confetti" aria-hidden="true">
        {Array.from({ length: 18 }).map((_, i) => (
          <div key={i} className="os-confetti-dot" style={{ '--i': i }} />
        ))}
      </div>

      <div className="os-card">
        {/* Success icon */}
        <div className="os-icon-wrap">
          <div className="os-icon-ring" />
          <div className="os-icon">✓</div>
        </div>

        <h1 className="os-title">{t('Order Placed!')}</h1>
        <p className="os-subtitle">
          {t('Thank you for your purchase. Your order has been placed successfully and is pending seller confirmation.')}
        </p>

        {/* Invoice */}
        <div className="os-invoice-chip">
          <span>{t('Invoice')}</span>
          <strong>{order.invoice_no}</strong>
        </div>

        {/* Status row */}
        <div className="os-status-row">
          <div className="os-status-badge os-status-badge--pending">{t(status)}</div>
          <span className="os-status-meta">
            {t('Estimated delivery:')} <strong>{t('3–5 business days')}</strong>
          </span>
        </div>

        {/* Items */}
        <div className="os-section">
          <h3 className="os-section-title">{t('Items Ordered')}</h3>
          <div className="os-items">
            {items.map((item, i) => {
              const d = getProductDisplayFields(item.product_id || {});
              const qty = item.quantity || 1;
              const lineTotal = Number(item.total_price?.$numberDecimal || item.total_price || 0);
              return (
                <div key={item._id || i} className="os-item">
                  <img
                    src={d.coverImage}
                    alt={d.title}
                    onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                  />
                  <div className="os-item-info">
                    <span className="os-item-name">{d.title || t('Product')}</span>
                  </div>
                  <span className="os-item-price">{fmt(lineTotal)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sub-Orders Breakdown for Multi-Seller */}
        {order.sub_orders && order.sub_orders.length > 1 && (
          <div className="os-section" style={{ marginTop: '16px', background: 'rgba(255,255,255,0.03)', padding: '14px', borderRadius: '10px' }}>
            <h4 style={{ fontSize: '13px', color: '#c8953f', marginBottom: '8px' }}>📦 Seller Shipments ({order.sub_orders.length})</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {order.sub_orders.map((so) => (
                <div key={so._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', borderBottom: '1px dashed rgba(255,255,255,0.1)', paddingBottom: '6px' }}>
                  <span>
                    <strong>Invoice #{so.invoice_no}</strong> ({so.items?.length || 0} item(s))
                  </span>
                  <span>Shipping: {fmt(so.shipping_cost)} | Total: {fmt(so.total)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Totals */}
        <div className="os-totals">
          <div className="os-total-row">
            <span>{t('Subtotal')}</span>
            <span>{fmt(order.subtotal)}</span>
          </div>
          <div className="os-total-row">
            <span>{t('Shipping')}</span>
            <span>{t(shippingMethodName)} — {orderShippingCost === 0 ? t('FREE') : fmt(order.shipping_cost)}</span>
          </div>
          {showTax && (
            <div className="os-total-row">
              <span>{t('Tax')} ({orderTaxRate}%)</span>
              <span>{fmt(orderTaxAmount)}</span>
            </div>
          )}
          <div className="os-total-row os-total-row--grand">
            <strong>{payment?.payment_method === 'Cash on Delivery' ? t('Total Amount') : t('Total Paid')}</strong>
            <strong className="os-grand-total">{fmt(order.total)}</strong>
          </div>
        </div>

        {/* Delivery + Payment info */}
        <div className="os-info-grid">
          <div className="os-info-block">
            <h4>📦 {t('Deliver to')}</h4>
            <p>{addr.full_name}</p>
            <p>{addr.phone}</p>
            <p>{addr.address_line_1}{addr.address_line_2 ? `, ${addr.address_line_2}` : ''}</p>
            <p>{[addr.city, addr.postal_area, addr.district, addr.state, addr.postal_code].filter(Boolean).join(', ')}</p>
            <p>{addr.country}</p>
          </div>
          <div className="os-info-block">
            <h4>💳 {t('Payment')}</h4>
            <p className="os-payment-method">{t(payment?.payment_method || 'N/A')}</p>
            <p className="os-payment-status">{t(payment?.status || 'Pending')}</p>
          </div>
        </div>

        {/* CTAs */}
        <div className="os-actions">
          <Link to="/buyer/browse" className="os-btn-gold">🛍 {t('Continue Shopping')}</Link>
          <Link to="/buyer/orders" className="os-btn-ghost">{t('View My Orders')}</Link>
        </div>
      </div>
    </div>
  );
}
