import React, { useState, useMemo } from 'react';
import { getAssetUrl, request } from '../api/client';
import './AdminOrderPaymentView.css';

const toNumberValue = (value) => {
  if (value && typeof value === 'object' && '$numberDecimal' in value) {
    return Number(value.$numberDecimal);
  }
  return Number(value) || 0;
};

const formatPrice = (val) => {
  const num = toNumberValue(val);
  return `৳${num.toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
};

const sectionConfigs = {
  orders: {
    title: 'Order Management',
    subtitle: 'Track customer orders, fulfillment status, and 10% platform commission.',
    dropdownLabel: 'All Status',
    dropdownOptions: ['Confirmed', 'Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'],
    columns: ['Invoice #', 'Buyer', 'Buyer Email', 'Gross Total', '10% Commission', 'Status', 'Actions'],
    pluralLabel: 'orders',
  },
  payments: {
    title: 'Payment & Commission Ledger',
    subtitle: 'Review recorded payment transactions and platform 10% commission fees.',
    dropdownLabel: 'All Status',
    dropdownOptions: ['Paid', 'Refunded', 'Cancelled', 'Failed', 'Pending', 'Unpaid'],
    columns: ['Payment #', 'Invoice #', 'Buyer Name', 'Gross Sale', '10% Commission', 'Status', 'Actions'],
    pluralLabel: 'payments',
  },
};

export default function AdminOrderPaymentView({
  theme = 'dark',
  section = 'orders',
  items = [],
  loading = false,
  t = (key) => key,
  onUpdateItem = null,
  onRefresh = null,
}) {
  const config = sectionConfigs[section] || sectionConfigs.orders;
  const isLight = theme === 'light';

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDropdownFilter, setSelectedDropdownFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [viewItem, setViewItem] = useState(null);
  const [statusUpdateVal, setStatusUpdateVal] = useState('');
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusUpdateMsg, setStatusUpdateMsg] = useState('');

  const itemsPerPage = 10;

  const handleOpenViewItem = (item) => {
    setViewItem(item);
    const initialSt = Array.isArray(item) ? item[6] : (item.status || 'Pending');
    setStatusUpdateVal(initialSt);
    setCancelReasonInput('');
    setStatusUpdateMsg('');
  };

  const handleAdminStatusUpdate = async () => {
    if (!viewItem || !statusUpdateVal) return;
    const orderId = String(Array.isArray(viewItem) ? viewItem[0] : (viewItem._id || viewItem.id || ''));
    if (!orderId) return;

    setStatusUpdating(true);
    setStatusUpdateMsg('');
    try {
      const res = await request(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusUpdateVal,
          reason: cancelReasonInput || 'Order status updated by Administrator',
        }),
      });
      const payload = await res.json();
      if (res.ok && payload.success) {
        setStatusUpdateMsg(`Status updated to ${statusUpdateVal}`);
        const isCOD = String(viewItem.payment_method || '').toLowerCase().includes('cash');
        let newPaySt = viewItem.payment_status;
        if (statusUpdateVal === 'Cancelled') {
          newPaySt = isCOD ? 'Cancelled' : (payload.refundResult?.success ? 'Refunded' : (viewItem.payment_status || 'Cancelled'));
        } else if (statusUpdateVal === 'Delivered' && isCOD) {
          newPaySt = 'Paid';
        }

        const updated = {
          ...(Array.isArray(viewItem) ? {} : viewItem),
          _id: orderId,
          status: statusUpdateVal,
          order_status_id: { title: statusUpdateVal },
          payment_status: newPaySt,
        };
        setViewItem((prev) => (Array.isArray(prev) ? prev : { ...prev, ...updated }));
        if (onUpdateItem) onUpdateItem(updated);
        if (onRefresh) onRefresh();
      } else {
        setStatusUpdateMsg(payload.message || 'Failed to update status');
      }
    } catch (err) {
      console.error('Error updating order status:', err);
      setStatusUpdateMsg('Error updating status');
    } finally {
      setStatusUpdating(false);
    }
  };

  // Main filter pipeline
  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      // Normalizing row data (either array row format or item object)
      const isArrayRow = Array.isArray(item);
      const itemId = String(isArrayRow ? item[0] : (item._id || item.id || ''));
      const invoiceNo = String(isArrayRow ? item[1] || item[0] : (item.invoice_no || item.paymentNo || '')).toLowerCase();
      const buyerName = String(isArrayRow ? item[2] : (item.buyerName || '')).toLowerCase();
      const buyerEmail = String(isArrayRow ? item[3] : (item.buyerEmail || '')).toLowerCase();
      const statusVal = String(isArrayRow ? item[6] : (item.status || '')).toLowerCase();
      const query = searchQuery.trim().toLowerCase();

      // 1. Search match
      if (query && !itemId.toLowerCase().includes(query) && !invoiceNo.includes(query) && !buyerName.includes(query) && !buyerEmail.includes(query) && !statusVal.includes(query)) {
        return false;
      }

      // 2. Status Dropdown filter
      if (selectedDropdownFilter) {
        const filterStr = selectedDropdownFilter.toLowerCase();
        if (statusVal !== filterStr) {
          return false;
        }
      }

      return true;
    });

    return list.sort((a, b) => {
      const timeA = new Date(a.createdAt || a.created_at || a.payment_datetime || 0).getTime();
      const timeB = new Date(b.createdAt || b.created_at || b.payment_datetime || 0).getTime();
      if (timeB !== timeA) return timeB - timeA;
      const idA = String(a._id || a.id || '');
      const idB = String(b._id || b.id || '');
      return idB.localeCompare(idA);
    });
  }, [items, searchQuery, selectedDropdownFilter]);

  // Pagination logic
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));
  const currentPageSafe = Math.min(currentPage, totalPages);
  const startIndex = (currentPageSafe - 1) * itemsPerPage;
  const paginatedItems = filteredItems.slice(startIndex, startIndex + itemsPerPage);

  const renderStatusBadge = (statusStr) => {
    const st = String(statusStr || 'Pending');
    const lower = st.toLowerCase();

    if (['delivered', 'completed', 'paid', 'confirmed'].includes(lower)) {
      return (
        <span className="aop-dot-indicator aop-dot-active" style={{ marginRight: '6px' }} />
      );
    }
    if (['shipped', 'processing'].includes(lower)) {
      return (
        <span className="aop-dot-indicator aop-dot-active" style={{ background: '#3b82f6', boxShadow: '0 0 6px rgba(59, 130, 246, 0.5)', marginRight: '6px' }} />
      );
    }
    return (
      <span className="aop-dot-indicator aop-dot-inactive" style={{ marginRight: '6px' }} />
    );
  };

  return (
    <div className="aop-container">
      {/* Header */}
      <div className="aop-header">
        <div className="aop-header-title">
          <h1>{t(config.title) || config.title}</h1>
          <p>{t(config.subtitle) || config.subtitle}</p>
        </div>
      </div>

      {/* Control Row: Search Field & Status Dropdown in One Row */}
      <div className="aop-control-row">
        <div className="aop-search-controls">
          <div className="aop-search-wrap">
            <span className="aop-search-icon" aria-hidden="true">⌕</span>
            <input
              type="text"
              className="aop-search-input"
              placeholder={`Search ${config.pluralLabel}...`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="aop-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          <select
            className="aop-select-dropdown"
            value={selectedDropdownFilter}
            onChange={(e) => {
              setSelectedDropdownFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="">{t(config.dropdownLabel) || config.dropdownLabel}</option>
            {config.dropdownOptions.map((opt) => (
              <option key={opt} value={opt}>
                {t(opt) || opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="aop-table-card">
        <div className="aop-table-responsive">
          <table className="aop-table">
            <thead>
              <tr>
                {config.columns.map((col) => (
                  <th key={col} style={col === 'Actions' ? { textAlign: 'right' } : {}}>
                    {t(col) || col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={config.columns.length} className="aop-empty-state">
                    Loading {config.pluralLabel}...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={config.columns.length} className="aop-empty-state">
                    No {config.pluralLabel} found matching your filters.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const isArrayRow = Array.isArray(item);
                  const idVal = isArrayRow ? item[0] : (item._id || item.id);
                  const col1 = isArrayRow ? item[1] : (section === 'payments' ? item.paymentNo : item.invoice_no);
                  const col2 = isArrayRow ? item[2] : (section === 'payments' ? item.invoice_no : item.buyerName);
                  const col3 = isArrayRow ? item[3] : (section === 'payments' ? item.buyerName : item.buyerEmail);
                  const col4 = isArrayRow ? item[4] : formatPrice(item.grossAmount || item.total);
                  const col5 = isArrayRow ? item[5] : formatPrice(item.commissionAmount || item.commission);
                  const statusVal = isArrayRow ? item[6] : (item.status || 'Pending');

                  return (
                    <tr key={idVal || `${col1}-${col2}`}>
                      {/* Invoice # or Payment # */}
                      <td style={{ fontWeight: 600, color: isLight ? '#0b0e17' : '#ffffff' }}>
                        {col1}
                      </td>

                      {/* Buyer Name or Invoice # */}
                      <td>{col2}</td>

                      {/* Buyer Email or Buyer Name */}
                      <td style={{ color: isLight ? '#2b261f' : '#cbd5e1' }}>{col3}</td>

                      {/* Gross Total / Sale */}
                      <td>
                        <span className="aop-price-val">{col4}</span>
                      </td>

                      {/* 10% Commission */}
                      <td>
                        <span className="aop-commission-val">{col5}</span>
                      </td>

                      {/* Status */}
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', fontWeight: 600, fontSize: '13px' }}>
                          {renderStatusBadge(statusVal)}
                          {statusVal}
                        </span>
                      </td>

                      {/* Actions Column: Small View (eye) Icon Button */}
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="aop-action-btn"
                            title="View Details"
                            onClick={() => handleOpenViewItem(item)}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer & Bottom-Right Pagination */}
        <div className="aop-pagination-bar">
          <div className="aop-showing-text">
            {filteredItems.length > 0 ? (
              `Showing ${startIndex + 1} to ${Math.min(startIndex + itemsPerPage, filteredItems.length)} of ${filteredItems.length} ${config.pluralLabel}`
            ) : (
              `Showing 0 to 0 of 0 ${config.pluralLabel}`
            )}
          </div>

          <div className="aop-pagination-controls">
            <button
              type="button"
              className="aop-page-btn"
              disabled={currentPageSafe <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
              <button
                key={pg}
                type="button"
                className={`aop-page-btn ${pg === currentPageSafe ? 'active' : ''}`}
                onClick={() => setCurrentPage(pg)}
              >
                {pg}
              </button>
            ))}

            <button
              type="button"
              className="aop-page-btn"
              disabled={currentPageSafe >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* View Details Modal */}
      {viewItem && (
        <div className="aop-modal-backdrop" onClick={() => setViewItem(null)}>
          <div className="aop-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="aop-modal-header">
              <h2>{section === 'orders' ? 'Order Specifications' : 'Payment Ledger Details'}</h2>
              <button
                type="button"
                className="aop-modal-close"
                onClick={() => setViewItem(null)}
              >
                ×
              </button>
            </div>
            <div className="aop-modal-body">
              {(() => {
                const isArr = Array.isArray(viewItem);
                const inv = isArr ? viewItem[1] : (viewItem.invoice_no || viewItem.paymentNo || 'N/A');
                const buyerN = isArr ? viewItem[2] : (viewItem.buyerName || 'Customer');
                const buyerE = isArr ? viewItem[3] : (viewItem.buyerEmail || 'N/A');
                const gross = isArr ? viewItem[4] : formatPrice(viewItem.grossAmount || viewItem.total);
                const comm = isArr ? viewItem[5] : formatPrice(viewItem.commissionAmount || viewItem.commission);
                const st = isArr ? viewItem[6] : (viewItem.status || 'Pending');

                return (
                  <>
                    <div className="aop-modal-hero">
                      <div className="aop-modal-hero-title">
                        <h3>{inv}</h3>
                        <p>{section === 'orders' ? 'Customer Marketplace Order' : 'Recorded Payment Transaction'}</p>
                      </div>
                      <div className="aop-modal-hero-amount">
                        <strong>{gross}</strong>
                        <small>10% Comm: {comm}</small>
                      </div>
                    </div>

                    <div className="aop-modal-grid">
                      <div className="aop-modal-field">
                        <small>Buyer Name</small>
                        <strong>{buyerN}</strong>
                      </div>
                      <div className="aop-modal-field">
                        <small>Buyer Email</small>
                        <strong>{buyerE}</strong>
                      </div>
                      <div className="aop-modal-field">
                        <small>{section === 'orders' ? 'Fulfillment Status' : 'Payment Status'}</small>
                        <strong style={{ color: '#d8a52d' }}>{st}</strong>
                      </div>
                      {section === 'orders' && viewItem.payment_status && (
                        <div className="aop-modal-field">
                          <small>Payment Status</small>
                          <strong style={{ color: viewItem.payment_status === 'Paid' ? '#10b981' : '#f59e0b' }}>
                            {viewItem.payment_status}
                          </strong>
                        </div>
                      )}
                      <div className="aop-modal-field">
                        <small>Platform 10% Commission</small>
                        <strong style={{ color: '#d8a52d' }}>{comm}</strong>
                      </div>
                      {viewItem.sellerName && (
                        <div className="aop-modal-field">
                          <small>Seller</small>
                          <strong>{viewItem.sellerName}</strong>
                        </div>
                      )}
                      {viewItem.shippingCost !== undefined && (
                        <div className="aop-modal-field">
                          <small>Seller Shipping Charge</small>
                          <strong>{formatPrice(viewItem.shippingCost)}</strong>
                        </div>
                      )}
                      {viewItem.sellerPayout !== undefined && (
                        <div className="aop-modal-field">
                          <small>Seller Net Payout</small>
                          <strong style={{ color: '#10b981' }}>{formatPrice(viewItem.sellerPayout)}</strong>
                        </div>
                      )}
                      {viewItem.payment_method && (
                        <div className="aop-modal-field">
                          <small>Payment Method</small>
                          <strong>{viewItem.payment_method}</strong>
                        </div>
                      )}
                      {viewItem.createdAt && (
                        <div className="aop-modal-field">
                          <small>Transaction Date</small>
                          <strong>{new Date(viewItem.createdAt).toLocaleString()}</strong>
                        </div>
                      )}
                    </div>

                    {/* Admin Status Update Controls */}
                    {section === 'orders' && (
                      <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.06)' }}>
                        <h4 style={{ color: '#f8fafc', margin: '0 0 12px 0', fontSize: '13.5px', fontWeight: 600 }}>Update Fulfillment Status</h4>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <select
                            className="aop-select-dropdown"
                            value={statusUpdateVal || st}
                            onChange={(e) => setStatusUpdateVal(e.target.value)}
                            disabled={statusUpdating}
                            style={{ minWidth: '150px' }}
                          >
                            {['Confirmed', 'Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                          {statusUpdateVal === 'Cancelled' && (
                            <input
                              type="text"
                              className="aop-search-input"
                              style={{ maxWidth: '240px' }}
                              placeholder="Cancellation reason..."
                              value={cancelReasonInput}
                              onChange={(e) => setCancelReasonInput(e.target.value)}
                              disabled={statusUpdating}
                            />
                          )}
                          <button
                            type="button"
                            className="aop-page-btn active"
                            style={{ padding: '8px 16px', height: '38px', fontWeight: 600, cursor: 'pointer' }}
                            disabled={statusUpdating || (statusUpdateVal ? statusUpdateVal === st : true)}
                            onClick={handleAdminStatusUpdate}
                          >
                            {statusUpdating ? 'Updating...' : 'Update Status'}
                          </button>
                          {statusUpdateMsg && (
                            <span style={{ fontSize: '13px', color: statusUpdateMsg.includes('Failed') || statusUpdateMsg.includes('Error') ? '#ef4444' : '#10b981' }}>
                              {statusUpdateMsg}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Items Table */}
                    {section === 'orders' && viewItem.items && viewItem.items.length > 0 && (
                      <div style={{ marginTop: '24px' }}>
                        <h4 style={{ color: '#f8fafc', marginBottom: '12px' }}>Ordered Items</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          {viewItem.items.map((item, idx) => {
                            const prod = typeof item.product_id === 'object' && item.product_id !== null ? item.product_id : {};
                            const imgUrl = prod.cover_image ? getAssetUrl(prod.cover_image) : 'https://placehold.co/100?text=No+Image';
                            const title = prod.title || 'Product Item';
                            const price = formatPrice(item.price);
                            return (
                              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '16px', background: 'rgba(255,255,255,0.03)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                                <img src={imgUrl} alt={title} style={{ width: '48px', height: '48px', objectFit: 'cover', borderRadius: '6px' }} onError={(e) => { e.currentTarget.src = 'https://placehold.co/100?text=No+Image'; }} />
                                <div className="aop-oi-info" style={{ flex: 1 }}>
                                  <strong>{title}</strong>
                                </div>
                                <div style={{ fontWeight: 600, color: '#f8fafc' }}>
                                  {price}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
