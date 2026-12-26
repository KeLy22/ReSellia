import React, { useState } from 'react';
import { getAssetUrl } from '../api/client';
import './AdminCatalogManagement.css'; // Reuse table and panel styles

export default function AdminCatalogRequestsView({ theme = 'dark', requests = [], onApprove, onReject, loading }) {
  const [processingId, setProcessingId] = useState(null);
  const isLight = theme === 'light';

  const containerColor = isLight ? '#2b261f' : '#fff';
  const subtextColor = isLight ? '#64594d' : '#a0a0b0';
  const tableCardBg = isLight ? '#ffffff' : '#0d0d12';
  const tableBorderColor = isLight ? '#ded6ca' : '#1c1c24';
  const tableHeaderBg = isLight ? '#fbf9f5' : '#050508';
  const rowBorderColor = isLight ? '#f1ebd8' : '#16161c';
  const textPrimaryColor = isLight ? '#2b261f' : '#ffffff';
  const rowHoverBg = isLight ? '#fcfbf8' : '#13131a';
  const suggestColor = isLight ? '#2b261f' : '#fff';
  const suggestCompletedColor = isLight ? '#8a94a6' : '#a0a0b0';

  const groupedRequests = React.useMemo(() => {
    const groups = {};
    requests.forEach((req) => {
      const groupKey = `${req.seller_id?.email || 'unknown'}-${req.product_data?.title || 'untitled'}`;
      if (!groups[groupKey]) {
        groups[groupKey] = {
          id: req._id,
          sellerName: req.seller_id?.name || 'Unknown Seller',
          sellerEmail: req.seller_id?.email || '',
          productTitle: req.product_data?.title || 'Untitled Product',
          productPrice: req.product_data?.price || '0',
          coverImage: req.cover_image,
          status: req.status,
          items: [],
        };
      }
      groups[groupKey].items.push(req);
      
      // If any request in the group is still Pending, show the group as Pending
      if (req.status === 'Pending') {
        groups[groupKey].status = 'Pending';
      }
    });
    return Object.values(groups);
  }, [requests]);

  const handleGroupAction = async (items, actionFn) => {
    const firstPending = items.find(i => i.status === 'Pending');
    if (!firstPending) return;
    setProcessingId(firstPending._id);
    try {
      // Run approvals/rejections sequentially to prevent DB race conditions
      for (const item of items) {
        if (item.status === 'Pending') {
          await actionFn(item._id);
        }
      }
    } catch (err) {
      alert(err.message || 'Action failed');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="sd-catalog-management" style={{ padding: '20px', color: containerColor }}>
      <div className="sd-section-header">
        <h2 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '8px', color: '#f5a623' }}>Catalog Requests</h2>
        <p style={{ color: subtextColor, marginBottom: '20px' }}>Review and approve custom brands, types, categories, subcategories, variants, or options requested by sellers.</p>
      </div>

      {loading ? (
        <div style={{ padding: '40px', textAlign: 'center', color: subtextColor }}>Loading requests...</div>
      ) : groupedRequests.length === 0 ? (
        <div style={{ padding: '60px', textAlign: 'center', background: tableCardBg, borderRadius: '8px', border: `1px solid ${tableBorderColor}`, color: subtextColor }}>
          <h3>No Pending Requests</h3>
          <p>Sellers haven't requested any custom catalog attributes recently.</p>
        </div>
      ) : (
        <div className="sd-catalog-table-wrap" style={{ overflowX: 'auto', background: tableCardBg, borderRadius: '8px', border: `1px solid ${tableBorderColor}` }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: tableHeaderBg, borderBottom: `1px solid ${tableBorderColor}`, color: '#f5a623' }}>
                <th style={{ padding: '15px' }}>Seller</th>
                <th style={{ padding: '15px' }}>Requested Items</th>
                <th style={{ padding: '15px' }}>Suggested Values</th>
                <th style={{ padding: '15px' }}>Product Preview</th>
                <th style={{ padding: '15px' }}>Status</th>
                <th style={{ padding: '15px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {groupedRequests.map((group) => (
                <tr key={group.id} style={{ borderBottom: `1px solid ${rowBorderColor}`, transition: 'background 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.background = rowHoverBg} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                  <td style={{ padding: '15px' }}>
                    <strong style={{ color: textPrimaryColor }}>{group.sellerName}</strong>
                    <div style={{ fontSize: '12px', color: subtextColor }}>{group.sellerEmail}</div>
                  </td>
                  <td style={{ padding: '15px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                      {group.items.map((item, idx) => (
                        <span key={idx} style={{ background: '#3b2f1d', color: '#f5a623', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase', fontSize: '10px', fontWeight: 'bold' }}>
                          {item.request_type}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ padding: '15px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {group.items.map((item, idx) => (
                        <span key={idx} style={{ fontWeight: 'bold', fontSize: '14px', color: item.status === 'Pending' ? suggestColor : suggestCompletedColor }}>
                          {item.requested_value} {item.status !== 'Pending' && <small style={{ color: '#28a745' }}>✓</small>}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ padding: '15px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {group.coverImage && (
                        <img 
                          src={getAssetUrl(group.coverImage)} 
                          alt="Product cover" 
                          style={{ width: '40px', height: '40px', borderRadius: '4px', objectFit: 'cover' }}
                        />
                      )}
                      <div>
                        <strong style={{ color: textPrimaryColor }}>{group.productTitle}</strong>
                        <div style={{ color: subtextColor, fontSize: '12px' }}>Price: ৳{group.productPrice}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '15px' }}>
                    <span style={{ 
                      color: group.status === 'Pending' ? '#ffc107' : group.status === 'Approved' ? '#28a745' : '#dc3545',
                      fontWeight: 'bold'
                    }}>
                      {group.status}
                    </span>
                  </td>
                  <td style={{ padding: '15px', textAlign: 'right' }}>
                    {group.status === 'Pending' ? (
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                        <button
                          disabled={processingId !== null}
                          style={{ background: '#28a745', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
                          onClick={() => handleGroupAction(group.items, onApprove)}
                        >
                          {processingId && group.items.some(i => i._id === processingId) ? 'Approving...' : 'Approve All'}
                        </button>
                        <button
                          disabled={processingId !== null}
                          style={{ background: '#dc3545', color: '#fff', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
                          onClick={() => handleGroupAction(group.items, onReject)}
                        >
                          Reject All
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: subtextColor }}>Resolved</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
