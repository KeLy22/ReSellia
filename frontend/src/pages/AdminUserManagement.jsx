import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { getAssetUrl, request } from '../api/client';
import './AdminUserManagement.css';

// Normalize any user format (raw Mongoose document or transformed table array)
const normalizeUser = (item) => {
  if (!item) return null;

  // Handle array row format: [id, name, email, phone, provider, status]
  if (Array.isArray(item)) {
    const [id, name, email, phone, provider, status] = item;
    const userStatus = status || 'Active';
    return {
      _id: id || Math.random().toString(),
      name: name || 'Unnamed User',
      email: email || '',
      phone: phone || 'N/A',
      provider: provider ? (provider.charAt(0).toUpperCase() + provider.slice(1)) : 'Local',
      status: userStatus,
      is_active: userStatus === 'Active',
      is_verified: true,
      createdAt: new Date().toISOString(),
      raw: item,
    };
  }

  // Handle standard object format
  const isVerified = Boolean(
    item.is_verified ||
    item.isVerified ||
    item.email_verified ||
    (item.provider && item.provider.toLowerCase() !== 'local')
  );

  const status = item.status
    ? item.status
    : item.is_blocked || item.blocked
      ? 'Blocked'
      : item.is_active
        ? 'Active'
        : 'Inactive';

  const totalReviews = Number(
    item.totalReviews !== undefined
      ? item.totalReviews
      : item.reviewsCount !== undefined
        ? item.reviewsCount
        : item.reviewCount || 0
  );

  const averageRating = totalReviews > 0
    ? Number(
      item.averageRating !== undefined
        ? item.averageRating
        : item.avgRating !== undefined
          ? item.avgRating
          : item.rating || 0
    )
    : 0;

  return {
    _id: item._id || item.id || Math.random().toString(),
    name: item.name || item.fullName || 'Unnamed User',
    email: item.email || '',
    phone: item.phone || 'N/A',
    provider: item.provider ? (item.provider.charAt(0).toUpperCase() + item.provider.slice(1)) : 'Local',
    status: status,
    is_active: status === 'Active',
    is_verified: isVerified,
    avatar: item.avatar || '',
    createdAt: item.createdAt || item.created_at || item.date_joined || new Date().toISOString(),
    averageRating,
    totalReviews,
    raw: item,
  };
};

const formatDate = (dateString) => {
  if (!dateString) return 'N/A';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return 'N/A';

  const day = d.getDate();
  const monthStr = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const hoursStr = hours.toString().padStart(2, '0');

  return (
    <div className="date-cell">
      <div className="date-main">{`${day} ${monthStr} ${year}`}</div>
      <div className="date-sub">{`${hoursStr}:${minutes} ${ampm}`}</div>
    </div>
  );
};

