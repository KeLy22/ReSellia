import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCommerce } from '../context/CommerceContext';
import Profile from './Profile';
import SellerDashboard from './SellerDashboard';
import { getAssetUrl, request } from '../api/client';
import ProductCard from '../components/ProductCard';
import NotificationCenter from '../components/NotificationCenter';
import LanguageCurrencySettings from '../components/LanguageCurrencySettings';
import { useLocalization } from '../context/LocalizationContext';
import { getProductCondition, getProductDisplayFields, getReferenceLabel, getReferenceLabels, PRODUCT_CONDITIONS, PRODUCT_IMAGE_PLACEHOLDER } from '../utils/productMapper';
import './UserDashboard.css';
import './SellerDashboard.css';

const sidebarItems = [
  { id: 'dashboard', label: 'Dashboard', icon: '⌂' },
  { id: 'browse', label: 'Browse Products', icon: '▣' },
  { id: 'wishlist', label: 'Wishlist', icon: '♡' },
  { id: 'cart', label: 'Cart', icon: '🛒' },
  { id: 'orders', label: 'My Orders', icon: '★' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
  { id: 'help', label: 'Help Center', icon: '?' },
];

const jewelryCategories = [
  { id: 'necklace-featured', label: 'Necklace', image: 'https://images.unsplash.com/photo-1611085583191-a3b181a88401?w=900&q=80' },
  { id: 'ring-classic', label: 'Ring', image: 'https://images.unsplash.com/photo-1512163143273-bde0e3cc7407?w=900&q=80' },
  { id: 'necklace-modern', label: 'Necklace', image: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?w=900&q=80' },
  { id: 'ring-statement', label: 'Ring', image: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?w=900&q=80' },
  { id: 'earring', label: 'Earring', image: 'https://images.unsplash.com/photo-1603974372039-adc49044b6bd?w=900&q=80' },
  { id: 'all-categories', label: 'All Categories', image: null },
];

const FILTER_DEFAULTS = {
  Brand: 'All Brands',
  Type: 'All Types',
  Category: 'All Categories',
  Subcategory: 'All Subcategories',
  Variant: 'All Variants',
  'Variant Option': 'All Variant Options',
  Condition: 'Any Condition',
  'Price Range': 'Any Price',
  Status: 'Any Status',
};

const PRICE_FILTER_OPTIONS = ['Any Price', '৳0 - ৳1,000', '৳1,000 - ৳2,000', '৳2,000+'];

const createDefaultFilters = () => ({ ...FILTER_DEFAULTS });

const uniqueSortedLabels = (values) => [...new Set(values.filter(Boolean))]
  .sort((left, right) => left.localeCompare(right));

const getAvatarLetter = (name) => (name || 'U').trim().charAt(0).toUpperCase();

function SmallCategoryCard({ category, isSelected, onClick }) {
  const { t } = useLocalization();
  const getCategoryKey = (label) => {
    const keyMap = {
      'Necklace': 'necklace',
      'Ring': 'ring',
      'Earring': 'earring',
      'All Categories': 'allCategories'
    };
    return keyMap[label] || label;
  };
  const isAll = category.label === 'All Categories';
  return (
    <article
      className={`category-tile ${isAll ? 'all' : ''} ${isSelected ? 'selected' : ''}`}
      onClick={onClick}
      style={{
        cursor: 'pointer',
        border: isSelected ? '2px solid #c8953f' : undefined,
        boxShadow: isSelected ? '0 0 12px rgba(200, 149, 63, 0.4)' : undefined,
        transition: 'all 0.2s ease-in-out'
      }}
    >
      {category.image ? (
        <img src={category.image} alt={category.label} />
      ) : (
        <div className="category-all-icon">▦</div>
      )}
      <h3>{isAll ? (t('viewAllCategories') || 'View All Categories') : (t(getCategoryKey(category.label)) || category.label)}</h3>
    </article>
  );
}

const formatCurrency = (val) => '৳' + Number(val || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 });

function WishlistSection({ products, wishlist, wishlistLoading, addToCart, removeFromWishlist, onFavorite, wishlistPendingIds }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notice, setNotice] = useState(null);
  const [pendingCartProductId, setPendingCartProductId] = useState(null);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleAddToCart = async (productId) => {
    if (!productId || pendingCartProductId) return;
    setNotice(null);
    setPendingCartProductId(productId);
    try {
      await addToCart(productId);
      setNotice({ type: 'success', message: 'Added to cart' });
    } catch (error) {
      const isDuplicate = error.response?.status === 409;
      setNotice({
        type: isDuplicate ? 'info' : 'error',
        message: isDuplicate ? 'Already added to cart' : (error.response?.data?.message || 'Could not add to cart'),
      });
    } finally {
      setPendingCartProductId(null);
    }
  };

  const items = wishlist?.items || [];
  const wishlistProductIds = new Set(items.map(item => String(item.product_id?._id || item.product_id)));

  const recommendedProducts = (products || [])
    .filter(p => Number(p.status) === 1 && !wishlistProductIds.has(String(p._id)))
    .slice(0, 4);

  return (
    <div className="buyer-wishlist-wrap">
      <div className="buyer-page-head">
        <div>
          <h1 className="buyer-page-title">Wishlist</h1>
          <p className="buyer-page-sub">
            {wishlistLoading ? 'Updating your wishlist…' : `${items.length} favorite item${items.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <div className="buyer-breadcrumb">Home / Wishlist</div>
      </div>

      {notice ? (
        <div className={`buyer-notice buyer-notice--${notice.type}`} role="status" aria-live="polite">
          {notice.message}
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="wishlist-items-list">
          {items.map((item) => {
            const productId = item.product_id?._id;
            const display = getProductDisplayFields(item.product_id || {});
            const isPending = pendingCartProductId === productId;
            const isOwn = Boolean(
              user && String(item.product_id?.user_id?._id || item.product_id?.user_id || '') === String(user.id)
            );

            return (
              <div className="wishlist-card" key={item._id}>
                <img
                  className="wishlist-card-img"
                  src={display.coverImage}
                  alt={display.title}
                  onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                />
                <div className="wishlist-card-info">
                  <h3 className="wishlist-card-title">{display.title}</h3>
                  <div className="wishlist-card-stock">
                    {display.isAvailable ? (
                      <span className="stock-badge in-stock">In Stock</span>
                    ) : (
                      <span className="stock-badge out-of-stock">Out of Stock</span>
                    )}
                  </div>
                  <div className="wishlist-card-price">{formatCurrency(display.effectivePrice)}</div>
                </div>
                <div className="wishlist-card-actions">
                  <button
                    type="button"
                    className="btn-add-to-cart"
                    disabled={isPending || isOwn || !display.isAvailable}
                    onClick={() => handleAddToCart(productId)}
                    title={isOwn ? 'You cannot add your own listing to the cart' : undefined}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="9" cy="21" r="1" />
                      <circle cx="20" cy="21" r="1" />
                      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                    </svg>
                    <span>{isPending ? 'Adding…' : 'Add to Cart'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-remove-wishlist"
                    onClick={() => removeFromWishlist(item._id)}
                    aria-label={`Remove ${display.title} from wishlist`}
                    title="Remove item"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="buyer-empty-state">
          <div className="empty-icon">♡</div>
          <h2>Your wishlist is empty</h2>
          <p>Save pieces you love and find them here later.</p>
          <button type="button" className="btn-gold-action" onClick={() => navigate('/buyer/browse')}>
            Browse Products
          </button>
        </div>
      )}

      {recommendedProducts.length > 0 && (
        <div className="wishlist-recommendations-section">
          <h2 className="recommendations-title">You might also like</h2>
          <div className="recommendations-grid">
            {recommendedProducts.map((product) => {
              const display = getProductDisplayFields(product);
              const isFav = wishlistProductIds.has(String(product._id));
              return (
                <div className="recommendation-card" key={product._id}>
                  <div className="recommendation-img-wrap">
                    <img
                      src={display.coverImage}
                      alt={display.title}
                      onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                    />
                    <button
                      type="button"
                      className={`recommendation-fav-btn ${isFav ? 'active' : ''}`}
                      onClick={() => onFavorite(product)}
                      disabled={wishlistPendingIds?.has(String(product._id))}
                      aria-label="Favorite item"
                    >
                      {isFav ? '♥' : '♡'}
                    </button>
                  </div>
                  <div className="recommendation-body">
                    <h4 className="recommendation-title">{display.title}</h4>
                    <div className="recommendation-price">{formatCurrency(display.effectivePrice)}</div>
                    <button
                      type="button"
                      className="btn-outline-add-cart"
                      onClick={() => handleAddToCart(product._id)}
                    >
                      Add to Cart
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function CartSection({ cart, cartLoading, updateCartItemQty, removeFromCart, refresh }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [removingId, setRemovingId] = useState(null);
  const [updatingQtyId, setUpdatingQtyId] = useState(null);
  const [selectedShippingMethod, setSelectedShippingMethod] = useState(() => (
    location.state?.selectedShippingMethod || localStorage.getItem('resellia_shipping_method') || 'standard'
  ));
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const previousItemIdsRef = useRef(new Set());
  const selectionInitializedRef = useRef(false);
  const requestedSelectionRef = useRef(
    Array.isArray(location.state?.selectedCartItemIds)
      ? new Set(location.state.selectedCartItemIds.map(String))
      : null
  );

  useEffect(() => {
    refresh().catch((error) => {
      console.error('Unable to refresh cart:', error);
    });
  }, [refresh]);

  const items = cart?.items || [];
  useEffect(() => {
    const currentIds = items.map((item) => String(item._id));
    const currentIdsSet = new Set(currentIds);
    const previousIds = previousItemIdsRef.current;
    const isInitialSelection = !selectionInitializedRef.current;
    if (isInitialSelection && !currentIds.length && requestedSelectionRef.current?.size) {
      previousItemIdsRef.current = currentIdsSet;
      return;
    }
    selectionInitializedRef.current = true;
    previousItemIdsRef.current = currentIdsSet;

    setSelectedItemIds((previousSelectedIds) => {
      if (isInitialSelection) {
        const requestedIds = requestedSelectionRef.current;
        requestedSelectionRef.current = null;
        return requestedIds
          ? currentIds.filter((id) => requestedIds.has(id))
          : currentIds;
      }
      const previouslySelected = new Set(previousSelectedIds);
      return currentIds.filter((id) => previouslySelected.has(id) || !previousIds.has(id));
    });
  }, [items]);

  const handleSelectShippingMethod = (method) => {
    setSelectedShippingMethod(method);
    localStorage.setItem('resellia_shipping_method', method);
  };
  const [adminSettings, setAdminSettings] = useState({
    domesticRate: 60,
    expressRate: 120,
    freeShippingEnabled: true,
    freeShippingThreshold: 5000,
    taxEnabled: true,
    defaultTaxRate: 8.5,
  });

  useEffect(() => {
    request('/api/auth/public-settings')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          const s = data.data;
          setAdminSettings({
            domesticRate: s.domesticRate !== undefined ? Number(s.domesticRate.$numberDecimal || s.domesticRate) : 60,
            expressRate: s.expressRate !== undefined ? Number(s.expressRate.$numberDecimal || s.expressRate) : (s.internationalRate !== undefined ? Number(s.internationalRate.$numberDecimal || s.internationalRate) : 120),
            freeShippingEnabled: s.freeShippingEnabled !== undefined ? Boolean(s.freeShippingEnabled) : true,
            freeShippingThreshold: s.freeShippingThreshold !== undefined ? Number(s.freeShippingThreshold.$numberDecimal || s.freeShippingThreshold) : 5000,
            taxEnabled: s.taxEnabled !== undefined ? Boolean(s.taxEnabled) : true,
            defaultTaxRate: s.defaultTaxRate !== undefined ? Number(s.defaultTaxRate.$numberDecimal || s.defaultTaxRate) : 8.5,
          });
        }
      })
      .catch(() => { });
  }, []);

  const selectedItemIdSet = new Set(selectedItemIds);
  const selectedItems = items.filter((item) => selectedItemIdSet.has(String(item._id)));
  const allItemsSelected = items.length > 0 && selectedItems.length === items.length;

  const ownItemIds = new Set(
    items
      .filter((item) => {
        const ownerId = String(item.product_id?.user_id?._id || item.product_id?.user_id || '');
        return user && ownerId && ownerId === String(user.id);
      })
      .map((item) => String(item._id))
  );
  const hasOwnSelectedItems = selectedItems.some((item) => ownItemIds.has(String(item._id)));

  const subtotal = selectedItems.reduce((sum, item) => {
    const display = getProductDisplayFields(item.product_id || {});
    return sum + (display.effectivePrice * (item.quantity || 1));
  }, 0);

  // Group items by seller
  const sellerGroups = {};
  selectedItems.forEach((item) => {
    const sId = String(item.product_id?.user_id?._id || item.product_id?.user_id || 'unknown');
    if (!sellerGroups[sId]) sellerGroups[sId] = [];
    sellerGroups[sId].push(item);
  });

  const sellerCount = Object.keys(sellerGroups).length;
  const isExpressChoice = selectedShippingMethod === 'express';
  const chosenRate = isExpressChoice ? adminSettings.expressRate : adminSettings.domesticRate;

  let currentShippingCharge = 0;
  let taxFee = 0;

  Object.keys(sellerGroups).forEach((sId) => {
    const sItems = sellerGroups[sId];
    const sSubtotal = sItems.reduce((sum, item) => {
      const display = getProductDisplayFields(item.product_id || {});
      return sum + ((display.effectivePrice || 0) * (item.quantity || 1));
    }, 0);

    const sFree = adminSettings.freeShippingEnabled && sSubtotal >= adminSettings.freeShippingThreshold;
    const sShip = sFree ? 0 : chosenRate;
    const sTax = adminSettings.taxEnabled ? Math.round(sSubtotal * (adminSettings.defaultTaxRate / 100)) : 0;

    currentShippingCharge += sShip;
    taxFee += sTax;
  });

  const isFreeShipping = currentShippingCharge === 0;
  const total = subtotal + currentShippingCharge + taxFee;

  const handleQtyChange = async (itemId, newQty) => {
    if (newQty < 1) return;
    setUpdatingQtyId(itemId);
    try {
      await updateCartItemQty(itemId, newQty);
    } finally {
      setUpdatingQtyId(null);
    }
  };

  const handleRemoveItem = async (itemId) => {
    setRemovingId(itemId);
    try {
      await removeFromCart(itemId);
    } finally {
      setRemovingId(null);
    }
  };

  const handleSelectAll = (checked) => {
    setSelectedItemIds(checked ? items.map((item) => String(item._id)) : []);
  };

  const handleSelectItem = (itemId, checked) => {
    setSelectedItemIds((current) => (
      checked
        ? [...new Set([...current, itemId])]
        : current.filter((id) => id !== itemId)
    ));
  };

  return (
    <div className="buyer-cart-wrap">
      <div className="buyer-page-head">
        <div>
          <h1 className="buyer-page-title">Your Cart</h1>
          <p className="buyer-page-sub">
            {cartLoading
              ? 'Updating cart…'
              : `${items.length} item${items.length === 1 ? '' : 's'} in your cart · ${selectedItems.length} selected`}
          </p>
        </div>
        <div className="buyer-breadcrumb">Home / Cart</div>
      </div>

      {items.length === 0 ? (
        <div className="buyer-empty-state">
          <div className="empty-icon">🛒</div>
          <h2>Your cart is empty</h2>
          <p>Discover beautiful jewelry and add your favorites here.</p>
          <button type="button" className="btn-gold-action" onClick={() => navigate('/buyer/browse')}>
            Browse Products
          </button>
        </div>
      ) : (
        <div className="cart-grid-layout">
          {/* Left Column: Cart items */}
          <div className="cart-items-column">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '12px', color: 'rgba(255,255,255,0.85)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allItemsSelected}
                onChange={(event) => handleSelectAll(event.target.checked)}
                style={{ accentColor: '#c8953f', width: '16px', height: '16px' }}
              />
              <span>Select All</span>
            </label>
            <div className="cart-items-list">
              {items.map((item) => {
                const display = getProductDisplayFields(item.product_id || {});
                const unitPrice = display.effectivePrice || 0;
                const qty = item.quantity || 1;
                const lineTotal = unitPrice * qty;
                const isRemoving = removingId === item._id;
                const isUpdating = updatingQtyId === item._id;
                const isOwn = ownItemIds.has(String(item._id));

                return (
                  <div className={`cart-item-card ${isOwn ? 'own-item' : ''}`} key={item._id}>
                    <img
                      className="cart-item-img"
                      src={display.coverImage}
                      alt={display.title}
                      onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                    />
                    <div className="cart-item-info">
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, marginBottom: '6px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={selectedItemIdSet.has(String(item._id))}
                          onChange={(event) => handleSelectItem(String(item._id), event.target.checked)}
                          aria-label={`Select ${display.title} for checkout`}
                          style={{ accentColor: '#c8953f', width: '16px', height: '16px', flexShrink: 0 }}
                        />
                        <h3 className="cart-item-title" style={{ minWidth: 0 }}>{display.title}</h3>
                      </label>
                      {isOwn && (
                        <p className="cart-own-warning-text">
                          ⚠️ Remove your own listing to proceed to checkout.
                        </p>
                      )}
                      <div className="cart-item-unit-price">{formatCurrency(unitPrice)}</div>
                    </div>

                    <div className="cart-item-line-total">{formatCurrency(lineTotal)}</div>

                    <button
                      type="button"
                      className="cart-item-remove-btn"
                      disabled={isRemoving}
                      onClick={() => handleRemoveItem(item._id)}
                      aria-label={`Remove ${display.title}`}
                      title="Remove item"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="cart-navigation-row">
              <button type="button" className="btn-continue-shopping" onClick={() => navigate('/buyer/browse')}>
                ← Continue Shopping
              </button>
            </div>
          </div>

          {/* Right Column: Order Summary (Matching Checkout page Order Summary structure and logic) */}
          <div className="cart-summary-column">
            <div className="order-summary-card">
              <h2 className="summary-title">Order Summary</h2>

              {/* Items breakdown summary */}
              <div className="ck-summary-items">
                {selectedItems.slice(0, 3).map((item) => {
                  const d = getProductDisplayFields(item.product_id || {});
                  const qty = item.quantity || 1;
                  return (
                    <div key={item._id} className="ck-summary-item">
                      <div className="ck-summary-img-wrap">
                        <img
                          src={d.coverImage}
                          alt={d.title}
                          onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                        />
                      </div>
                      <div className="ck-summary-item-info">
                        <span className="ck-summary-item-name">{d.title}</span>
                        <span className="ck-summary-item-price">{formatCurrency((d.effectivePrice || 0) * qty)}</span>
                      </div>
                    </div>
                  );
                })}
                {selectedItems.length > 3 && (
                  <p className="ck-summary-more">+{selectedItems.length - 3} more item{selectedItems.length - 3 !== 1 ? 's' : ''}</p>
                )}
              </div>

              {/* Shipping Method Selector */}
              <div className="ck-shipping-selector" style={{ margin: '14px 0', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px', color: 'rgba(255,255,255,0.85)' }}>
                  Shipping Method
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 12px', borderRadius: '8px',
                    border: selectedShippingMethod === 'standard' ? '1px solid #c8953f' : '1px solid rgba(255,255,255,0.12)',
                    background: selectedShippingMethod === 'standard' ? 'rgba(200, 149, 63, 0.12)' : 'rgba(255,255,255,0.03)',
                    cursor: 'pointer', fontSize: '13px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input type="radio" name="shippingMethod" value="standard" checked={selectedShippingMethod === 'standard'} onChange={() => handleSelectShippingMethod('standard')} style={{ accentColor: '#c8953f' }} />
                      <span>📦 Standard Shipping</span>
                    </div>
                    <strong style={{ color: isFreeShipping ? '#10b981' : '#c8953f' }}>
                      {isFreeShipping ? 'FREE' : formatCurrency(adminSettings.domesticRate * (sellerCount || 1))}
                    </strong>
                  </label>

                  <label style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 12px', borderRadius: '8px',
                    border: selectedShippingMethod === 'express' ? '1px solid #c8953f' : '1px solid rgba(255,255,255,0.12)',
                    background: selectedShippingMethod === 'express' ? 'rgba(200, 149, 63, 0.12)' : 'rgba(255,255,255,0.03)',
                    cursor: 'pointer', fontSize: '13px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input type="radio" name="shippingMethod" value="express" checked={selectedShippingMethod === 'express'} onChange={() => handleSelectShippingMethod('express')} style={{ accentColor: '#c8953f' }} />
                      <span>⚡ Express Delivery</span>
                    </div>
                    <strong style={{ color: isFreeShipping ? '#10b981' : '#c8953f' }}>
                      {isFreeShipping ? 'FREE' : formatCurrency(adminSettings.expressRate * (sellerCount || 1))}
                    </strong>
                  </label>
                </div>
              </div>

              {/* Summary Rows Breakdown */}
              <div className="ck-summary-rows">
                <div className="ck-summary-row">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div className="ck-summary-row">
                  <span>Shipping ({sellerCount > 1 ? `${sellerCount} seller shipments` : (selectedShippingMethod === 'express' ? 'Express' : 'Standard')})</span>
                  <span style={{ color: isFreeShipping ? '#10b981' : 'inherit' }}>
                    {isFreeShipping ? 'FREE (৳0)' : formatCurrency(currentShippingCharge)}
                  </span>
                </div>
                {adminSettings.taxEnabled && taxFee > 0 && (
                  <div className="ck-summary-row">
                    <span>Tax ({adminSettings.defaultTaxRate}%)</span>
                    <span>{formatCurrency(taxFee)}</span>
                  </div>
                )}
                <div className="ck-summary-row ck-summary-row--total">
                  <strong>Total</strong>
                  <strong className="ck-total">{formatCurrency(total)}</strong>
                </div>
              </div>

              <button
                type="button"
                className="btn-proceed-checkout"
                style={{ marginTop: '20px' }}
                disabled={hasOwnSelectedItems || selectedItems.length === 0}
                onClick={() => navigate('/checkout', {
                  state: {
                    selectedShippingMethod,
                    selectedCartItemIds: selectedItems.map((item) => String(item._id)),
                  },
                })}
                title={hasOwnSelectedItems ? 'Remove your own listing from selected items first' : undefined}
              >
                Proceed to Checkout
              </button>

              <div className="trust-badges-list">
                <div className="trust-badge-item">
                  <span className="badge-icon">🛡️</span>
                  <span>Secure Checkout</span>
                </div>
                <div className="trust-badge-item">
                  <span className="badge-icon">✨</span>
                  <span>100% Authentic Products</span>
                </div>
                <div className="trust-badge-item">
                  <span className="badge-icon">🔄</span>
                  <span>Easy Returns</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function UserDashboard({ initialTab }) {
  const { user, logout, setUserData } = useAuth();
  const { t, formatPrice, getCurrencySymbol } = useLocalization();

  const getFilterKey = (label) => {
    const map = {
      'Brand': 'brand',
      'Type': 'type',
      'Category': 'category',
      'Subcategory': 'subcategory',
      'Variant': 'variant',
      'Variant Option': 'variantOption',
      'Condition': 'condition',
      'Price Range': 'priceRange',
      'Status': 'status'
    };
    return map[label] || label;
  };

  const formatFilterOption = (option) => {
    // Exact matches
    const map = {
      'Any Price': 'anyPrice',
      'All Brands': 'allBrands',
      'All Types': 'allTypes',
      'All Categories': 'allCategories',
      'All Subcategories': 'allSubcategories',
      'All Variants': 'allVariants',
      'All Variant Options': 'allVariantOptions',
      'Any Condition': 'anyCondition',
      'Any Status': 'anyStatus',
      'Active': 'active',
      'Inactive': 'inactive'
    };
    if (map[option]) return t(map[option]);

    // Format price ranges dynamically
    if (option === '৳0 - ৳1,000') return `${formatPrice(0)} - ${formatPrice(1000)}`;
    if (option === '৳1,000 - ৳2,000') return `${formatPrice(1000)} - ${formatPrice(2000)}`;
    if (option === '৳2,000+') return `${formatPrice(2000)}+`;

    return option; // Pass through dynamic database values (e.g. brand names)
  };
  const {
    cart,
    cartCount,
    wishlist,
    wishlistCount,
    loading: commerceLoading,
    addToCart,
    refresh,
    updateCartItemQty,
    removeFromCart,
    clearCart,
    addToWishlist,
    removeFromWishlist,
  } = useCommerce();
  const navigate = useNavigate();
  const location = useLocation();
  const profileMenuRef = useRef(null);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(true);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState(createDefaultFilters);
  const [appliedFilters, setAppliedFilters] = useState(createDefaultFilters);
  const [searchTerm, setSearchTerm] = useState('');
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [recommendationsPersonalized, setRecommendationsPersonalized] = useState(false);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [recommendationsError, setRecommendationsError] = useState('');
  const [wishlistPendingIds, setWishlistPendingIds] = useState(() => new Set());
  const [dashboardNotice, setDashboardNotice] = useState(null);
  const [dashboardTheme, setDashboardTheme] = useState(() => (
    localStorage.getItem('resellia_dashboard_theme') === 'light' ? 'light' : 'dark'
  ));
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const isSeller = useMemo(() => {
    return Array.isArray(user?.roles) ? user.roles.includes('seller') : user?.role === 'seller';
  }, [user]);

  const [activeTab, setActiveTab] = useState(() => {
    if (initialTab) return initialTab;
    if (location.pathname.includes('/profile')) return 'profile';
    if (location.pathname.includes('/orders')) return 'orders';
    if (location.pathname.includes('/browse')) return 'browse';
    if (location.pathname.includes('/categories')) return 'categories';
    if (location.pathname.includes('/recently-added')) return 'recently-added';
    if (location.pathname.includes('/top-rated-sellers')) return 'top-rated-sellers';
    if (location.pathname.includes('/settings')) return 'settings';
    if (location.pathname.includes('/help')) return 'help';
    if (location.pathname.includes('/wishlist')) return 'wishlist';
    if (location.pathname.includes('/cart')) return 'cart';
    return 'dashboard';
  });

  const [buyerOrders, setBuyerOrders] = useState([]);
  const [buyerOrdersLoading, setBuyerOrdersLoading] = useState(false);
  const [buyerOrdersError, setBuyerOrdersError] = useState('');

  const loadBuyerOrders = async () => {
    setBuyerOrdersLoading(true);
    setBuyerOrdersError('');
    try {
      const response = await request('/api/orders');
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Could not load orders');
      setBuyerOrders(payload.data || []);
    } catch (error) {
      setBuyerOrdersError(error.message || 'Could not load orders');
    } finally {
      setBuyerOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'orders') {
      loadBuyerOrders();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'dashboard' || !user?.id) return undefined;
    let active = true;
    setRecommendationsLoading(true);
    setRecommendationsError('');

    request('/api/recommendations')
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || 'Could not load recommendations.');
        if (!active) return;
        setRecommendations(payload.data?.recommendations || []);
        setRecommendationsPersonalized(Boolean(payload.data?.personalized));
      })
      .catch((error) => {
        if (active) setRecommendationsError(error.message || 'Could not load recommendations.');
      })
      .finally(() => {
        if (active) setRecommendationsLoading(false);
      });

    return () => { active = false; };
  }, [activeTab, user?.id, cart?.items]);

  useEffect(() => {
    localStorage.setItem('resellia_active_workspace', 'buyer');
  }, []);

  useEffect(() => {
    if (location.pathname.includes('/profile')) {
      setActiveTab('profile');
    } else if (location.pathname.includes('/orders')) {
      setActiveTab('orders');
    } else if (location.pathname.includes('/browse')) {
      setActiveTab('browse');
    } else if (location.pathname.includes('/categories')) {
      setActiveTab('categories');
    } else if (location.pathname.includes('/recently-added')) {
      setActiveTab('recently-added');
    } else if (location.pathname.includes('/top-rated-sellers')) {
      setActiveTab('top-rated-sellers');
    } else if (location.pathname.includes('/settings')) {
      setActiveTab('settings');
    } else if (location.pathname.includes('/help')) {
      setActiveTab('help');
    } else if (location.pathname.includes('/wishlist')) {
      setActiveTab('wishlist');
    } else if (location.pathname.includes('/cart')) {
      setActiveTab('cart');
    } else {
      setActiveTab('dashboard');
    }
  }, [location.pathname]);

  // Seller Conditions and Registration Modal States
  const [isConditionsModalOpen, setIsConditionsModalOpen] = useState(false);
  const [conditions, setConditions] = useState([]);
  const [agreedToConditions, setAgreedToConditions] = useState(false);
  const [loadingConditions, setLoadingConditions] = useState(false);
  const [sellerVerificationStep, setSellerVerificationStep] = useState('guidelines');
  const [sellerCode, setSellerCode] = useState('');
  const [maskedSellerEmail, setMaskedSellerEmail] = useState('');
  const [sellerCodeMessage, setSellerCodeMessage] = useState('');
  const [sendingSellerCode, setSendingSellerCode] = useState(false);
  const [verifyingSellerCode, setVerifyingSellerCode] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    localStorage.setItem('resellia_dashboard_theme', dashboardTheme);
  }, [dashboardTheme]);

  useEffect(() => {
    if (!dashboardNotice) return undefined;
    const timer = window.setTimeout(() => setDashboardNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [dashboardNotice]);

  useEffect(() => {
    let active = true;
    const loadProducts = async () => {
      setProductsLoading(true);
      setProductsError('');
      try {
        const response = await request('/api/products');
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || 'Could not load products');
        if (active) setProducts(payload.data || []);
      } catch (error) {
        if (active) setProductsError(error.message || 'Could not load products');
      } finally {
        if (active) setProductsLoading(false);
      }
    };
    loadProducts();
    return () => { active = false; };
  }, []);

  const handleBecomeSellerClick = async () => {
    setIsConditionsModalOpen(true);
    setLoadingConditions(true);
    setSellerVerificationStep('guidelines');
    setSellerCode('');
    setMaskedSellerEmail('');
    setSellerCodeMessage('');
    setSubmitError('');
    setAgreedToConditions(false);
    try {
      const response = await request('/api/auth/seller-conditions');
      if (response.ok) {
        const data = await response.json();
        if (data.success && data.data) {
          setConditions(data.data);
        }
      }
    } catch (err) {
      console.error('Error fetching seller conditions:', err);
    } finally {
      setLoadingConditions(false);
    }
  };

  const closeSellerModal = () => {
    if (sendingSellerCode || verifyingSellerCode) return;
    setIsConditionsModalOpen(false);
    setSellerVerificationStep('guidelines');
    setSellerCode('');
    setSellerCodeMessage('');
    setSubmitError('');
  };

  const handleSendSellerCode = async () => {
    if (!agreedToConditions) return;

    setSubmitError('');
    setSellerCodeMessage('');
    setSendingSellerCode(true);
    try {
      const token = localStorage.getItem('resellia_token');
      const response = await request('/api/auth/become-seller', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setSellerVerificationStep('code');
        setSellerCode('');
        setMaskedSellerEmail(data.maskedEmail || user?.email || 'your account email');
        setSellerCodeMessage(data.message || 'A 2-digit verification code was sent to your email.');
      } else {
        setSubmitError(data.message || 'Failed to send the verification code. Please try again.');
      }
    } catch (err) {
      console.error('Error sending seller verification code:', err);
      setSubmitError('Network error. Please try again.');
    } finally {
      setSendingSellerCode(false);
    }
  };

  const handleVerifySellerCode = async () => {
    if (!/^\d{2}$/.test(sellerCode)) {
      setSubmitError('Enter the 2-digit code sent to your email.');
      return;
    }

    setSubmitError('');
    setVerifyingSellerCode(true);
    try {
      const token = localStorage.getItem('resellia_token');
      const response = await request('/api/auth/become-seller/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ code: sellerCode })
      });
      const data = await response.json();
      if (response.ok && data.success && data.user) {
        setUserData(data.user, token);
        setIsConditionsModalOpen(false);
        setSellerVerificationStep('guidelines');
        setSellerCode('');
        localStorage.setItem('resellia_active_workspace', 'seller');
        navigate('/seller');
      } else {
        setSubmitError(data.message || 'Incorrect verification code. Seller Dashboard access was not granted.');
      }
    } catch (err) {
      console.error('Error verifying seller code:', err);
      setSubmitError('Network error. Seller Dashboard access was not granted.');
    } finally {
      setVerifyingSellerCode(false);
    }
  };

  const computedSidebarItems = useMemo(() => sidebarItems.map((item) => ({
    ...item,
    count: item.id === 'cart' ? cartCount : item.id === 'wishlist' ? wishlistCount : item.count,
  })), [cartCount, wishlistCount]);



  const displayName = user?.name || 'Buyer';
  const displayRole = 'Buyer';
  const avatarLetter = useMemo(() => getAvatarLetter(displayName), [displayName]);

  const userAvatarUrl = useMemo(() => {
    if (!user?.avatar) return "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTIiIGZpbGw9IiNlMmU4ZjAiLz48cGF0aCBkPSJNMTIgMTJjMi4yMSAwIDQtMS43OSA0LTRzLTEuNzktNC00LTQtNCAxLjc5LTQgNCAxLjc5IDQgNCA0em0wIDJjLTIuNjcgMC04IDEuMzQtOCA0djEuMmExMiAxMiAwIDAgMCAxNiAwVjE4YzAtMi42Ni01LjMzLTQtOC00eiIgZmlsbD0iIzk0YTNiOCIvPjwvc3ZnPg==";
    if (user.avatar.startsWith('data:') || user.avatar.startsWith('http://') || user.avatar.startsWith('https://')) {
      return user.avatar;
    }
    return getAssetUrl(user.avatar);
  }, [user?.avatar]);

  const wishlistItemsByProductId = useMemo(() => new Map(
    (wishlist?.items || []).map((item) => [String(item.product_id?._id || item.product_id), item])
  ), [wishlist]);

  const filterFields = useMemo(() => {
    const singleReferenceOptions = (field) => uniqueSortedLabels(
      products.map((product) => getReferenceLabel(product[field], ''))
    );
    const multipleReferenceOptions = (field) => uniqueSortedLabels(
      products.flatMap((product) => getReferenceLabels(product[field]))
    );
    return [
      { label: 'Brand', options: [FILTER_DEFAULTS.Brand, ...singleReferenceOptions('brand_id')] },
      { label: 'Type', options: [FILTER_DEFAULTS.Type, ...singleReferenceOptions('type_id')] },
      { label: 'Category', options: [FILTER_DEFAULTS.Category, ...multipleReferenceOptions('categories')] },
      { label: 'Subcategory', options: [FILTER_DEFAULTS.Subcategory, ...multipleReferenceOptions('subcategories')] },
      { label: 'Variant', options: [FILTER_DEFAULTS.Variant, ...multipleReferenceOptions('variants')] },
      { label: 'Variant Option', options: [FILTER_DEFAULTS['Variant Option'], ...multipleReferenceOptions('variant_options')] },
      { label: 'Condition', options: [FILTER_DEFAULTS.Condition, ...PRODUCT_CONDITIONS] },
      { label: 'Price Range', options: PRICE_FILTER_OPTIONS },
      { label: 'Status', options: [FILTER_DEFAULTS.Status, 'Active', 'Inactive'] },
    ];
  }, [products]);

  const handleFavorite = async (product) => {
    const productId = String(product?._id || product?.id || '');
    if (!productId || wishlistPendingIds.has(productId)) return;

    // Block sellers from wishlisting their own products
    const ownerId = String(product?.user_id?._id || product?.user_id || '');
    if (user && ownerId && ownerId === String(user.id)) {
      setDashboardNotice({ type: 'error', message: 'You cannot add your own listing to your wishlist.' });
      return;
    }

    const wishlistItem = wishlistItemsByProductId.get(productId);
    setWishlistPendingIds((current) => new Set(current).add(productId));
    try {
      if (wishlistItem) {
        await removeFromWishlist(wishlistItem._id);
        setDashboardNotice({ type: 'success', message: 'Product removed from your wishlist.' });
      } else {
        await addToWishlist(productId);
        setDashboardNotice({ type: 'success', message: 'Product added to your wishlist.' });
      }
    } catch (error) {
      setDashboardNotice({
        type: 'error',
        message: error.response?.data?.message || error.message || 'Unable to update your wishlist.',
      });
    } finally {
      setWishlistPendingIds((current) => {
        const next = new Set(current);
        next.delete(productId);
        return next;
      });
    }
  };

  const handleFilterChange = (label, value) => {
    setDraftFilters((current) => ({ ...current, [label]: value }));
  };

  const handleApplyFilters = () => {
    setAppliedFilters({ ...draftFilters });
    setDashboardNotice({ type: 'success', message: 'Listing filters applied.' });
  };

  const handleResetFilters = () => {
    const defaults = createDefaultFilters();
    setDraftFilters(defaults);
    setAppliedFilters(defaults);
    setSearchTerm('');
    setDashboardNotice({ type: 'success', message: 'Filters reset.' });
  };

  const visibleProducts = useMemo(() => {
    const q = (searchTerm || '').trim().toLowerCase();
    let filtered = products.filter((product) => {
      const display = getProductDisplayFields(product);
      return !q || [display.title, display.subtitle, display.seller, ...display.categories]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });

    const referenceFilters = [
      ['Brand', 'brand_id', false],
      ['Type', 'type_id', false],
      ['Category', 'categories', true],
      ['Subcategory', 'subcategories', true],
      ['Variant', 'variants', true],
      ['Variant Option', 'variant_options', true],
    ];

    referenceFilters.forEach(([label, field, isMultiple]) => {
      const selectedValue = appliedFilters[label];
      if (selectedValue !== FILTER_DEFAULTS[label]) {
        filtered = filtered.filter((product) => {
          const values = isMultiple
            ? getReferenceLabels(product[field])
            : [getReferenceLabel(product[field], '')];
          return values.includes(selectedValue);
        });
      }
    });

    const condition = appliedFilters.Condition;
    if (condition !== FILTER_DEFAULTS.Condition) {
      filtered = filtered.filter((product) => getProductCondition(product) === condition);
    }

    const priceRange = appliedFilters['Price Range'];
    if (priceRange !== 'Any Price') {
      filtered = filtered.filter((product) => {
        const price = getProductDisplayFields(product).effectivePrice;
        if (priceRange === '৳0 - ৳1,000') return price <= 1000;
        if (priceRange === '৳1,000 - ৳2,000') return price >= 1000 && price <= 2000;
        return price >= 2000;
      });
    }

    const status = appliedFilters.Status;
    if (status !== FILTER_DEFAULTS.Status) {
      filtered = filtered.filter((product) => (
        status === 'Active' ? Number(product.status) === 1 : Number(product.status) !== 1
      ));
    }

    return [...filtered].sort((left, right) => (
      new Date(right.createdAt || right.posted_datetime || 0) - new Date(left.createdAt || left.posted_datetime || 0)
    ));
  }, [products, searchTerm, appliedFilters]);

  const [selectedCategory, setSelectedCategory] = useState('All Categories');

  const allDynamicCategories = useMemo(() => {
    const categoryMap = new Map();

    products.forEach((product) => {
      const display = getProductDisplayFields(product);
      const catLabels = display.categories || [];
      const image = display.coverImage || null;
      const isAvailable = Number(product.status) === 1;

      catLabels.forEach((label) => {
        if (!label) return;
        if (!categoryMap.has(label)) {
          categoryMap.set(label, {
            id: label,
            label,
            image,
            count: isAvailable ? 1 : 0,
          });
        } else {
          const catObj = categoryMap.get(label);
          if (isAvailable) catObj.count += 1;
          if (!catObj.image && image) catObj.image = image;
        }
      });
    });

    return Array.from(categoryMap.values());
  }, [products]);

  const dashboardCategories = useMemo(() => {
    const topCats = allDynamicCategories.slice(0, 4);
    return [
      ...topCats,
      { id: 'all-categories', label: 'All Categories', image: null, count: allDynamicCategories.length }
    ];
  }, [allDynamicCategories]);

  const recentlyAddedProducts = useMemo(() => {
    let activeProducts = products.filter((product) => Number(product.status) === 1);

    if (selectedCategory !== 'All Categories' && selectedCategory !== 'Show All Products') {
      activeProducts = activeProducts.filter((product) => {
        const display = getProductDisplayFields(product);
        return display.categories.includes(selectedCategory);
      });
    }

    return [...activeProducts]
      .sort((left, right) => new Date(right.createdAt || right.posted_datetime || 0) - new Date(left.createdAt || left.posted_datetime || 0));
  }, [products, selectedCategory]);

  const topRatedSellerProducts = useMemo(() => {
    let activeProducts = products.filter((product) => Number(product.status) === 1);

    if (selectedCategory !== 'All Categories' && selectedCategory !== 'Show All Products') {
      activeProducts = activeProducts.filter((product) => {
        const display = getProductDisplayFields(product);
        return display.categories.includes(selectedCategory);
      });
    }

    const getSellerRating = (p) => Number(p.seller_rating || p.user_id?.seller_rating || p.user_id?.rating || p.averageRating || p.rating || 0);
    const getSellerReviewCount = (p) => Number(p.seller_review_count || p.user_id?.seller_review_count || p.user_id?.review_count || p.review_count || 0);

    return [...activeProducts].sort((left, right) => {
      const ratingDiff = getSellerRating(right) - getSellerRating(left);
      if (ratingDiff !== 0) return ratingDiff;

      const countDiff = getSellerReviewCount(right) - getSellerReviewCount(left);
      if (countDiff !== 0) return countDiff;

      return new Date(right.createdAt || right.posted_datetime || 0) - new Date(left.createdAt || left.posted_datetime || 0);
    });
  }, [products, selectedCategory]);

  const allRecentlyAddedProducts = useMemo(() => {
    const activeProducts = products.filter((product) => Number(product.status) === 1);
    return [...activeProducts].sort(
      (left, right) => new Date(right.createdAt || right.posted_datetime || 0) - new Date(left.createdAt || left.posted_datetime || 0)
    );
  }, [products]);

  const topRatedSellerGroups = useMemo(() => {
    const activeProducts = products.filter((product) => Number(product.status) === 1);

    const getSellerRating = (p) => Number(p.seller_rating || p.user_id?.seller_rating || p.user_id?.rating || p.averageRating || p.rating || 0);
    const getSellerReviewCount = (p) => Number(p.seller_review_count || p.user_id?.seller_review_count || p.user_id?.review_count || p.review_count || 0);
    const getSellerName = (p) => {
      if (typeof p.user_id === 'object' && p.user_id) {
        return p.user_id.fullName || p.user_id.username || p.user_id.name || p.seller_name || 'Verified Seller';
      }
      return p.seller_name || 'Verified Seller';
    };
    const getSellerId = (p) => String(p.user_id?._id || p.user_id || p.seller_id || getSellerName(p));

    const groupMap = new Map();

    activeProducts.forEach((p) => {
      const sId = getSellerId(p);
      if (!groupMap.has(sId)) {
        groupMap.set(sId, {
          sellerId: sId,
          sellerName: getSellerName(p),
          rating: getSellerRating(p),
          reviewCount: getSellerReviewCount(p),
          products: [p],
        });
      } else {
        const group = groupMap.get(sId);
        group.products.push(p);
        const pRating = getSellerRating(p);
        if (pRating > group.rating) group.rating = pRating;
        const pCount = getSellerReviewCount(p);
        if (pCount > group.reviewCount) group.reviewCount = pCount;
      }
    });

    const groups = Array.from(groupMap.values());

    groups.sort((left, right) => {
      const ratingDiff = right.rating - left.rating;
      if (ratingDiff !== 0) return ratingDiff;

      const countDiff = right.reviewCount - left.reviewCount;
      if (countDiff !== 0) return countDiff;

      return left.sellerName.localeCompare(right.sellerName);
    });

    groups.forEach((group) => {
      group.products.sort(
        (left, right) => new Date(right.createdAt || right.posted_datetime || 0) - new Date(left.createdAt || left.posted_datetime || 0)
      );
    });

    return groups;
  }, [products]);

  useEffect(() => {
    const handleDocumentClick = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsProfileMenuOpen(false);
    };

    document.addEventListener('mousedown', handleDocumentClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const handleNavClick = (tabId) => {
    if (tabId === 'seller-dashboard') {
      if (isSeller) {
        localStorage.setItem('resellia_active_workspace', 'seller');
        navigate('/seller');
      } else {
        handleBecomeSellerClick();
      }
      return;
    }
    const pathMap = {
      cart: '/buyer/cart',
      wishlist: '/buyer/wishlist',
      profile: '/buyer/profile',
      orders: '/buyer/orders',
      browse: '/buyer/browse',
      categories: '/buyer/categories',
      'recently-added': '/buyer/recently-added',
      'top-rated-sellers': '/buyer/top-rated-sellers',
      settings: '/buyer/settings',
      help: '/buyer/help',
      dashboard: '/buyer',
    };
    const targetPath = pathMap[tabId] || '/buyer';
    setActiveTab(tabId);
    if (location.pathname !== targetPath) {
      navigate(targetPath);
    }
  };

  return (
    <div className={`buyer-dashboard-shell dashboard-theme-${dashboardTheme}`}>
      <aside className={`buyer-sidebar ${isSidebarOpen ? 'open' : 'closed'}`}>
        <div>
          <div className="brand-row buyer-brand-row">
            <LogoIcon />
            <div>
              <span className="brand-name">ReSellia</span>
              <small>Buy. Sell. Shine.</small>
            </div>
          </div>

          {isSeller ? (
            <button
              type="button"
              className="buyer-view-selector"
              onClick={() => handleNavClick('seller-dashboard')}
              aria-label="Switch to Seller View"
            >
              <span className="buyer-view-selector-icon" aria-hidden="true">B</span>
              <span className="buyer-view-selector-copy">
                <small>{t('currentWorkspace') || 'Current workspace'}</small>
                <strong>{t('buyerView') || 'Buyer View'}</strong>
              </span>
              <span className="buyer-view-selector-chevron" aria-hidden="true">›</span>
            </button>
          ) : (
            <div className="buyer-view-selector buyer-view-selector--static" aria-label="Current workspace: Buyer View">
              <span className="buyer-view-selector-icon" aria-hidden="true">B</span>
              <span className="buyer-view-selector-copy">
                <small>{t('currentWorkspace') || 'Current workspace'}</small>
                <strong>{t('buyerView') || 'Buyer View'}</strong>
              </span>
            </div>
          )}

          <div className="buyer-sidebar-section-label">{t('main') || 'Main'}</div>
          <nav className="sidebar-nav">
            {computedSidebarItems.map((item) => {
              const isActive = activeTab === item.id;
              const keyMap = {
                'browse': 'browseProducts',
                'history': 'activityHistory',
                'orders': 'myOrders',
                'help': 'helpCenter'
              };
              const labelKey = keyMap[item.id] || item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-link ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavClick(item.id)}
                >
                  <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                  <span>{t(labelKey) || item.label}</span>
                  {item.count ? <strong>{item.count}</strong> : null}
                </button>
              );
            })}
          </nav>
        </div>

        {!isSeller && (
          <div className="seller-card">
            <div className="seller-crest">♛</div>
            <h3>{t('becomeSeller') || 'Become a Seller'}</h3>
            <p>{t('joinSellers') || 'Join thousands of sellers and grow your business with ReSellia.'}</p>
            <button type="button" onClick={handleBecomeSellerClick}>{t('getStarted') || 'Get Started'} &rarr;</button>
          </div>
        )}
      </aside>

      <main className={`buyer-main ${isSidebarOpen ? '' : 'full-width'}`}>
        <header className="buyer-navbar">
          <label className="searchbar">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input
              type="text"
              placeholder="Search listings, jewelry, brands or sellers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </label>

          <div className="topbar-actions">
            <button
              type="button"
              className="buyer-theme-toggle"
              aria-label={`Switch to ${dashboardTheme === 'dark' ? 'light' : 'dark'} theme`}
              aria-pressed={dashboardTheme === 'light'}
              onClick={() => setDashboardTheme((theme) => theme === 'dark' ? 'light' : 'dark')}
              title={`Switch to ${dashboardTheme === 'dark' ? 'light' : 'dark'} theme`}
            >
              <span aria-hidden="true">{dashboardTheme === 'dark' ? '☾' : '☀'}</span>
              <i aria-hidden="true" />
            </button>
            <NotificationCenter theme={dashboardTheme} />

            <div className="profile-menu-wrap" ref={profileMenuRef}>
              <button
                type="button"
                className="profile-pill"
                onClick={() => setIsProfileMenuOpen((value) => !value)}
                aria-haspopup="menu"
                aria-expanded={isProfileMenuOpen}
              >
                <div className="profile-avatar" style={{ overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {userAvatarUrl ? (
                    <img
                      src={userAvatarUrl}
                      alt={displayName}
                      style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }}
                    />
                  ) : (
                    avatarLetter
                  )}
                </div>
                <div className="profile-text">
                  <span>{displayName}</span>
                  <small>{displayRole}</small>
                </div>
                <span aria-hidden="true">⌄</span>
              </button>

              {isProfileMenuOpen ? (
                <div className="profile-dropdown" role="menu" aria-label="Profile menu">
                  <button type="button" className="menu-btn" onClick={() => handleNavClick('profile')}>
                    <span className="menu-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                    </span>
                    <span>{t('myProfile') || 'My Profile'}</span>
                  </button>
                  <button type="button" className="menu-btn" onClick={() => handleNavClick('orders')}>
                    <span className="menu-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                        <line x1="3" y1="6" x2="21" y2="6" />
                        <path d="M16 10a4 4 0 0 1-8 0" />
                      </svg>
                    </span>
                    <span>{t('myOrders') || 'My Orders'}</span>
                  </button>

                  <div className="menu-divider" />
                  <button type="button" className="menu-btn logout-btn" onClick={handleLogout}>
                    <span className="menu-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                    </span>
                    <span>{t('logout') || 'Logout'}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {activeTab === 'profile' ? (
          <Profile />
        ) : activeTab === 'wishlist' ? (
          <WishlistSection
            products={products}
            wishlist={wishlist}
            wishlistLoading={commerceLoading}
            addToCart={addToCart}
            removeFromWishlist={removeFromWishlist}
            onFavorite={handleFavorite}
            wishlistPendingIds={wishlistPendingIds}
          />
        ) : activeTab === 'cart' ? (
          <CartSection
            cart={cart}
            cartLoading={commerceLoading}
            updateCartItemQty={updateCartItemQty}
            removeFromCart={removeFromCart}
            refresh={refresh}
          />
        ) : activeTab === 'orders' ? (
          <BuyerOrdersSection
            orders={buyerOrders}
            loading={buyerOrdersLoading}
            error={buyerOrdersError}
            onRefresh={loadBuyerOrders}
            onExplore={() => {
              setActiveTab('dashboard');
              navigate('/dashboard');
            }}
          />
        ) : activeTab === 'settings' ? (
          <div className="buyer-orders-wrap">
            <div className="buyer-orders-head">
              <div>
                <h2 className="buyer-orders-title">{t('settings') || 'Settings'}</h2>
                <p className="buyer-orders-sub">{t('managePreferences') || 'Manage your preferences.'}</p>
              </div>
            </div>
            <div style={{ maxWidth: '800px', margin: '20px' }}>
              <LanguageCurrencySettings isUserMode={true} />
            </div>
          </div>
        ) : activeTab === 'help' ? (
          <div className="sd-section-wrap">
            <div className="sd-panel-hd">
              <div>
                <h2 className="sd-section-title">Help Center & Support</h2>
                <p className="sd-section-sub">Got questions about managing your account or shopping on ReSellia? We're here to help.</p>
              </div>
            </div>

            <div className="sd-categories-grid">
              <div className="sd-panel">
                <h3> Frequently Asked Questions</h3>
                <ul className="sd-help-list">
                  <li>How do I create a new product listing?</li>
                  <li>How long does payout processing take?</li>
                  <li>How do I manage my inventory status?</li>
                </ul>
              </div>
              <div className="sd-panel">
                <h3> Contact Support</h3>
                <p className="sd-text-muted">Email support: support@resellia.com</p>
                <p className="sd-text-muted">Hotline: +880 1700-000000</p>
              </div>
            </div>
          </div>
        ) : activeTab === 'categories' ? (
          <div className="buyer-categories-page-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div className="buyer-page-head">
              <div>
                <h1 className="buyer-page-title">{t('allCategories') || 'All Categories'}</h1>
                <p className="buyer-page-sub">Explore all jewelry categories and collections available from our verified sellers.</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <button
                  type="button"
                  onClick={() => handleNavClick('dashboard')}
                  style={{
                    background: 'transparent',
                    border: '1px solid #c8953f',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    color: '#c8953f',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s'
                  }}
                >
                  &larr; Back to Dashboard
                </button>
                <div className="buyer-breadcrumb">Home / Categories</div>
              </div>
            </div>

            <div className="category-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '20px' }}>
              {allDynamicCategories.map((category) => (
                <div
                  key={category.id}
                  className={`category-tile ${selectedCategory === category.label ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedCategory((prev) => prev === category.label ? 'All Categories' : category.label);
                  }}
                  style={{
                    cursor: 'pointer',
                    background: 'var(--buyer-surface, #141822)',
                    border: selectedCategory === category.label ? '2px solid #c8953f' : '1px solid var(--buyer-border, #1e2430)',
                    boxShadow: selectedCategory === category.label ? '0 0 12px rgba(200, 149, 63, 0.4)' : undefined,
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '12px',
                    transition: 'all 0.2s'
                  }}
                >
                  {category.image ? (
                    <img src={category.image} alt={category.label} style={{ width: '100%', height: '140px', objectFit: 'cover', borderRadius: '8px' }} />
                  ) : (
                    <div className="category-all-icon" style={{ height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '32px' }}>▦</div>
                  )}
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, textAlign: 'center' }}>{category.label}</h3>
                  <span style={{ fontSize: '13px', opacity: 0.8, color: '#c8953f' }}>
                    {category.count} product{category.count === 1 ? '' : 's'} available
                  </span>
                </div>
              ))}
            </div>

            {selectedCategory === 'All Categories' ? (
              <div style={{ textAlign: 'center', padding: '16px 0 24px 0', borderTop: '1px solid var(--buyer-border, #1e2430)', marginTop: '8px' }}>
                <p style={{ color: 'var(--buyer-muted, #94a3b8)', marginBottom: '14px', fontSize: '14px' }}>
                  Click any category above to view its products, or
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('Show All Products')}
                  style={{
                    background: 'transparent',
                    border: '1px solid #c8953f',
                    color: '#c8953f',
                    padding: '8px 22px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '14px',
                    transition: 'all 0.2s'
                  }}
                >
                  Show All Products
                </button>
              </div>
            ) : (
              <section className="content-section" style={{ marginTop: '12px' }}>
                <div className="section-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>
                      {selectedCategory === 'Show All Products'
                        ? (t('allProducts') || 'All Available Products')
                        : `${selectedCategory} (${recentlyAddedProducts.length})`}
                    </h2>
                    {selectedCategory !== 'Show All Products' && (
                      <span className="section-note" style={{ color: '#c8953f', fontWeight: 600, fontSize: '14px', marginTop: '4px', display: 'inline-block' }}>
                        Showing products in: {selectedCategory}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setSelectedCategory('All Categories')}
                    style={{
                      background: 'none',
                      border: '1px solid #c8953f',
                      borderRadius: '6px',
                      padding: '6px 14px',
                      color: '#c8953f',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    &larr; Reset / View Only Categories
                  </button>
                </div>

                <div className="listing-strip">
                  {productsLoading ? (
                    <p>{t('loadingProducts') || 'Loading products...'}</p>
                  ) : productsError ? (
                    <p>{productsError}</p>
                  ) : recentlyAddedProducts.length === 0 ? (
                    <p style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px 0', color: 'var(--buyer-muted)' }}>
                      No products found in "{selectedCategory}".
                    </p>
                  ) : (
                    recentlyAddedProducts.map((product) => (
                      <ProductCard
                        key={product._id}
                        product={product}
                        onFavorite={handleFavorite}
                        isFavorite={wishlistItemsByProductId.has(String(product._id))}
                        favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                      />
                    ))
                  )}
                </div>
              </section>
            )}
          </div>
        ) : activeTab === 'recently-added' ? (
          <div className="buyer-categories-page-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div className="buyer-page-head">
              <div>
                <h1 className="buyer-page-title">{t('recentlyAdded') || 'Recently Added Products'}</h1>
                <p className="buyer-page-sub">Browse all available jewelry products sorted by creation date, newest first.</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <button
                  type="button"
                  onClick={() => handleNavClick('dashboard')}
                  style={{
                    background: 'transparent',
                    border: '1px solid #c8953f',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    color: '#c8953f',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s'
                  }}
                >
                  &larr; Back to Dashboard
                </button>
                <div className="buyer-breadcrumb">Home / Recently Added</div>
              </div>
            </div>

            <section className="content-section">
              <div className="listing-strip">
                {productsLoading ? (
                  <p>{t('loadingProducts') || 'Loading products...'}</p>
                ) : productsError ? (
                  <p>{productsError}</p>
                ) : allRecentlyAddedProducts.length === 0 ? (
                  <p style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px 0', color: 'var(--buyer-muted)' }}>
                    No recently added products available.
                  </p>
                ) : (
                  allRecentlyAddedProducts.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      onFavorite={handleFavorite}
                      isFavorite={wishlistItemsByProductId.has(String(product._id))}
                      favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                    />
                  ))
                )}
              </div>
            </section>
          </div>
        ) : activeTab === 'top-rated-sellers' ? (
          <div className="buyer-categories-page-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div className="buyer-page-head">
              <div>
                <h1 className="buyer-page-title">{t('topRatedSellersProducts') || "Top-Rated Sellers' Products"}</h1>
                <p className="buyer-page-sub">Explore available jewelry products from our highest-rated sellers, organized by seller.</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <button
                  type="button"
                  onClick={() => handleNavClick('dashboard')}
                  style={{
                    background: 'transparent',
                    border: '1px solid #c8953f',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    color: '#c8953f',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s'
                  }}
                >
                  &larr; Back to Dashboard
                </button>
                <div className="buyer-breadcrumb">Home / Top-Rated Sellers</div>
              </div>
            </div>

            {productsLoading ? (
              <p>{t('loadingProducts') || 'Loading products...'}</p>
            ) : productsError ? (
              <p>{productsError}</p>
            ) : topRatedSellerGroups.length === 0 ? (
              <p style={{ textAlign: 'center', padding: '40px 0', color: 'var(--buyer-muted)' }}>
                No seller products available.
              </p>
            ) : (
              topRatedSellerGroups.map((group) => (
                <div
                  key={group.sellerId}
                  style={{
                    background: 'var(--buyer-surface, #141822)',
                    border: '1px solid var(--buyer-border, #1e2430)',
                    borderRadius: '12px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--buyer-border, #1e2430)', paddingBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          background: '#c8953f',
                          color: '#0d1117',
                          fontWeight: 700,
                          fontSize: '18px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        {getAvatarLetter(group.sellerName)}
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>{group.sellerName}</h3>
                        <span style={{ fontSize: '13px', color: '#c8953f', fontWeight: 600 }}>
                          ★ {group.rating > 0 ? group.rating.toFixed(1) : 'Unrated'}
                          {group.reviewCount > 0 ? ` (${group.reviewCount} review${group.reviewCount === 1 ? '' : 's'})` : ''}
                        </span>
                      </div>
                    </div>
                    <span style={{ fontSize: '13px', opacity: 0.8, color: 'var(--buyer-muted)' }}>
                      {group.products.length} item{group.products.length === 1 ? '' : 's'} available
                    </span>
                  </div>

                  <div className="listing-strip">
                    {group.products.map((product) => (
                      <ProductCard
                        key={product._id}
                        product={product}
                        onFavorite={handleFavorite}
                        isFavorite={wishlistItemsByProductId.has(String(product._id))}
                        favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'browse' ? (
          <div className="buyer-orders-wrap">
            <div className="buyer-orders-head">
              <div>
                <h2 className="buyer-orders-title">{t('browseProducts') || 'Browse Products'} ({visibleProducts.length})</h2>
                <p className="buyer-orders-sub">{t('exploreActive') || 'Explore active jewelry products from real sellers.'}</p>
              </div>
            </div>

            <section className="content-section filter-row">
              <div className="filter-box">
                <button type="button" className="filter-toggle" onClick={() => setIsFilterOpen((value) => !value)}>
                  <span>⚙️</span>
                  Filter Listings
                  <strong>{isFilterOpen ? '⌃' : '⌄'}</strong>
                </button>
                {isFilterOpen ? (
                  <div className="filter-panel">
                    <h3>⚙️ {t('filters') || 'Filters'}</h3>
                    <div className="filter-grid">
                      {filterFields.map((field) => (
                        <label key={field.label}>
                          <span>{t(getFilterKey(field.label)) || field.label}</span>
                          <select value={draftFilters[field.label]} onChange={(event) => handleFilterChange(field.label, event.target.value)}>
                            {field.options.map((option) => (
                              <option key={option} value={option}>{formatFilterOption(option)}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <div className="filter-divider" />
                    <div className="filter-actions">
                      <button type="button" className="filter-reset" onClick={handleResetFilters}>{t('clearAll') || 'Reset'}</button>
                      <button type="button" className="filter-apply" onClick={handleApplyFilters}>{t('applyFilters') || 'Apply Filters'}</button>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            <section className="content-section">
              <div className="listing-strip">
                {productsLoading ? (
                  <p>{t('loadingProducts') || 'Loading products...'}</p>
                ) : productsError ? (
                  <p>{productsError}</p>
                ) : visibleProducts.length === 0 ? (
                  <p style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px 0', color: 'var(--buyer-muted)' }}>
                    {t('noProductsMatch') || 'No products match your search or filters.'}
                  </p>
                ) : (
                  visibleProducts.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      onFavorite={handleFavorite}
                      isFavorite={wishlistItemsByProductId.has(String(product._id))}
                      favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                    />
                  ))
                )}
              </div>
            </section>
          </div>
        ) : (
          <>
            <section className="hero-banner">
              <div className="hero-copy">
                <p className="hero-kicker">{t('welcome') || 'WELCOME BACK'}, {displayName.toUpperCase()}!</p>
                <h1>
                  {t('discoverTraditional') || 'Discover Traditional Jewelry,'}
                  <span>{t('timelessBeauty') || 'Timeless Beauty'}</span>
                </h1>
                <p>{t('browseTraditional') || 'Browse traditional and local jewelry using the photos and details provided by each seller.'}</p>
                <button type="button" className="hero-cta" onClick={() => handleNavClick('browse')}>{t('exploreMarketplace') || 'Explore Marketplace'} &rarr;</button>
                <div className="hero-dots" aria-hidden="true">
                  <span className="active" />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
              <div className="hero-visual">
                <img src="https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?w=1200&q=80" alt="Traditional Bangladeshi jewelry showcase" />
              </div>
            </section>

            <section className="content-section">
              <div className="section-head">
                <h2>{t('recommendedForYou') || 'Recommended For You'}</h2>
                <span className="section-note">
                  {recommendationsPersonalized
                    ? (t('recommendationsPersonalized') || 'Based on your purchases, browsing, and cart activity')
                    : (t('popularRecommendations') || 'Popular with buyers')}
                </span>
              </div>
              <div className="listing-strip">
                {recommendationsLoading ? (
                  <p>{t('loadingProducts') || 'Loading recommendations...'}</p>
                ) : recommendationsError ? (
                  <p role="alert">{recommendationsError}</p>
                ) : recommendations.length ? (
                  recommendations.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      showCondition
                      onFavorite={handleFavorite}
                      isFavorite={wishlistItemsByProductId.has(String(product._id))}
                      favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                    />
                  ))
                ) : (
                  <p>{t('noRecommendations') || 'No recommendations are available right now.'}</p>
                )}
              </div>
            </section>

            {/* 1. Shop by Category */}
            <section className="content-section">
              <div className="section-head">
                <h2>{t('shopByCategory') || 'Shop by Category'}</h2>
                {selectedCategory !== 'All Categories' && (
                  <span className="section-note" style={{ color: '#c8953f', fontWeight: 600 }}>
                    Filtering by: {selectedCategory}
                  </span>
                )}
                <button type="button" className="text-link" onClick={() => handleNavClick('categories')}>{t('viewAllCategories') || 'View All Categories'} &rarr;</button>
              </div>
              <div className="category-grid">
                {dashboardCategories.map((category) => (
                  <SmallCategoryCard
                    key={category.id}
                    category={category}
                    isSelected={selectedCategory === category.label}
                    onClick={() => {
                      if (category.label === 'All Categories') {
                        handleNavClick('categories');
                      } else {
                        setSelectedCategory((prev) => prev === category.label ? 'All Categories' : category.label);
                      }
                    }}
                  />
                ))}
              </div>
            </section>

            {/* 2. Recently Added */}
            <section className="content-section">
              <div className="section-head">
                <h2>{t('recentlyAdded') || 'Recently Added'}</h2>
                <button type="button" className="text-link" onClick={() => handleNavClick('recently-added')}>{t('viewAll') || 'View All'} &rarr;</button>
              </div>
              <div className="listing-strip">
                {productsLoading ? (
                  <p>{t('loadingProducts') || 'Loading products...'}</p>
                ) : productsError ? (
                  <p>{productsError}</p>
                ) : recentlyAddedProducts.length > 0 ? (
                  recentlyAddedProducts.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      onFavorite={handleFavorite}
                      isFavorite={wishlistItemsByProductId.has(String(product._id))}
                      favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                    />
                  ))
                ) : (
                  <p style={{ opacity: 0.6, padding: '16px 0' }}>No recently added products available.</p>
                )}
              </div>
            </section>

            {/* 3. Top-Rated Sellers' Products */}
            <section className="content-section">
              <div className="section-head">
                <h2>{t('topRatedSellersProducts') || "Top-Rated Sellers' Products"}</h2>
                <button type="button" className="text-link" onClick={() => handleNavClick('top-rated-sellers')}>{t('viewAll') || 'View All'} &rarr;</button>
              </div>
              <div className="listing-strip">
                {productsLoading ? (
                  <p>{t('loadingProducts') || 'Loading products...'}</p>
                ) : productsError ? (
                  <p>{productsError}</p>
                ) : topRatedSellerProducts.length > 0 ? (
                  topRatedSellerProducts.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      onFavorite={handleFavorite}
                      isFavorite={wishlistItemsByProductId.has(String(product._id))}
                      favoriteDisabled={wishlistPendingIds.has(String(product._id))}
                    />
                  ))
                ) : (
                  <p style={{ opacity: 0.6, padding: '16px 0' }}>No seller products available.</p>
                )}
              </div>
            </section>

          </>
        )}
      </main>

      {dashboardNotice ? (
        <div className={`buyer-dashboard-toast is-${dashboardNotice.type}`} role="status" aria-live="polite">
          {dashboardNotice.message}
        </div>
      ) : null}

      {isConditionsModalOpen && (
        <div className="conditions-modal-overlay">
          <div className={`conditions-modal conditions-modal--${sellerVerificationStep}`}>
            <div className="seller-verification-header">
              <h2>{sellerVerificationStep === 'guidelines' ? (t('sellerGuidelines') || 'Seller Guidelines & Terms') : (t('verifyEmail') || 'Verify Your Email')}</h2>
              <button type="button" className="conditions-modal-close" onClick={closeSellerModal} disabled={sendingSellerCode || verifyingSellerCode}>
                <span aria-hidden="true">×</span>
                <span className="sr-only">Close</span>
              </button>
            </div>
            {sellerVerificationStep === 'guidelines' ? (
              <>
                <div className="conditions-modal-body">
                  {loadingConditions ? (
                    <p style={{ textAlign: 'center', color: 'var(--buyer-muted)' }}>Loading conditions...</p>
                  ) : (
                    <>
                      <p className="conditions-intro">
                        To register as a seller and list premium items on ReSellia, review and agree to the guidelines set by the administration.
                      </p>
                      <div className="conditions-list">
                        {conditions.map((condition, idx) => (
                          <div key={idx} className="condition-item">
                            <div className="condition-num">{idx + 1}</div>
                            <div className="condition-text">{condition}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <div className="conditions-modal-footer">
                  <div className="seller-email-notice">
                    <span className="seller-email-icon"><EmailOutlineIcon /></span>
                    <div>
                      <strong>Email verification required</strong>
                      <span>We will send a 2-digit code to {user?.email || 'your account email'}.</span>
                    </div>
                  </div>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={agreedToConditions}
                      onChange={(e) => {
                        setAgreedToConditions(e.target.checked);
                        setSubmitError('');
                      }}
                      disabled={loadingConditions || sendingSellerCode}
                    />
                    <span>I have read, understood, and agree to all terms, guidelines, and commission rates.</span>
                  </label>
                  {submitError && <p className="seller-verification-error">⚠ {submitError}</p>}
                  <button
                    type="button"
                    className="btn-agree-submit"
                    disabled={!agreedToConditions || sendingSellerCode || loadingConditions}
                    onClick={handleSendSellerCode}
                  >
                    {sendingSellerCode ? 'Sending Code...' : 'Accept & Send Verification Code'}
                  </button>
                </div>
              </>
            ) : (
              <div className="conditions-modal-footer seller-code-panel">
                <div className="seller-code-icon"><EmailOutlineIcon /></div>
                <p className="seller-code-copy">
                  Enter the 2-digit code sent to <strong>{maskedSellerEmail || user?.email}</strong>. The code expires in 10 minutes.
                </p>
                {sellerCodeMessage && <p className="seller-verification-success">{sellerCodeMessage}</p>}
                <label htmlFor="seller-code" className="seller-code-label">Verification Code</label>
                <input
                  id="seller-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="seller-code-input"
                  placeholder="00"
                  value={sellerCode}
                  onChange={(e) => {
                    setSellerCode(e.target.value.replace(/\D/g, '').slice(0, 2));
                    setSubmitError('');
                  }}
                  maxLength={2}
                  autoFocus
                  disabled={verifyingSellerCode}
                />
                {submitError && <p className="seller-verification-error">⚠ {submitError}</p>}
                <button
                  type="button"
                  className="seller-resend-code"
                  onClick={handleSendSellerCode}
                  disabled={sendingSellerCode || verifyingSellerCode}
                >
                  {sendingSellerCode ? 'Sending...' : 'Resend code'}
                </button>
                <button
                  type="button"
                  className="btn-agree-submit"
                  disabled={sellerCode.length !== 2 || verifyingSellerCode}
                  onClick={handleVerifySellerCode}
                >
                  {verifyingSellerCode ? 'Verifying...' : 'Verify & Open Seller Dashboard'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function LogoIcon() {
  return (
    <svg className="buyer-logo-icon" width="26" height="26" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 30,10 30,22 16,30 2,22 2,10" fill="url(#buyerLogoGradient)" />
      <defs>
        <linearGradient id="buyerLogoGradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f2d49a" />
          <stop offset="100%" stopColor="#9a6b2c" />
        </linearGradient>
      </defs>
      <polygon points="16,8 24,13 24,21 16,26 8,21 8,13" fill="rgba(255,255,255,0.25)" />
    </svg>
  );
}

function EmailOutlineIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6.75h16v10.5H4V6.75Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m4.75 7.5 7.25 5 7.25-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function NotificationIcon() {
  return (
    <svg className="notification-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 21h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function BuyerOrdersSection({ orders, loading, error, onRefresh, onExplore }) {
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const [reviewModal, setReviewModal] = useState({ isOpen: false, orderId: null, productId: null, title: '', image: '', price: 0, isEdit: false });
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [subRatings, setSubRatings] = useState({ quality: 5, value: 5, shipping: 5, seller: 5 });
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState(null);

  const openReviewModal = (orderId, productId, title, image, price, existingReview = null) => {
    setReviewModal({ isOpen: true, orderId, productId, title, image, price, isEdit: !!existingReview });
    setReviewRating(existingReview?.rating || 5);
    setReviewComment(existingReview?.comment || '');
    setSubRatings(existingReview?.subRatings || { quality: 5, value: 5, shipping: 5, seller: 5 });
    setReviewMessage(null);
  };

  const closeReviewModal = () => {
    setReviewModal({ isOpen: false, orderId: null, productId: null, title: '', image: '', price: 0, isEdit: false });
  };

  const handleDownloadInvoice = async (order) => {
    try {
      const token = localStorage.getItem('resellia_token');
      const res = await fetch(`/api/orders/${order._id}/invoice`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.message || 'Order Confirmation PDF is not available until the seller confirms the order.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Invoice_${order.invoice_no}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      console.error('Failed to download invoice:', err);
      alert('Could not download invoice PDF.');
    }
  };

  const handleDownloadCancellationPDF = async (order) => {
    try {
      const token = localStorage.getItem('resellia_token');
      const res = await fetch(`/api/orders/${order._id}/cancellation-pdf`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.message || 'Cancellation notice PDF is not available.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Cancellation_${order.invoice_no}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      console.error('Failed to download cancellation PDF:', err);
      alert('Could not download cancellation PDF.');
    }
  };

  const handleDownloadRefundPDF = async (order) => {
    try {
      const token = localStorage.getItem('resellia_token');
      const res = await fetch(`/api/orders/${order._id}/refund-pdf`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.message || 'Refund confirmation PDF is only available after refund is completed.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Refund_${order.invoice_no}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      console.error('Failed to download refund PDF:', err);
      alert('Could not download refund PDF.');
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    setReviewSubmitting(true);
    setReviewMessage(null);
    try {
      const token = localStorage.getItem('resellia_token');
      const response = await request(`/api/orders/${reviewModal.orderId}/items/${reviewModal.productId}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment, subRatings })
      });
      const res = await response.json();
      if (response.ok && (res.success || res.message === 'Review submitted successfully!' || res.message === 'Review updated successfully!')) {
        setReviewMessage({ type: 'success', text: res.message || 'Review saved successfully!' });
        setTimeout(closeReviewModal, 2000);
      } else {
        setReviewMessage({ type: 'error', text: res.message || 'Failed to submit review.' });
      }
    } catch (err) {
      setReviewMessage({ type: 'error', text: err.message || 'Network error. Please try again.' });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const toggleExpand = (id) => {
    setExpandedOrderId((prev) => (prev === id ? null : id));
  };

  const renderStatusBadge = (statusStr) => {
    const s = (statusStr || '').toLowerCase();
    if (s === 'delivered') {
      return (
        <span className="buyer-badge buyer-badge--delivered">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          Delivered
        </span>
      );
    }
    if (s === 'cancelled') {
      return (
        <span className="buyer-badge buyer-badge--cancelled">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
          Cancelled
        </span>
      );
    }
    if (s === 'shipped') {
      return (
        <span className="buyer-badge buyer-badge--shipped">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
          Shipped
        </span>
      );
    }
    if (s === 'processing') {
      return (
        <span className="buyer-badge buyer-badge--processing">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          Processing
        </span>
      );
    }
    if (s === 'confirmed') {
      return (
        <span className="buyer-badge buyer-badge--confirmed">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
          Confirmed
        </span>
      );
    }
    return (
      <span className="buyer-badge buyer-badge--pending">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        Pending
      </span>
    );
  };

  const formatDateLong = (dateInput) => {
    if (!dateInput) return 'N/A';
    return new Date(dateInput).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const formatDateShort = (dateInput) => {
    if (!dateInput) return 'N/A';
    return new Date(dateInput).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const totalPages = Math.ceil(orders.length / itemsPerPage) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const displayedOrders = orders.slice(startIndex, startIndex + itemsPerPage);

  return (
    <div className="buyer-orders-wrap">
      <div className="buyer-orders-head">
        <div>
          <h2 className="buyer-orders-title">My Orders ({orders.length})</h2>
          <p className="buyer-orders-sub">Track order fulfillment, shipment statuses, and purchase details.</p>
        </div>
        <button type="button" className="buyer-orders-refresh-btn" onClick={onRefresh} disabled={loading}>
          {loading ? 'Refreshing...' : '↻ Refresh Orders'}
        </button>
      </div>

      {loading ? (
        <div className="buyer-orders-loading">Loading your orders...</div>
      ) : error ? (
        <div className="buyer-orders-error">{error}</div>
      ) : orders.length === 0 ? (
        <div className="buyer-orders-empty">
          <div className="empty-icon">📦</div>
          <h3>No Orders Placed Yet</h3>
          <p>Explore our marketplace to discover traditional and local jewelry!</p>
          <button type="button" className="hero-cta" onClick={onExplore}>Explore Marketplace →</button>
        </div>
      ) : (
        <>
          <div className="buyer-orders-list">
            {displayedOrders.map((o) => {
              const status = o.order_status_id?.title || o.status || 'Pending';
              const items = o.items || [];
              const addr = o.shipping_address_id || {};
              const payment = o.payment_id || {};
              const isExpanded = expandedOrderId === o._id;
              const dateStr = formatDateLong(o.createdAt);
              const totalNum = Math.round(Number(o.total?.$numberDecimal || o.total || 0));
              const oSubtotal = Math.round(Number(o.subtotal?.$numberDecimal || o.subtotal || 0));
              const oShipping = Math.round(Number(o.shipping_cost?.$numberDecimal || o.shipping_cost || 0));
              const oTaxAmount = o.tax_amount !== undefined
                ? Math.round(Number(o.tax_amount?.$numberDecimal || o.tax_amount || 0))
                : Math.max(0, totalNum - oSubtotal - oShipping);

              const firstItem = items[0] || {};
              const firstProd = firstItem.product_id || {};
              const firstDisplay = getProductDisplayFields(firstProd);
              const coverImg = firstDisplay.coverImage || PRODUCT_IMAGE_PLACEHOLDER;
              const itemTitles = items.map((i) => getProductDisplayFields(i.product_id || {}).title || 'Product').filter(Boolean);
              const itemSummaryText = itemTitles.join(', ') || 'Product';

              const sLower = status.toLowerCase();
              let fulfillmentText = '';
              let fulfillmentIcon = null;

              if (sLower === 'delivered') {
                const dDate = formatDateShort(o.deliveredAt || o.updatedAt || o.createdAt);
                fulfillmentText = `Delivered on ${dDate}`;
                fulfillmentIcon = (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                );
              } else if (sLower === 'cancelled') {
                const cDate = formatDateShort(o.cancelledAt || o.updatedAt || o.createdAt);
                fulfillmentText = `Cancelled on ${cDate}`;
                fulfillmentIcon = (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
                );
              } else if (sLower === 'shipped') {
                const sDate = formatDateShort(o.shippedAt || o.updatedAt || o.createdAt);
                fulfillmentText = `Shipped on ${sDate}`;
                fulfillmentIcon = (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                );
              } else {
                const pDate = formatDateShort(o.createdAt);
                fulfillmentText = `${status} on ${pDate}`;
                fulfillmentIcon = (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                );
              }

              return (
                <div key={o._id} className={`buyer-order-card ${isExpanded ? 'is-expanded' : ''}`}>
                  <div className="buyer-order-card-main">
                    {/* Left Column: Product Thumbnail + Order Number + Date + Items */}
                    <div className="buyer-order-left">
                      <div className="buyer-order-thumb-wrap">
                        <img
                          src={coverImg}
                          alt={firstDisplay.title || 'Product Thumbnail'}
                          onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                        />
                      </div>
                      <div className="buyer-order-meta">
                        <span className="buyer-order-inv">#{o.invoice_no || String(o._id).slice(-6).toUpperCase()}</span>
                        <div className="buyer-order-date">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                            <line x1="16" y1="2" x2="16" y2="6"></line>
                            <line x1="8" y1="2" x2="8" y2="6"></line>
                            <line x1="3" y1="10" x2="21" y2="10"></line>
                          </svg>
                          <span>{dateStr}</span>
                        </div>
                        <div className="buyer-order-summary">
                          <span className="summary-count">{items.length} item{items.length === 1 ? '' : 's'}:</span>{' '}
                          <span className="summary-name">{itemSummaryText}</span>
                        </div>
                      </div>
                    </div>

                    {/* Middle Column: Status Badge + Total Amount + Fulfillment Subtitle */}
                    <div className="buyer-order-mid">
                      <div className="buyer-order-status-wrap">
                        {renderStatusBadge(status)}
                      </div>
                      <div className="buyer-order-total-block">
                        <span className="total-label">Total Amount</span>
                        <span className="total-value">৳{totalNum.toLocaleString()}</span>
                      </div>
                      <div className={`buyer-order-fulfillment ${sLower}`}>
                        {fulfillmentIcon}
                        <span>{fulfillmentText}</span>
                      </div>
                    </div>

                    {/* Right Column: View Details Button */}
                    <div className="buyer-order-right">
                      <button
                        type="button"
                        className="buyer-order-details-btn"
                        onClick={() => toggleExpand(o._id)}
                      >
                        <svg className="btn-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                          <circle cx="12" cy="12" r="3"></circle>
                        </svg>
                        <span>{isExpanded ? 'Hide Details' : 'View Details'}</span>
                        <svg className="btn-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points={isExpanded ? "18 15 12 9 6 15" : "9 18 15 12 9 6"}></polyline>
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Expanded Body Drawer */}
                  {isExpanded && (
                    <div className="buyer-order-expanded-body">
                      <div className="expanded-grid">
                        <div className="items-col">
                          <h4>Ordered Items</h4>
                          <div className="items-list">
                            {items.map((item, idx) => {
                              const prod = item.product_id || {};
                              const display = getProductDisplayFields(prod);
                              const itemPrice = Number(item.price?.$numberDecimal || item.price || 0);
                              const itemTotal = Number(item.total_price?.$numberDecimal || item.total_price || 0);
                              return (
                                <div key={item._id || idx} className="item-row">
                                  <img
                                    src={display.coverImage || PRODUCT_IMAGE_PLACEHOLDER}
                                    alt={display.title}
                                    onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                                  />
                                  <div className="item-meta">
                                    <span className="item-title">{display.title || 'Product'}</span>
                                    <span className="item-qty">৳{itemPrice.toLocaleString()}</span>
                                    {status.toLowerCase() === 'delivered' && !item.review && (
                                      <button
                                        type="button"
                                        className="buyer-review-btn"
                                        style={{ marginTop: '8px', padding: '6px 10px', fontSize: '12px', background: 'var(--buyer-surface)', border: '1px solid var(--buyer-border)', color: 'var(--buyer-text)', borderRadius: '4px', cursor: 'pointer', alignSelf: 'flex-start', width: 'fit-content', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openReviewModal(o._id, item.product_id?._id || item.product_id, display.title, display.coverImage, itemPrice);
                                        }}
                                      >
                                        <span style={{ color: 'var(--buyer-gold)' }}>★</span> Leave Review
                                      </button>
                                    )}
                                    {item.review && (
                                      <div style={{ marginTop: '8px', padding: '10px 14px', background: 'var(--buyer-surface)', border: '1px solid var(--buyer-border-strong)', borderRadius: '6px', fontSize: '13px', color: 'var(--buyer-muted)', position: 'relative' }}>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openReviewModal(o._id, item.product_id?._id || item.product_id, display.title, display.coverImage, itemPrice, item.review);
                                          }}
                                          style={{ position: 'absolute', top: '10px', right: '10px', background: 'transparent', border: 'none', color: 'var(--buyer-gold)', fontSize: '12px', cursor: 'pointer', padding: '4px 8px' }}
                                        >
                                          ✎ Edit
                                        </button>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                                          <div style={{ color: 'var(--buyer-gold)', fontSize: '14px', letterSpacing: '2px' }}>
                                            {'★'.repeat(item.review.rating)}{'☆'.repeat(5 - item.review.rating)}
                                          </div>
                                          <span style={{ color: '#fff', fontWeight: 600 }}>Your Review</span>
                                        </div>
                                        {item.review.comment && <div style={{ color: '#e0e4eb', fontStyle: 'italic', lineHeight: 1.4 }}>"{item.review.comment}"</div>}
                                      </div>
                                    )}
                                  </div>
                                  <span className="item-total">৳{itemTotal.toLocaleString()}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="info-col">
                          <div className="info-box">
                            <h4>📍 Delivery Address</h4>
                            <p className="info-bold">{addr.full_name || 'N/A'}</p>
                            <p>{addr.phone}</p>
                            <p>{addr.address_line_1}{addr.address_line_2 ? `, ${addr.address_line_2}` : ''}</p>
                            <p>{[addr.city, addr.postal_area, addr.district, addr.state, addr.postal_code].filter(Boolean).join(', ')}</p>
                            <p>{addr.country}</p>
                          </div>
                          {o.sub_orders && o.sub_orders.length > 1 && (
                            <div className="info-box" style={{ background: 'rgba(200, 149, 63, 0.06)', border: '1px solid rgba(200, 149, 63, 0.2)' }}>
                              <h4 style={{ color: 'var(--buyer-gold)' }}>📦 Seller Shipments ({o.sub_orders.length})</h4>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                                {o.sub_orders.map((so) => (
                                  <div key={so._id} style={{ fontSize: '12px', borderBottom: '1px dashed rgba(255,255,255,0.1)', paddingBottom: '6px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--buyer-gold)' }}>
                                      <span>#{so.invoice_no}</span>
                                      <span>{so.order_status_id?.title || 'Pending'}</span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--buyer-muted)', marginTop: '2px' }}>
                                      <span>Seller: {so.seller_id?.name || 'Marketplace Seller'}</span>
                                      <span>Shipping: ৳{Math.round(Number(so.shipping_cost?.$numberDecimal || so.shipping_cost || 0))} | Total: ৳{Math.round(Number(so.total?.$numberDecimal || so.total || 0))}</span>
                                    </div>
                                    {so.tracking_number && (
                                      <div style={{ fontSize: '11px', color: '#10b981', marginTop: '2px' }}>
                                        Tracking #: {so.tracking_number}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          <div className="info-box">
                            <h4>💳 Payment Details</h4>
                            <p>Method: <strong>{payment.payment_method || 'Cash on Delivery'}</strong></p>
                            <p>Status: <strong>{payment.status || 'Pending'}</strong></p>
                            <div className="totals-breakdown">
                              <div className="t-row"><span>Subtotal:</span><span>৳{oSubtotal.toLocaleString()}</span></div>
                              <div className="t-row"><span>Shipping:</span><span>৳{oShipping.toLocaleString()}</span></div>
                              {oTaxAmount > 0 && (
                                <div className="t-row"><span>Tax ({o.tax_rate || 8.5}%):</span><span>৳{oTaxAmount.toLocaleString()}</span></div>
                              )}
                              <div className="t-row t-grand"><span>Total:</span><strong>৳{totalNum.toLocaleString()}</strong></div>
                            </div>
                            {status.toLowerCase() === 'cancelled' ? (
                              <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleDownloadCancellationPDF(o); }}
                                  style={{
                                    width: '100%',
                                    padding: '8px 12px',
                                    background: 'rgba(220, 38, 38, 0.1)',
                                    border: '1px solid rgba(220, 38, 38, 0.3)',
                                    borderRadius: '6px',
                                    color: '#f87171',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px'
                                  }}
                                >
                                  📄 Cancellation Notice (PDF)
                                </button>
                                {(o.refund_status === 'Refunded' || payment.status === 'Refunded') && (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); handleDownloadRefundPDF(o); }}
                                    style={{
                                      width: '100%',
                                      padding: '8px 12px',
                                      background: 'rgba(5, 150, 105, 0.12)',
                                      border: '1px solid rgba(5, 150, 105, 0.3)',
                                      borderRadius: '6px',
                                      color: '#34d399',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: '6px'
                                    }}
                                  >
                                    💳 Refund Confirmation (PDF)
                                  </button>
                                )}
                              </div>
                            ) : ['confirmed', 'processing', 'shipped', 'delivered'].includes(status.toLowerCase()) ? (
                              <div style={{ marginTop: '14px' }}>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleDownloadInvoice(o); }}
                                  style={{
                                    width: '100%',
                                    padding: '8px 12px',
                                    background: 'rgba(200, 149, 63, 0.12)',
                                    border: '1px solid rgba(200, 149, 63, 0.3)',
                                    borderRadius: '6px',
                                    color: 'var(--buyer-gold)',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px'
                                  }}
                                >
                                  📄 Order Confirmation (PDF)
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="buyer-orders-pagination">
              <button
                type="button"
                className="pag-btn pag-prev"
                disabled={safeCurrentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                ‹
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                <button
                  key={pg}
                  type="button"
                  className={`pag-btn pag-num ${pg === safeCurrentPage ? 'is-active' : ''}`}
                  onClick={() => setCurrentPage(pg)}
                >
                  {pg}
                </button>
              ))}
              <button
                type="button"
                className="pag-btn pag-next"
                disabled={safeCurrentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                ›
              </button>
            </div>
          )}
        </>
      )}

      {reviewModal.isOpen && (
        <div className="buyer-modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, background: 'rgba(0,0,0,0.8)' }}>
          <div className="sd-modal buyer-review-modal-container">
            <h3 style={{ marginTop: 0, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '20px' }}>
              <span style={{ color: 'var(--buyer-gold)' }}>★</span> {reviewModal.isEdit ? 'Edit Your Review' : 'Leave a Review'}
            </h3>
            <p style={{ margin: '0 0 24px', fontSize: '14px', color: '#8a94a6' }}>Share your experience with this product and help other buyers.</p>

            <form onSubmit={handleReviewSubmit} className="buyer-review-form-grid">
              {/* Left Column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <div style={{ background: '#151922', borderRadius: '8px', padding: '16px', display: 'flex', gap: '16px', alignItems: 'center', border: '1px solid #1f232e' }}>
                  <img src={reviewModal.image || PRODUCT_IMAGE_PLACEHOLDER} alt={reviewModal.title} style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '6px' }} />
                  <div>
                    <h4 style={{ margin: '0 0 8px', color: '#fff', fontSize: '16px' }}>{reviewModal.title}</h4>
                    <div style={{ color: 'var(--buyer-gold)', fontWeight: 'bold', fontSize: '16px' }}>৳{reviewModal.price?.toLocaleString()}</div>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '14px', color: '#fff', fontWeight: 500 }}>Your Review <span style={{ color: '#ef4444' }}>*</span></label>
                  <div style={{ position: 'relative' }}>
                    <textarea
                      value={reviewComment}
                      onChange={e => setReviewComment(e.target.value.slice(0, 500))}
                      placeholder="Share your thoughts about this product..."
                      style={{ width: '100%', padding: '16px', borderRadius: '8px', border: '1px solid #1f232e', background: '#151922', color: '#a0aabf', minHeight: '160px', resize: 'none', fontFamily: 'inherit', fontSize: '14px', boxSizing: 'border-box' }}
                    />
                    <div style={{ position: 'absolute', bottom: '12px', right: '12px', fontSize: '12px', color: '#8a94a6' }}>
                      {reviewComment.length} / 500
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '12px', fontSize: '14px', color: '#fff', fontWeight: 500 }}>Your Rating <span style={{ color: '#ef4444' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '12px', marginBottom: '8px' }}>
                    {[1, 2, 3, 4, 5].map(num => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setReviewRating(num)}
                        style={{
                          background: 'transparent',
                          border: `1px solid ${reviewRating >= num ? 'var(--buyer-gold)' : '#333b4d'}`,
                          color: reviewRating >= num ? 'var(--buyer-gold)' : '#8a94a6',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          width: '48px',
                          height: '48px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '20px',
                          transition: 'all 0.2s'
                        }}
                      >
                        {reviewRating >= num ? '★' : '☆'}
                      </button>
                    ))}
                  </div>
                  <div style={{ fontSize: '12px', color: '#8a94a6' }}>Tap to rate (1-5 stars)</div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {[
                    { label: 'Product Quality', icon: '💎', key: 'quality' },
                    { label: 'Value for Money', icon: '💰', key: 'value' },
                    { label: 'Shipping Experience', icon: '🚚', key: 'shipping' },
                    { label: 'Seller Service', icon: '🎧', key: 'seller' }
                  ].map((sub, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#151922', padding: '12px 16px', borderRadius: '8px', border: '1px solid #1f232e' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#8a94a6', fontSize: '14px' }}>
                        <span>{sub.icon}</span>
                        <span>{sub.label}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {[1, 2, 3, 4, 5].map(num => (
                          <span
                            key={num}
                            onClick={() => setSubRatings(prev => ({ ...prev, [sub.key]: num }))}
                            style={{
                              color: subRatings[sub.key] >= num ? 'var(--buyer-gold)' : '#333b4d',
                              fontSize: '18px',
                              cursor: 'pointer',
                              transition: 'color 0.2s'
                            }}
                          >
                            {subRatings[sub.key] >= num ? '★' : '☆'}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {reviewMessage && (
                <div style={{ gridColumn: '1 / -1', padding: '12px', borderRadius: '6px', background: reviewMessage.type === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.1)', color: reviewMessage.type === 'error' ? '#ef4444' : '#22c55e', fontSize: '14px', border: `1px solid ${reviewMessage.type === 'error' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.2)'}` }}>
                  {reviewMessage.text}
                </div>
              )}

              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '16px', justifyContent: 'flex-end', marginTop: '8px', paddingTop: '24px', borderTop: '1px solid #1f232e' }}>
                <button type="button" onClick={closeReviewModal} style={{ padding: '12px 24px', background: 'transparent', border: '1px solid #333b4d', color: '#fff', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '14px' }}>Cancel</button>
                <button type="submit" disabled={reviewSubmitting} style={{ padding: '12px 32px', background: 'var(--buyer-gold)', border: 'none', color: '#000', borderRadius: '8px', cursor: reviewSubmitting ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {reviewSubmitting ? 'Saving...' : <><span>➤</span> {reviewModal.isEdit ? 'Update Review' : 'Submit Review'}</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}