import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { request } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';
import './NotificationCenter.css';

function formatTimeAgo(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const seconds = Math.floor((now - date) / 1000);

  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`;
  return date.toLocaleDateString();
}

function getNotificationIcon(type) {
  switch (type) {
    case 'order_placed':
    case 'new_order':
    case 'order_confirmed':
    case 'order_processing':
    case 'order_shipped':
    case 'order_delivered':
    case 'order_cancelled':
      return '📦';
    case 'payment_success':
    case 'payment_received':
    case 'refund_processed':
    case 'payment_issue':
      return '💳';
    case 'user_registered':
    case 'seller_registered':
      return '👤';
    case 'product_listed':
    case 'product_sold':
      return '🏷️';
    case 'review_added':
    case 'review_reported':
      return '⭐';
    case 'new_message':
      return '💬';
    case 'request_approved':
    case 'category_request':
      return '✅';
    case 'system_alert':
    case 'product_reported':
    case 'seller_reported':
      return '⚠️';
    default:
      return '🔔';
  }
}

export default function NotificationCenter({ theme = 'dark', buttonClass = '' }) {
  const { t } = useLocalization();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);
  const navigate = useNavigate();

  const getAuthToken = () => (
    sessionStorage.getItem('resellia_seller_appeal_token')
    || localStorage.getItem('resellia_token')
  );
  const isAppealSession = () => !!sessionStorage.getItem('resellia_seller_appeal_token');
  const isLoggedIn = () => !!getAuthToken();
  const authHeaders = () => {
    const token = getAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchNotifications = async () => {
    if (!isLoggedIn()) return;
    try {
      const response = await request('/api/notifications', { headers: authHeaders() });
      const data = await response.json();
      if (data.success) {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      }
    } catch (err) {
      console.error('Error fetching notifications:', err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 10000);
    return () => clearInterval(interval);
  }, []);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkAsRead = async (id) => {
    if (!isLoggedIn()) return;
    try {
      const res = await request(`/api/notifications/${id}/read`, { method: 'PATCH', headers: authHeaders() });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) =>
          prev.map((n) => (n._id === id ? { ...n, is_read: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      console.error('Error marking notification read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!isLoggedIn()) return;
    try {
      setLoading(true);
      const res = await request('/api/notifications/read-all', { method: 'PATCH', headers: authHeaders() });
      const data = await res.json();
      if (data.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnreadCount(0);
      }
    } catch (err) {
      console.error('Error marking all as read:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleItemClick = async (item) => {
    // 1. Mark notification as read if unread
    if (!item.is_read) {
      await handleMarkAsRead(item._id);
    }

    setIsOpen(false);
    if (item.warning_type && item._id) {
      navigate(`/warnings/${item._id}`);
      return;
    }
    if (isAppealSession()) return;

    // 2. Parse logged-in user role
    const userStr = localStorage.getItem('resellia_user');
    let isAdmin = false;
    let isSeller = false;
    try {
      const userObj = userStr ? JSON.parse(userStr) : null;
      if (userObj) {
        isAdmin = Array.isArray(userObj.roles) ? userObj.roles.includes('admin') : userObj.role === 'admin';
        isSeller = Array.isArray(userObj.roles) ? userObj.roles.includes('seller') : userObj.role === 'seller';
      }
    } catch (e) {
      console.error('Error parsing user object:', e);
    }

    // Determine target workspace: 'admin', 'seller', or 'buyer'
    const roleTarget = item.recipient_role || item.recipientRole || item.target || '';
    const linkStr = item.link || '';
    const notifType = item.type || '';

    let targetWorkspace = 'buyer';

    if (isAdmin && (roleTarget === 'admin' || linkStr.startsWith('/dashboard') || linkStr.startsWith('/admin'))) {
      targetWorkspace = 'admin';
    } else if (isSeller) {
      const isExplicitSellerRole = roleTarget === 'seller';
      const isExplicitBuyerRole = roleTarget === 'buyer';
      const isSellerLink = linkStr.includes('seller');
      const isBuyerLink = linkStr.includes('user') || linkStr.includes('buyer');

      const isSellerType = [
        'new_order',
        'product_sold',
        'seller_registered',
        'seller_reported'
      ].includes(notifType);

      const isBuyerType = [
        'order_placed',
        'payment_success',
        'order_confirmed',
        'order_processing',
        'order_shipped',
        'order_delivered',
        'order_cancelled',
        'refund_processed',
        'user_registered'
      ].includes(notifType);

      if (isExplicitSellerRole || isSellerLink || isSellerType) {
        targetWorkspace = 'seller';
      } else if (isExplicitBuyerRole || isBuyerLink || isBuyerType) {
        targetWorkspace = 'buyer';
      } else if (['request_approved', 'category_request', 'product_listed', 'review_added', 'payment_received'].includes(notifType)) {
        if (roleTarget === 'seller' || isSellerLink) {
          targetWorkspace = 'seller';
        } else if (roleTarget === 'buyer' || isBuyerLink) {
          targetWorkspace = 'buyer';
        } else {
          targetWorkspace = 'seller';
        }
      } else {
        if (roleTarget === 'buyer') {
          targetWorkspace = 'buyer';
        } else if (roleTarget === 'seller') {
          targetWorkspace = 'seller';
        } else {
          const currentWorkspace = localStorage.getItem('resellia_active_workspace');
          targetWorkspace = currentWorkspace === 'seller' ? 'seller' : 'buyer';
        }
      }
    } else {
      targetWorkspace = 'buyer';
    }

    let targetRoute = '';

    if (targetWorkspace === 'admin') {
      switch (notifType) {
        case 'order_placed':
        case 'new_order':
        case 'order_confirmed':
        case 'order_processing':
        case 'order_shipped':
        case 'order_delivered':
        case 'order_cancelled':
        case 'shipping_reminder':
          targetRoute = '/dashboard/orders';
          break;
        case 'payment_success':
        case 'payment_received':
        case 'refund_processed':
        case 'payment_issue':
          targetRoute = '/dashboard/payments';
          break;
        case 'user_registered':
          targetRoute = '/dashboard/buyers';
          break;
        case 'seller_registered':
        case 'seller_reported':
          targetRoute = '/dashboard/sellers';
          break;
        case 'product_listed':
        case 'product_sold':
        case 'product_reported':
          targetRoute = '/dashboard/products';
          break;
        case 'category_request':
        case 'catalog_request':
        case 'catalog_request_feedback':
        case 'catalog_request_response':
          targetRoute = '/dashboard/catalog_requests';
          break;
        case 'review_added':
        case 'review_reported':
          targetRoute = '/dashboard/reviews';
          break;
        default:
          if (linkStr.includes('catalog_requests') || linkStr.includes('catalog-requests') || linkStr.includes('category_request')) {
            targetRoute = '/dashboard/catalog_requests';
          } else {
            targetRoute = (linkStr.startsWith('/dashboard') || linkStr.startsWith('/admin')) ? linkStr : '/dashboard';
          }
          break;
      }
    } else if (targetWorkspace === 'seller') {
      localStorage.setItem('resellia_active_workspace', 'seller');

      switch (notifType) {
        case 'order_placed':
        case 'new_order':
        case 'order_confirmed':
        case 'order_processing':
        case 'order_shipped':
        case 'order_delivered':
        case 'order_cancelled':
        case 'shipping_reminder':
        case 'payment_received':
        case 'payment_success':
          targetRoute = '/seller/orders';
          break;
        case 'product_listed':
        case 'product_sold':
        case 'request_approved':
        case 'category_request':
          targetRoute = '/seller/products';
          break;
        case 'review_added':
        case 'review_reported':
          targetRoute = '/seller/reviews';
          break;
        default:
          targetRoute = (linkStr.startsWith('/seller') && linkStr !== '/seller-dashboard') ? linkStr : '/seller';
          break;
      }
    } else {
      localStorage.setItem('resellia_active_workspace', 'buyer');

      switch (notifType) {
        case 'order_placed':
        case 'new_order':
        case 'order_confirmed':
        case 'order_processing':
        case 'order_shipped':
        case 'order_delivered':
        case 'order_cancelled':
        case 'refund_processed':
        case 'payment_success':
        case 'payment_received':
        case 'shipping_reminder':
        case 'payment_issue':
          targetRoute = '/buyer/orders';
          break;
        case 'product_listed':
        case 'request_approved':
        case 'category_request':
          targetRoute = '/buyer/browse';
          break;
        default:
          targetRoute = (linkStr.startsWith('/buyer') && linkStr !== '/user-dashboard') ? linkStr : '/buyer';
          break;
      }
    }

    if (targetRoute) {
      navigate(targetRoute);
    }
  };

  return (
    <div className={`nc-wrapper ${theme}`} ref={containerRef}>
      <button
        type="button"
        className={`nc-trigger-btn ${buttonClass}`}
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) fetchNotifications();
        }}
        aria-label={t('Notifications') || 'Notifications'}
        title={t('Notifications') || 'Notifications'}
      >
        <span className="nc-bell-icon">🔔</span>
        <span>{t('Notifications') || 'Notifications'}</span>
        {unreadCount > 0 ? (
          <span className="nc-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
        ) : null}
      </button>

      {isOpen && (
        <div className="nc-dropdown">
          <div className="nc-header">
            <div className="nc-header-left">
              <h3>{t('Notifications') || 'Notifications'}</h3>
              {unreadCount > 0 ? (
                <span className="nc-unread-pill">{unreadCount} {t('unread') || 'unread'}</span>
              ) : null}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="nc-mark-all-btn"
                onClick={handleMarkAllAsRead}
                disabled={loading}
              >
                {t('Mark All as Read') || 'Mark All as Read'}
              </button>
            )}
          </div>

          <div className="nc-list">
            {notifications.length === 0 ? (
              <div className="nc-empty">
                <span className="nc-empty-icon">🔕</span>
                <p>{t('noNotificationsYet') || 'No notifications yet'}</p>
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item._id}
                  className={`nc-item ${item.is_read ? 'read' : 'unread'}`}
                  onClick={() => handleItemClick(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleItemClick(item); }}
                >
                  <div className="nc-item-icon">{getNotificationIcon(item.type)}</div>
                  <div className="nc-item-content">
                    <div className="nc-item-title-row">
                      <h4 className="nc-item-title">{item.title}</h4>
                      <span className="nc-item-time">{formatTimeAgo(item.createdAt)}</span>
                    </div>
                    <p className="nc-item-msg">{item.message}</p>
                  </div>
                  {!item.is_read && <span className="nc-unread-dot" title={t('Unread') || 'Unread'} />}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