const formatReviewDate = (dateString) => {
  if (!dateString) return 'Recent';
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return 'Recent';
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function AdminUserManagement({
  type = 'sellers',
  items = [],
  loading = false,
  onDeleteUser,
  onUpdateUser,
  t = (key) => key,
}) {
  const isSeller = type === 'sellers';
  const title = isSeller ? 'Seller Management' : 'Buyer Management';
  const subtitle = isSeller
    ? 'Manage all registered sellers and their account status.'
    : 'Manage all buyers and their account status.';
  const placeholderSearch = isSeller ? 'Search sellers...' : 'Search buyers...';
  const itemTypeLabel = isSeller ? 'sellers' : 'buyers';

  // Normalize all incoming items into clean user objects
  const sourceItems = useMemo(() => {
    const rawList = Array.isArray(items) ? items : [];
    return rawList.map(normalizeUser).filter(Boolean);
  }, [items]);

  // States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('All Status');
  const [selectedProviderFilter, setSelectedProviderFilter] = useState(isSeller ? 'All Sellers' : 'All Providers');
  const [activePill, setActivePill] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [sellerReviewStatsMap, setSellerReviewStatsMap] = useState({});
  const [expandedSellerId, setExpandedSellerId] = useState(null);

  // Reset filters whenever type or isSeller changes
  React.useEffect(() => {
    setSearchQuery('');
    setSelectedStatusFilter('All Status');
    setSelectedProviderFilter(isSeller ? 'All Sellers' : 'All Providers');
    setActivePill('All');
    setCurrentPage(1);
    setExpandedSellerId(null);
  }, [type, isSeller]);

  // Modals
  const [viewUserModal, setViewUserModal] = useState(null);
  const [editUserModal, setEditUserModal] = useState(null);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState(null);
  const [isActionSaving, setIsActionSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Reset controls
  const handleReset = () => {
    setSearchQuery('');
    setSelectedStatusFilter('All Status');
    setSelectedProviderFilter(isSeller ? 'All Sellers' : 'All Providers');
    setActivePill('All');
    setCurrentPage(1);
  };

  // Compute status counts strictly from normalized real user data
  const counts = useMemo(() => {
    let all = sourceItems.length;
    let active = 0;
    let inactive = 0;
    let blocked = 0;

    sourceItems.forEach((u) => {
      const st = (u.status || 'inactive').toLowerCase();
      if (st === 'active') active++;
      else if (st === 'blocked') blocked++;
      else inactive++;
    });

    return { all, active, inactive, blocked };
  }, [sourceItems]);

  // Filtered rows based on real normalized data
  const filteredItems = useMemo(() => {
    const list = sourceItems.filter((user) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = (user.name || '').toLowerCase().includes(q);
        const emailMatch = (user.email || '').toLowerCase().includes(q);
        const phoneMatch = (user.phone || '').toLowerCase().includes(q);
        const providerMatch = (user.provider || '').toLowerCase().includes(q);
        if (!nameMatch && !emailMatch && !phoneMatch && !providerMatch) {
          return false;
        }
      }

      const userStatus = user.status || 'Inactive';

      // 2. Dropdown Status Filter
      if (selectedStatusFilter !== 'All Status') {
        if (userStatus.toLowerCase() !== selectedStatusFilter.toLowerCase()) {
          return false;
        }
      }

      // 3. Dropdown Provider Filter (for Buyers)
      if (!isSeller && selectedProviderFilter !== 'All Providers' && selectedProviderFilter !== 'All Sellers') {
        const prov = (user.provider || 'local').toLowerCase();
        if (prov !== selectedProviderFilter.toLowerCase()) {
          return false;
        }
      }

      // 4. Status Pill Filter
      if (activePill !== 'All') {
        if (userStatus.toLowerCase() !== activePill.toLowerCase()) {
          return false;
        }
      }

      return true;
    });

    if (isSeller) {
      return [...list].sort((a, b) => {
        const totalReviewsA = a.totalReviews !== undefined && a.totalReviews > 0
          ? a.totalReviews
          : (sellerReviewStatsMap[a._id]?.totalReviews || 0);

        const ratingA = totalReviewsA > 0
          ? (a.averageRating !== undefined && a.averageRating > 0
            ? Number(a.averageRating)
            : Number(sellerReviewStatsMap[a._id]?.averageRating || 0))
          : 0;

        const totalReviewsB = b.totalReviews !== undefined && b.totalReviews > 0
          ? b.totalReviews
          : (sellerReviewStatsMap[b._id]?.totalReviews || 0);

        const ratingB = totalReviewsB > 0
          ? (b.averageRating !== undefined && b.averageRating > 0
            ? Number(b.averageRating)
            : Number(sellerReviewStatsMap[b._id]?.averageRating || 0))
          : 0;

        if (ratingB !== ratingA) {
          return ratingB - ratingA;
        }

        return totalReviewsB - totalReviewsA;
      });
    }

    return list;
  }, [sourceItems, searchQuery, selectedStatusFilter, selectedProviderFilter, activePill, isSeller, sellerReviewStatsMap]);

  // Pagination calculations
  const totalItems = filteredItems.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
  const safeCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const currentItems = filteredItems.slice(startIndex, startIndex + itemsPerPage);
  const startRow = totalItems === 0 ? 0 : startIndex + 1;
  const endRow = Math.min(startIndex + itemsPerPage, totalItems);

  // Edit Submit Handler
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editUserModal) return;
    setIsActionSaving(true);
    setActionError('');

    try {
      const token = localStorage.getItem('resellia_token');
      const response = await request(`/api/auth/users/${editUserModal._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: editUserModal.name,
          phone: editUserModal.phone,
          status: editUserModal.status,
          is_verified: editUserModal.is_verified,
        })
      });

      if (response.ok) {
        const resData = await response.json();
        const updated = resData.data || editUserModal;

        if (resData.showConfirmation && resData.message) {
          setActionSuccess(resData.message);
          setTimeout(() => setActionSuccess(''), 5000);
        }

        if (onUpdateUser) onUpdateUser(updated);
        setEditUserModal(null);
      } else {
        if (onUpdateUser) onUpdateUser(editUserModal);
        setEditUserModal(null);
      }
    } catch (err) {
      if (onUpdateUser) onUpdateUser(editUserModal);
      setEditUserModal(null);
    } finally {
      setIsActionSaving(false);
    }
  };

  // Delete Handler
  const handleConfirmDelete = async () => {
    if (!deleteConfirmUser) return;
    setIsActionSaving(true);
    setActionError('');

    try {
      if (onDeleteUser) {
        await onDeleteUser(deleteConfirmUser._id);
      }
      setDeleteConfirmUser(null);
    } catch (err) {
      setActionError(err.message || 'Failed to delete user');
    } finally {
      setIsActionSaving(false);
    }
  };

  // Seller review statistics fallback map
  useEffect(() => {
    if (!isSeller) return;
    let isMounted = true;

    const fetchSellerReviewStats = async () => {
      try {
        const token = localStorage.getItem('resellia_token');
        const headers = token ? { Authorization: `Bearer ${token}` } : {};

        const [reviewsRes, productsRes] = await Promise.all([
          request('/api/admin/reviews', { headers }),
          request('/api/products/admin/all', { headers }),
        ]);

        if (reviewsRes.ok && productsRes.ok) {
          const revData = await reviewsRes.json();
          const prodData = await productsRes.json();
          const reviews = revData.data || revData || [];
          const products = prodData.data || prodData || [];

          const prodToSeller = {};
          products.forEach((p) => {
            const sId = p.user_id?._id || p.user_id || p.seller_id;
            if (p._id && sId) {
              prodToSeller[String(p._id)] = String(sId);
            }
          });

          const map = {};
          reviews.forEach((r) => {
            const pId = r.product_id?._id || r.product_id;
            const sellerId = prodToSeller[String(pId)] || r.sellerId || r.seller_id;
            if (sellerId) {
              const sKey = String(sellerId);
              if (!map[sKey]) map[sKey] = { sum: 0, count: 0, reviewsList: [] };
              map[sKey].sum += Number(r.rating || 5);
              map[sKey].count += 1;
              map[sKey].reviewsList.push(r);
            }
          });

          const resultMap = {};
          Object.keys(map).forEach((sKey) => {
            const count = map[sKey].count;
            const avg = count > 0 ? Number((map[sKey].sum / count).toFixed(1)) : 0;
            resultMap[sKey] = {
              totalReviews: count,
              averageRating: avg,
              reviewsList: map[sKey].reviewsList || [],
            };
          });

          if (isMounted) {
            setSellerReviewStatsMap(resultMap);
          }
        }
      } catch (err) {
        console.error('Error fetching seller review stats:', err);
      }
    };

    fetchSellerReviewStats();
    const refreshInterval = window.setInterval(fetchSellerReviewStats, 30000);
    return () => {
      isMounted = false;
      window.clearInterval(refreshInterval);
    };
  }, [isSeller]);

  // ─── Seller Warning System State ──────────────────────────────
  const [sellerWarnings, setSellerWarnings] = useState([]);
  const [warningsLoading, setWarningsLoading] = useState(false);
  const [warningsError, setWarningsError] = useState('');
  const [warningActionId, setWarningActionId] = useState(null); // seller ID being actioned
  const [warningActionMsg, setWarningActionMsg] = useState('');
  const [showWarningsPanel, setShowWarningsPanel] = useState(false);

  const fetchSellerWarnings = useCallback(async () => {
    setWarningsLoading(true);
    setWarningsError('');
    try {
      const res = await request('/api/admin/sellers/warnings');
      const data = await res.json();
      if (data.success) {
        setSellerWarnings(data.data || []);
      } else {
        setWarningsError(data.message || 'Failed to load seller warnings.');
      }
    } catch (err) {
      setWarningsError('Network error loading seller warnings.');
    } finally {
      setWarningsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSeller) return undefined;
    fetchSellerWarnings();
    const refreshInterval = window.setInterval(fetchSellerWarnings, 30000);
    return () => window.clearInterval(refreshInterval);
  }, [isSeller, fetchSellerWarnings]);

  const handleUnblockSeller = async (sellerId) => {
    setWarningActionId(sellerId);
    setWarningActionMsg('');
    try {
      const res = await request(`/api/admin/sellers/${sellerId}/unblock`, { method: 'PATCH' });
      const data = await res.json();
      setWarningActionMsg(data.message || (data.success ? 'Seller unblocked.' : 'Failed.'));
      if (data.success) fetchSellerWarnings();
    } catch (err) {
      setWarningActionMsg('Network error.');
    } finally {
      setWarningActionId(null);
    }
  };

  const handleResetWarnings = async (sellerId) => {
    setWarningActionId(sellerId);
    setWarningActionMsg('');
    try {
      const res = await request(`/api/admin/sellers/${sellerId}/reset-warnings`, { method: 'PATCH' });
      const data = await res.json();
      setWarningActionMsg(data.message || (data.success ? 'Warnings reset.' : 'Failed.'));
      if (data.success) fetchSellerWarnings();
    } catch (err) {
      setWarningActionMsg('Network error.');
    } finally {
      setWarningActionId(null);
    }
  };

  const handleBlockSeller = async (sellerId) => {
    setWarningActionId(sellerId);
    setWarningActionMsg('');
    try {
      const res = await request(`/api/admin/sellers/${sellerId}/block`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Blocked by Admin' }),
      });
      const data = await res.json();
      setWarningActionMsg(data.message || (data.success ? 'Seller blocked.' : 'Failed.'));
      if (data.success) fetchSellerWarnings();
    } catch (err) {
      setWarningActionMsg('Network error.');
    } finally {
      setWarningActionId(null);
    }
  };

  return (
    <div className="user-mgmt-card">
      {/* Header Section */}
      <div className="user-mgmt-header">
        <div>
          <h2 className="user-mgmt-title">{t(title) || title}</h2>
          <p className="user-mgmt-subtitle">{t(subtitle) || subtitle}</p>
        </div>
      </div>

      {actionSuccess && (
        <div className="user-action-success-banner">
          {actionSuccess}
        </div>
      )}

      {/* Control & Filter Toolbar */}
      <div className="user-mgmt-toolbar">
        <div className="toolbar-left">
          {/* Search Bar */}
          <div className="user-search-input-wrap">
            <span className="search-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
            </span>
            <input
              type="text"
              className="user-search-input"
              placeholder={t(placeholderSearch) || placeholderSearch}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="user-search-clear-btn"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          {/* Status Dropdown */}
          <div className="user-filter-select-wrap">
            <select
              className="user-filter-select"
              value={selectedStatusFilter}
              onChange={(e) => {
                setSelectedStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="All Status">{t('All Status') || 'All Status'}</option>
              <option value="Blocked">{t('Blocked') || 'Blocked'}</option>
            </select>
          </div>

          {/* Provider / Seller Filter Dropdown */}
          <div className="user-filter-select-wrap">
            <select
              className="user-filter-select"
              value={selectedProviderFilter}
              onChange={(e) => {
                setSelectedProviderFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              {isSeller ? (
                <>
                  <option value="All Sellers">{t('All Sellers') || 'All Sellers'}</option>
                </>
              ) : (
                <>
                  <option value="All Providers">{t('All Providers') || 'All Providers'}</option>
                  <option value="Local">{t('Local') || 'Local'}</option>
                  <option value="Google">{t('Google') || 'Google'}</option>
                  <option value="Facebook">{t('Facebook') || 'Facebook'}</option>
                </>
              )}
            </select>
          </div>

          {/* Reset Button */}
          <button
            type="button"
            className="user-reset-btn"
            onClick={handleReset}
          >
            {t('Reset') || 'Reset'}
          </button>
        </div>


      </div>

      {/* Table Section */}
      <div className="user-table-wrap">
        {loading ? (
          <div className="user-table-state">{t('loadingData') || 'Loading...'}</div>
        ) : filteredItems.length === 0 ? (
          <div className="user-table-state">
            {isSeller
              ? (t('No registered sellers found.') || 'No registered sellers found.')
              : (t('No registered buyers found.') || 'No registered buyers found.')}
          </div>
        ) : (
          <table className="user-table">
            <thead>
              <tr>
                <th>{isSeller ? (t('Seller Name') || 'Seller Name') : (t('Buyer Name') || 'Buyer Name')}</th>
                <th>{t('Email') || 'Email'}</th>
                <th>{t('Phone') || 'Phone'}</th>
                {!isSeller && <th>{t('Provider') || 'Provider'}</th>}
                {isSeller && <th>{t('Average Rating') || 'Average Rating'}</th>}
                {isSeller && <th>{t('Total Reviews') || 'Total Reviews'}</th>}
                <th>{t('Status') || 'Status'}</th>
                <th>{t('Joined At') || 'Joined At'}</th>
                <th className="th-actions">{t('Actions') || 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {currentItems.map((user) => {
                const isVerified = user.is_verified;
                const userStatus = user.status;
                const providerName = user.provider || 'Local';

                const totalReviews = user.totalReviews !== undefined && user.totalReviews > 0
                  ? user.totalReviews
                  : (sellerReviewStatsMap[user._id]?.totalReviews || 0);

                const averageRating = totalReviews > 0
                  ? (user.averageRating !== undefined && user.averageRating > 0
                    ? user.averageRating
                    : (sellerReviewStatsMap[user._id]?.averageRating || 0))
                  : 0;

                const isExpanded = expandedSellerId === user._id;
                const sellerReviews = sellerReviewStatsMap[user._id]?.reviewsList || user.reviewsList || user.reviews || [];

                return (
                  <React.Fragment key={user._id || user.email}>
                    <tr
                      className={`user-table-row ${isSeller ? 'user-table-row--seller' : ''} ${isSeller && isExpanded ? 'user-table-row--expanded' : ''}`}
                      onClick={() => {
                        if (isSeller) {
                          setExpandedSellerId((prev) => (prev === user._id ? null : user._id));
                        }
                      }}
                      style={{ cursor: isSeller ? 'pointer' : 'default' }}
                    >
                      {/* Name column */}
                      <td>
                        <div className="user-profile-cell">
                          {user.avatar ? (
                            <img
                              src={user.avatar.startsWith('http') ? user.avatar : getAssetUrl(user.avatar)}
                              alt={user.name}
                              className="user-avatar-img"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                if (e.currentTarget.nextSibling) {
                                  e.currentTarget.nextSibling.style.display = 'flex';
                                }
                              }}
                            />
                          ) : null}
                          <div
                            className="user-avatar-fallback"
                            style={{ display: user.avatar ? 'none' : 'flex' }}
                          >
                            {(user.name || 'U').charAt(0).toUpperCase()}
                          </div>
                          <span className="user-name-text">{user.name || 'Unnamed User'}</span>
                        </div>
                      </td>

                      {/* Email column */}
                      <td>
                        <div className="user-email-cell">
                          <div className="user-email-row">
                            <span className="user-email-text">{user.email}</span>
                            <span
                              className={`email-badge-icon ${isVerified ? 'email-badge-icon--confirmed' : 'email-badge-icon--unconfirmed'}`}
                              title={isVerified ? 'Email confirmed' : 'Email unconfirmed'}
                            >
                              {isVerified ? (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              ) : (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <circle cx="12" cy="12" r="10" />
                                  <line x1="12" y1="8" x2="12" />
                                  <line x1="12" y1="16" x2="12.01" y2="16" />
                                </svg>
                              )}
                            </span>
                          </div>
                          <div className={`user-email-status ${isVerified ? 'status--verified' : 'status--unverified'}`}>
                            {isVerified ? (
                              <>
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                <span>{t('Email confirmed') || 'Email confirmed'}</span>
                              </>
                            ) : (
                              <>
                                <span className="unconfirmed-alert-icon">⚠️</span>
                                <span>{t('Email unconfirmed') || 'Email unconfirmed'}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Phone column */}
                      <td className="cell-phone">{user.phone || 'N/A'}</td>

                      {/* Provider column (for Buyers) */}
                      {!isSeller && (
                        <td className="cell-provider">{providerName}</td>
                      )}

                      {/* Average Rating column (for Sellers) */}
                      {isSeller && (
                        <td>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                            <span style={{ color: averageRating > 0 ? '#f59e0b' : '#9ca3af', fontSize: '14px' }}>★</span>
                            <span>{totalReviews > 0 ? averageRating.toFixed(1) : '0.0'}</span>
                          </div>
                        </td>
                      )}

                      {/* Total Reviews column (for Sellers) */}
                      {isSeller && (
                        <td>
                          <span style={{ fontWeight: 500 }}>{totalReviews}</span>
                        </td>
                      )}

                      {/* Status column */}
                      <td>
                        <span className={`status-badge-pill status-badge-pill--${userStatus.toLowerCase()}`}>
                          {userStatus}
                        </span>
                      </td>

                      {/* Joined At column */}
                      <td>{formatDate(user.createdAt)}</td>

                      {/* Actions column */}
                      <td>
                        <div className="user-actions-group">
                          <button
                            type="button"
                            className="user-action-btn user-action-btn--view"
                            title="View user details"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewUserModal(user);
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="user-action-btn user-action-btn--edit"
                            title="Edit user status"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditUserModal({ ...user, status: userStatus, is_verified: isVerified });
                            }}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            className="user-action-btn user-action-btn--delete"
                            title="Delete user"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirmUser(user);
                            }}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              <line x1="10" y1="11" x2="10" y2="17" />
                              <line x1="14" y1="11" x2="14" y2="17" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Seller Ratings & Reviews Row */}
                    {isSeller && isExpanded && (
                      <tr className="seller-reviews-expand-row">
                        <td colSpan={8} style={{ padding: 0 }}>
                          <div className="seller-reviews-panel">
                            <div className="seller-reviews-panel-header">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ color: '#d4af37', fontSize: '15px' }}>★</span>
                                <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#ffffff' }}>
                                  Ratings & Reviews for {user.name}
                                </h4>
                                <span className="reviews-count-badge">
                                  {sellerReviews.length} {sellerReviews.length === 1 ? 'review' : 'reviews'}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="panel-close-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedSellerId(null);
                                }}
                              >
                                ✕
                              </button>
                            </div>

                            {sellerReviews.length === 0 ? (
                              <div className="seller-reviews-empty">
                                <span className="empty-icon">💬</span>
                                <p>No ratings or reviews yet.</p>
                              </div>
                            ) : (
                              <div className="seller-reviews-list">
                                {sellerReviews.map((rev, idx) => {
                                  const bName = rev.buyerName || rev.user_id?.name || rev.userName || 'Customer';
                                  const rRating = Number(rev.rating !== undefined && rev.rating !== null ? rev.rating : (rev.subRatings?.seller || 5));
                                  const rComment = (rev.comment !== undefined && rev.comment !== null && String(rev.comment).trim() !== '')
                                    ? rev.comment
                                    : (rev.text && String(rev.text).trim() !== '' ? rev.text : null);
                                  const rDate = rev.createdAt || rev.created_at || rev.date;
                                  const pTitle = rev.productTitle || rev.product_id?.title || '';
                                  const sub = rev.subRatings;

                                  return (
                                    <div key={rev._id || idx} className="seller-review-card">
                                      <div className="review-card-top">
                                        <div className="review-buyer-info">
                                          <div className="buyer-avatar-small">
                                            {(bName || 'C').charAt(0).toUpperCase()}
                                          </div>
                                          <div>
                                            <div className="buyer-name">{bName}</div>
                                            {pTitle && <div className="review-product-name">Product: {pTitle}</div>}
                                          </div>
                                        </div>
                                         {rDate && <div className="review-date-text">{formatReviewDate(rDate)}</div>}
                                       </div>

                                       {/* 1. Overall Rating (Upper / Above Catalog Ratings) */}
                                       <div className="review-overall-rating-row" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', marginBottom: '8px' }}>
                                         <span style={{ fontSize: '12px', fontWeight: 600, color: '#e2e4f0' }}>Overall Rating:</span>
                                         <div className="stars-row" style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                           {Array.from({ length: 5 }, (_, i) => (
                                             <span
                                               key={i}
                                               style={{
                                                 color: i < Math.round(rRating) ? '#f59e0b' : '#374151',
                                                 fontSize: '14px',
                                               }}
                                             >
                                               ★
                                             </span>
                                           ))}
                                         </div>
                                         <span className="rating-number" style={{ fontSize: '13px', fontWeight: 700, color: '#f59e0b' }}>
                                           {rRating.toFixed(1)} / 5
                                         </span>
                                       </div>
                                      {/* Real Sub-Ratings Breakdown from database if available */}
                                      {sub && (sub.quality || sub.value || sub.shipping || sub.seller) ? (
                                         <div className="review-subratings-row" style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', fontSize: '11.5px', color: '#9ca3af', flexWrap: 'wrap', background: 'rgba(255, 255, 255, 0.03)', padding: '6px 10px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.06)' }}>
                                           <span style={{ fontWeight: 600, color: '#8b90a7', marginRight: '2px' }}>Catalog Ratings:</span>
                                          {sub.quality ? <span>Quality: <strong style={{ color: '#d4af37' }}>{sub.quality}★</strong></span> : null}
                                          {sub.value ? <span>Value: <strong style={{ color: '#d4af37' }}>{sub.value}★</strong></span> : null}
                                          {sub.shipping ? <span>Shipping: <strong style={{ color: '#d4af37' }}>{sub.shipping}★</strong></span> : null}
                                          {sub.seller ? <span>Seller: <strong style={{ color: '#d4af37' }}>{sub.seller}★</strong></span> : null}
                                        </div>
                                      ) : null}

                                      {rComment ? (
                                        <div className="review-comment-body">
                                          "{rComment}"
                                        </div>
                                      ) : (
                                        <div className="review-comment-body" style={{ fontStyle: 'italic', opacity: 0.65, fontSize: '12px' }}>
                                          No written review comment provided.
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer & Pagination */}
      <div className="user-mgmt-footer">
        <div className="user-footer-count">
          Showing {startRow} to {endRow} of {counts.all} {itemTypeLabel}
        </div>

        <div className="user-pagination">
          <button
            type="button"
            className="pag-btn pag-btn--nav"
            disabled={safeCurrentPage <= 1}
            onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
          >
            ‹
          </button>
          {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pg) => (
            <button
              key={pg}
              type="button"
              className={`pag-btn ${pg === safeCurrentPage ? 'pag-btn--active' : ''}`}
              onClick={() => setCurrentPage(pg)}
            >
              {pg}
            </button>
          ))}
          <button
            type="button"
            className="pag-btn pag-btn--nav"
            disabled={safeCurrentPage >= totalPages}
            onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
          >
            ›
          </button>
        </div>
      </div>

      {/* View User Modal */}
      {viewUserModal && (
        <div className="user-modal-overlay" onClick={() => setViewUserModal(null)}>
          <div className="user-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="user-modal-header">
              <h3>{isSeller ? 'Seller Profile' : 'Buyer Profile'}</h3>
              <button type="button" className="user-modal-close" onClick={() => setViewUserModal(null)}>×</button>
            </div>
            <div className="user-modal-body">
              <div className="user-modal-profile">
                {viewUserModal.avatar ? (
                  <img src={viewUserModal.avatar.startsWith('http') ? viewUserModal.avatar : getAssetUrl(viewUserModal.avatar)} alt="" className="modal-avatar" />
                ) : (
                  <div className="modal-avatar-fallback">{(viewUserModal.name || 'U').charAt(0)}</div>
                )}
                <div>
                  <h4 className="modal-name">{viewUserModal.name}</h4>
                  <p className="modal-email">{viewUserModal.email}</p>
                </div>
              </div>
              <div className="user-modal-grid">
                <div><span>Phone:</span><strong>{viewUserModal.phone || 'N/A'}</strong></div>
                <div><span>Status:</span><strong>{viewUserModal.status}</strong></div>
                {!isSeller && <div><span>Provider:</span><strong>{viewUserModal.provider || 'Local'}</strong></div>}
                {isSeller && (
                  <div>
                    <span>Average Rating:</span>
                    <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ color: ((viewUserModal.averageRating || sellerReviewStatsMap[viewUserModal._id]?.averageRating) || 0) > 0 ? '#f59e0b' : '#9ca3af' }}>★</span>
                      {((viewUserModal.totalReviews || sellerReviewStatsMap[viewUserModal._id]?.totalReviews) || 0) > 0
                        ? ((viewUserModal.averageRating || sellerReviewStatsMap[viewUserModal._id]?.averageRating || 0)).toFixed(1)
                        : '0.0'}
                    </strong>
                  </div>
                )}
                {isSeller && (
                  <div>
                    <span>Total Reviews:</span>
                    <strong>
                      {viewUserModal.totalReviews || sellerReviewStatsMap[viewUserModal._id]?.totalReviews || 0}
                    </strong>
                  </div>
                )}
                <div><span>Email Status:</span><strong style={{ color: viewUserModal.is_verified ? '#64c896' : '#ffb84d' }}>{viewUserModal.is_verified ? 'Verified' : 'Unconfirmed'}</strong></div>
                <div><span>Role:</span><strong style={{ textTransform: 'capitalize' }}>{type.slice(0, -1)}</strong></div>
                <div><span>Joined Date:</span><strong>{viewUserModal.createdAt ? new Date(viewUserModal.createdAt).toLocaleDateString('en-BD') : 'N/A'}</strong></div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editUserModal && (
        <div className="user-modal-overlay" onClick={() => setEditUserModal(null)}>
          <div className="user-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="user-modal-header">
              <h3>Edit {isSeller ? 'Seller' : 'Buyer'} Status</h3>
              <button type="button" className="user-modal-close" onClick={() => setEditUserModal(null)}>×</button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="user-modal-body">
                {actionError && <div className="user-modal-error">{actionError}</div>}
                <div className="user-form-group">
                  <label>Full Name</label>
                  <input
                    type="text"
                    value={editUserModal.name || ''}
                    onChange={(e) => setEditUserModal({ ...editUserModal, name: e.target.value })}
                  />
                </div>
                <div className="user-form-group">
                  <label>Phone Number</label>
                  <input
                    type="text"
                    value={editUserModal.phone || ''}
                    onChange={(e) => setEditUserModal({ ...editUserModal, phone: e.target.value })}
                  />
                </div>
                <div className="user-form-group">
                  <label>Account Status</label>
                  <select
                    value={editUserModal.status || 'Active'}
                    onChange={(e) => setEditUserModal({ ...editUserModal, status: e.target.value })}
                  >
                    <option value="Active">Unblock</option>
                    <option value="Blocked">Block</option>
                  </select>
                </div>
              </div>
              <div className="user-modal-footer">
                <button type="button" className="user-modal-btn user-modal-btn--cancel" onClick={() => setEditUserModal(null)}>Cancel</button>
                <button type="submit" className="user-modal-btn user-modal-btn--save" disabled={isActionSaving}>
                  {isActionSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirm Modal */}
      {deleteConfirmUser && (
        <div className="user-modal-overlay" onClick={() => setDeleteConfirmUser(null)}>
          <div className="user-modal-card user-modal-card--danger" onClick={(e) => e.stopPropagation()}>
            <div className="user-modal-header">
              <h3>Delete {isSeller ? 'Seller' : 'Buyer'}</h3>
              <button type="button" className="user-modal-close" onClick={() => setDeleteConfirmUser(null)}>×</button>
            </div>
            <div className="user-modal-body">
              {actionError && <div className="user-modal-error">{actionError}</div>}
              <p className="delete-warning-text">
                Are you sure you want to delete <strong>{deleteConfirmUser.name}</strong> ({deleteConfirmUser.email})?
                This action cannot be undone.
              </p>
            </div>
            <div className="user-modal-footer">
              <button type="button" className="user-modal-btn user-modal-btn--cancel" onClick={() => setDeleteConfirmUser(null)}>Cancel</button>
              <button type="button" className="user-modal-btn user-modal-btn--delete" onClick={handleConfirmDelete} disabled={isActionSaving}>
                {isActionSaving ? 'Deleting...' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Seller NLP Warning Management Panel ─────────────────── */}
      {isSeller && (
        <div className="nlp-warnings-panel">
          <div className="nlp-warnings-header" onClick={() => setShowWarningsPanel((v) => !v)}>
            <div className="nlp-warnings-header-left">
              <span className="nlp-warnings-icon">🛡️</span>
              <div>
                <h3 className="nlp-warnings-title">Seller Warning & Blocking System</h3>
                <p className="nlp-warnings-subtitle">
                  Automatically tracks negative review counts and manages seller blocking.
                </p>
              </div>
            </div>
            <div className="nlp-warnings-header-right">
              {sellerWarnings.filter((s) => s.isBlocked).length > 0 && (
                <span className="nlp-blocked-badge">
                  {sellerWarnings.filter((s) => s.isBlocked).length} Blocked
                </span>
              )}
              {sellerWarnings.filter((s) => !s.isBlocked && s.warningCount > 0).length > 0 && (
                <span className="nlp-warned-badge">
                  {sellerWarnings.filter((s) => !s.isBlocked && s.warningCount > 0).length} Warned
                </span>
              )}
              <button
                type="button"
                className="nlp-refresh-btn"
                onClick={(e) => { e.stopPropagation(); fetchSellerWarnings(); }}
                title="Refresh"
              >
                ↻
              </button>
              <span className="nlp-toggle-caret">{showWarningsPanel ? '▲' : '▼'}</span>
            </div>
          </div>

          {showWarningsPanel && (
            <div className="nlp-warnings-body">
              {warningActionMsg && (
                <div className="nlp-action-toast">{warningActionMsg}</div>
              )}
              {warningsError && (
                <div className="nlp-error-msg">{warningsError}</div>
              )}
              {warningsLoading ? (
                <div className="nlp-loading">Loading seller warning data…</div>
              ) : sellerWarnings.length === 0 ? (
                <div className="nlp-empty">No sellers found.</div>
              ) : (
                <div className="nlp-table-wrap">
                  <table className="nlp-table">
                    <thead>
                      <tr>
                        <th>Seller</th>
                        <th>Warnings</th>
                        <th>Status</th>
                        <th>Products</th>
                        <th>Blocked On</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sellerWarnings.map((seller) => (
                        <tr
                          key={seller._id}
                          className={
                            seller.isBlocked
                              ? 'nlp-row--blocked'
                              : seller.warningCount > 0
                                ? 'nlp-row--warned'
                                : ''
                          }
                        >
                          <td>
                            <div className="nlp-seller-info">
                              <div className="nlp-seller-avatar">
                                {seller.avatar
                                  ? <img src={getAssetUrl(seller.avatar)} alt={seller.name} />
                                  : <span>{(seller.name || 'S').charAt(0).toUpperCase()}</span>
                                }
                              </div>
                              <div>
                                <div className="nlp-seller-name">{seller.name}</div>
                                <div className="nlp-seller-email">{seller.email}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="nlp-warning-dots">
                              {[1, 2, 3].map((n) => (
                                <span
                                  key={n}
                                  className={`nlp-dot ${(seller.warningCount || 0) >= n ? 'nlp-dot--active' : ''}`}
                                  title={`Warning ${n}`}
                                />
                              ))}
                              <span className="nlp-warning-count">{seller.warningCount || 0}/3</span>
                            </div>
                          </td>
                          <td>
                            {seller.isBlocked ? (
                              <span className="nlp-status-badge nlp-status-badge--blocked">🚫 Blocked</span>
                            ) : seller.warningCount > 0 ? (
                              <span className="nlp-status-badge nlp-status-badge--warned">⚠️ Warned</span>
                            ) : (
                              <span className="nlp-status-badge nlp-status-badge--ok">✅ OK</span>
                            )}
                          </td>
                          <td>
                            <div className="nlp-product-counts">
                              <span>{seller.totalProducts} total</span>
                              {seller.hiddenProducts > 0 && (
                                <span className="nlp-hidden-count">{seller.hiddenProducts} hidden</span>
                              )}
                            </div>
                          </td>
                          <td className="nlp-blocked-date">
                            {seller.blockedAt ? (
                              <div>
                                <div>{new Date(seller.blockedAt).toLocaleDateString()}</div>
                                {seller.blockReason && <div style={{ fontSize: '11px', color: '#ff7675' }}>{seller.blockReason}</div>}
                                {Array.isArray(seller.blockRecords) && seller.blockRecords.length > 0 && (
                                  <div style={{ fontSize: '10px', color: '#a0a0a0', marginTop: '2px' }}>
                                    {seller.blockRecords.length} order(s) cancelled (৳{seller.blockRecords.reduce((acc, r) => acc + (r.refundAmount || 0), 0).toLocaleString()} refunded)
                                  </div>
                                )}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <div className="nlp-action-btns">
                              {seller.isBlocked ? (
                                <button
                                  type="button"
                                  className="nlp-btn nlp-btn--unblock"
                                  onClick={() => handleUnblockSeller(seller._id)}
                                  disabled={warningActionId === seller._id}
                                >
                                  {warningActionId === seller._id ? '…' : 'Unblock'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="nlp-btn nlp-btn--block"
                                  style={{ background: '#d63031', color: '#fff', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                                  onClick={() => handleBlockSeller(seller._id)}
                                  disabled={warningActionId === seller._id}
                                >
                                  {warningActionId === seller._id ? '…' : 'Block'}
                                </button>
                              )}
                              {(seller.warningCount || 0) > 0 && (
                                <button
                                  type="button"
                                  className="nlp-btn nlp-btn--reset"
                                  onClick={() => handleResetWarnings(seller._id)}
                                  disabled={warningActionId === seller._id}
                                >
                                  {warningActionId === seller._id ? '…' : 'Reset Warnings'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
