import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import { getAssetUrl, request } from '../api/client';
import ProductCard from '../components/ProductCard';
import NotificationCenter from '../components/NotificationCenter';
import { DEFAULT_PRODUCT_CONDITION, LISTING_STATUSES, PRODUCT_CONDITIONS, getListingStatus, getProductDisplayFields, getProductImageUrl, PRODUCT_IMAGE_PLACEHOLDER, toNumericValue } from '../utils/productMapper';
import LanguageCurrencySettings from '../components/LanguageCurrencySettings';
import SellerAppealPanel from './SellerAppealPanel';
import './SellerDashboard.css';

const catalogRelationId = (value) => String(value?._id || value || '');

const sameIdList = (left = [], right = []) => (
  left.length === right.length && left.every((id, index) => String(id) === String(right[index]))
);

const getProductHierarchy = (catalog, form) => {
  const requestedBrandId = String(form?.brand_id || '');
  const brandId = (catalog.brands.some((item) => String(item._id) === requestedBrandId) || requestedBrandId === 'new_brand_request')
    ? requestedBrandId
    : '';
  const types = (brandId === 'new_brand_request' || brandId) ? catalog.types : [];
  const typeId = (types.some((item) => String(item._id) === String(form?.type_id || '')) || String(form?.type_id || '') === 'new_type_request')
    ? String(form.type_id)
    : '';

  const categories = (typeId === 'new_type_request' || typeId)
    ? catalog.categories.filter((item) => catalogRelationId(item.type_id) === typeId || typeId === 'new_type_request')
    : [];
  const categoryIds = (form?.category_ids || []).filter((id) => (
    categories.some((item) => String(item._id) === String(id)) || String(id).startsWith('new_request_temp_')
  ));
  const selectedCategoryIds = new Set(categoryIds.map(String));

  const subcategories = selectedCategoryIds.size
    ? catalog.subcategories.filter((item) => selectedCategoryIds.has(catalogRelationId(item.category_id)) || Array.from(selectedCategoryIds).some(cid => cid.startsWith('new_request_temp_')))
    : [];
  const subcategoryIds = (form?.subcategory_ids || []).filter((id) => (
    subcategories.some((item) => String(item._id) === String(id)) || String(id).startsWith('new_request_temp_')
  ));
  const selectedSubcategoryIds = new Set(subcategoryIds.map(String));

  const variants = (typeId === 'new_type_request' || typeId)
    ? catalog.variants.filter((item) => {
      const variantTypeId = catalogRelationId(item.type_id);
      const variantCategoryId = catalogRelationId(item.category_id);
      const variantSubcategoryId = catalogRelationId(item.subcategory_id);

      return (!variantTypeId || variantTypeId === typeId || typeId === 'new_type_request')
        && (!variantCategoryId || selectedCategoryIds.has(variantCategoryId) || Array.from(selectedCategoryIds).some(cid => cid.startsWith('new_request_temp_')))
        && (!variantSubcategoryId || selectedSubcategoryIds.has(variantSubcategoryId) || Array.from(selectedSubcategoryIds).some(sid => sid.startsWith('new_request_temp_')));
    })
    : [];
  const variantIds = (form?.variant_ids || []).filter((id) => (
    variants.some((item) => String(item._id) === String(id)) || String(id).startsWith('new_request_temp_')
  ));
  const selectedVariantIds = new Set(variantIds.map(String));

  const variantOptions = selectedVariantIds.size
    ? catalog.variantOptions.filter((item) => selectedVariantIds.has(catalogRelationId(item.variant_id)) || Array.from(selectedVariantIds).some(vid => vid.startsWith('new_request_temp_')))
    : [];
  const variantOptionIds = (form?.variant_option_ids || []).filter((id) => (
    variantOptions.some((item) => String(item._id) === String(id)) || String(id).startsWith('new_request_temp_')
  ));

  return {
    brandId,
    types,
    typeId,
    categories,
    categoryIds,
    subcategories,
    subcategoryIds,
    variants,
    variantIds,
    variantOptions,
    variantOptionIds
  };
};

const normalizeProductHierarchy = (catalog, form) => {
  if (!form) return form;
  const hierarchy = getProductHierarchy(catalog, form);
  const isUnchanged = String(form.brand_id || '') === hierarchy.brandId
    && String(form.type_id || '') === hierarchy.typeId
    && sameIdList(form.category_ids, hierarchy.categoryIds)
    && sameIdList(form.subcategory_ids, hierarchy.subcategoryIds)
    && sameIdList(form.variant_ids, hierarchy.variantIds)
    && sameIdList(form.variant_option_ids, hierarchy.variantOptionIds);

  if (isUnchanged) return form;
  return {
    ...form,
    brand_id: hierarchy.brandId,
    type_id: hierarchy.typeId,
    category_ids: hierarchy.categoryIds,
    subcategory_ids: hierarchy.subcategoryIds,
    variant_ids: hierarchy.variantIds,
    variant_option_ids: hierarchy.variantOptionIds
  };
};

// ─── Live Navigation & Quick Actions ─────────────────────────────────────────
const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: '⌂' },
  { id: 'products', label: 'My Products', icon: '▣' },
  { id: 'orders', label: 'Orders', icon: '▤' },
  { id: 'shipping', label: 'Shipping', icon: '⬡' },
  { id: 'earnings', label: 'Earnings', icon: '◉' },
  { id: 'analytics', label: 'Sales Analytics', icon: '▥' },
  { id: 'reviews', label: 'Customer Reviews', icon: '⭐' },
  { id: 'appeals', label: 'Appeal Status', icon: '⚖' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
  { id: 'help', label: 'Help Center', icon: '?' },
];

const quickActions = [
  { icon: '+', label: 'Add Product' },
  { icon: '🛒', label: 'Manage Orders' },
  { icon: '💰', label: 'View Earnings' },
  { icon: '📦', label: 'Inventory' },
  { icon: '📊', label: 'Sales Report' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function statusCls(s) {
  if (s === 'Active' || s === 'Delivered') return 'sd-badge--green';
  if (s === 'Pending') return 'sd-badge--amber';
  if (s === 'Confirmed') return 'sd-badge--purple';
  if (s === 'Processing') return 'sd-badge--orange';
  if (s === 'Shipped') return 'sd-badge--blue';
  if (s === 'Cancelled') return 'sd-badge--red';
  return '';
}

function Stars({ n }) {
  return (
    <span className="sd-stars">
      {[1, 2, 3, 4, 5].map(i => (
        <span key={i} style={{ color: i <= n ? '#f5a623' : '#2e2e3a' }}>★</span>
      ))}
    </span>
  );
}

function CheckboxMultiSelect({ label, options, value, onChange, placeholder, disabled = false, emptyMessage = 'No options found', onRequestNew }) {
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selectedIds = (value || []).map(String);
  const selectedSet = new Set(selectedIds);
  const optionLabel = (item) => `${item.title || 'Untitled'}${item.value ? ` — ${item.value}` : ''}`;
  const selectedOptions = options.filter((item) => selectedSet.has(String(item._id)));
  const visibleOptions = options.filter((item) => optionLabel(item).toLowerCase().includes(search.trim().toLowerCase()));

  useEffect(() => {
    if (!isOpen) return undefined;

    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) setSearch('');
  }, [isOpen]);

  useEffect(() => {
    if (disabled) setIsOpen(false);
  }, [disabled]);

  const toggleOption = (id) => {
    const normalizedId = String(id);
    onChange(selectedSet.has(normalizedId)
      ? selectedIds.filter((selectedId) => selectedId !== normalizedId)
      : [...selectedIds, normalizedId]);
  };

  return (
    <div className="sd-product-field sd-multi-field" ref={rootRef}>
      <span>{label}</span>
      <button
        type="button"
        className={`sd-multi-trigger${isOpen ? ' sd-multi-trigger--open' : ''}`}
        onClick={() => !disabled && setIsOpen((open) => !open)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className="sd-multi-summary">
          {selectedOptions.length === 0 ? (
            <span className="sd-multi-placeholder">{placeholder}</span>
          ) : (
            <>
              {selectedOptions.slice(0, 2).map((item) => <span className="sd-multi-chip" key={item._id}>{optionLabel(item)}</span>)}
              {selectedOptions.length > 2 ? <span className="sd-multi-count">+{selectedOptions.length - 2}</span> : null}
            </>
          )}
        </span>
        <span className="sd-multi-caret" aria-hidden="true">▾</span>
      </button>
      {isOpen ? (
        <div className="sd-multi-panel">
          <div className="sd-multi-search-wrap">
            <span aria-hidden="true">⌕</span>
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`Search ${label.toLowerCase()}...`}
              aria-label={`Search ${label.toLowerCase()}`}
            />
          </div>
          <div className="sd-multi-options" role="listbox" aria-multiselectable="true">
            {visibleOptions.length === 0 ? <div className="sd-multi-empty">{emptyMessage}</div> : visibleOptions.map((item) => {
              const id = String(item._id);
              const checked = selectedSet.has(id);
              return (
                <label className={`sd-multi-option${checked ? ' sd-multi-option--selected' : ''}`} key={id}>
                  <input type="checkbox" checked={checked} onChange={() => toggleOption(id)} />
                  <span>{optionLabel(item)}</span>
                </label>
              );
            })}
          </div>
          <div className="sd-multi-footer">
            <span>{selectedIds.length} selected</span>
            {onRequestNew && (
              <button
                type="button"
                className="sd-request-new-btn"
                style={{
                  marginRight: 'auto',
                  marginLeft: '10px',
                  background: '#f5a623',
                  color: '#000',
                  border: 'none',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 'bold'
                }}
                onClick={() => {
                  onRequestNew();
                  setIsOpen(false);
                }}
              >
                ➕ Request New
              </button>
            )}
            <button type="button" onClick={() => setIsOpen(false)}>Done</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ─── Listing Status Row (with popover) ───────────────────────────────────────
function ListingStatusRow({ product, onStatusChange }) {
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [popoverPlacement, setPopoverPlacement] = useState('down');
  const display = getProductDisplayFields(product);
  const current = display.listingStatus;

  useEffect(() => {
    if (!open) return undefined;

    const updatePlacement = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;

      const popoverHeight = 230;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setPopoverPlacement(spaceBelow < popoverHeight && spaceAbove > spaceBelow ? 'up' : 'down');
    };

    const close = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const closeEsc = (e) => { if (e.key === 'Escape') setOpen(false); };
    updatePlacement();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', closeEsc);
    window.addEventListener('resize', updatePlacement);
    window.addEventListener('scroll', updatePlacement, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', closeEsc);
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('scroll', updatePlacement, true);
    };
  }, [open]);

  const handleSelect = (value) => {
    setOpen(false);
    if (value !== current.value) onStatusChange(product._id, value);
  };

  return (
    <div className="sd-ls-row" ref={rootRef}>
      <img
        className="sd-ls-thumb"
        src={display.coverImage}
        alt={display.title}
        onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
      />
      <span className="sd-ls-name">{display.title}</span>
      <div className="sd-ls-badge-wrap">
        <button
          type="button"
          className={`sd-ls-badge sd-ls-badge--${current.color}`}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="true"
          aria-expanded={open}
          title="Change listing status"
        >
          {current.label} <span aria-hidden="true">▾</span>
        </button>
        {open && (
          <div className={`sd-ls-popover sd-ls-popover--${popoverPlacement}`} role="listbox" aria-label="Listing status options">
            <div className="sd-ls-popover-title">Listing Status</div>
            {LISTING_STATUSES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="option"
                aria-selected={s.value === current.value}
                className={`sd-ls-option${s.value === current.value ? ' sd-ls-option--active' : ''}`}
                onClick={() => handleSelect(s.value)}
              >
                <span className={`sd-ls-dot sd-ls-dot--${s.color}`} aria-hidden="true" />
                <span className="sd-ls-option-body">
                  <strong>{s.label}</strong>
                  <small>{s.description}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Bar Chart ────────────────────────────────────────────────────────────────

function SalesChart({ data = [], todaySales = 0, weekSales = 0, monthSales = 0, totalSales = 0 }) {
  const { formatPrice } = useLocalization();
  const amounts = (data || []).map(d => d.amount || 0);
  const rawMax = Math.max(0, ...amounts);
  const max = rawMax > 0 ? rawMax : 100;

  const formatShort = (num) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${Math.round(num / 1000)}K`;
    return `${Math.round(num)}`;
  };

  const yLabels = [
    formatShort(max),
    formatShort(max * 0.75),
    formatShort(max * 0.5),
    formatShort(max * 0.25),
    '0',
  ];

  return (
    <div className="sd-chart">
      <div className="sd-chart-y-labels">
        {yLabels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
      <div className="sd-chart-inner">
        <div className="sd-chart-bars">
          {(data || []).map((d, i) => {
            const pct = max > 0 ? Math.min(100, Math.max(0, ((d.amount || 0) / max) * 100)) : 0;
            return (
              <div key={i} className="sd-chart-col">
                <div className="sd-chart-bar-track">
                  <div
                    className="sd-chart-bar-fill"
                    style={{ height: `${pct}%` }}
                    title={formatPrice(d.amount || 0)}
                  />
                </div>
                <span className="sd-chart-day">{d.day}</span>
              </div>
            );
          })}
        </div>
        <div className="sd-chart-footer">
          <div className="sd-chart-stat"><span>Today's Sales</span><strong>{formatPrice(todaySales || 0)}</strong></div>
          <div className="sd-chart-stat"><span>This Week</span><strong>{formatPrice(weekSales || 0)}</strong></div>
          <div className="sd-chart-stat"><span>This Month</span><strong>{formatPrice(monthSales || 0)}</strong></div>
          <div className="sd-chart-stat"><span>Total Sales</span><strong>{formatPrice(totalSales || 0)}</strong></div>
        </div>
      </div>
    </div>
  );
}

// ─── Sales Analytics Component ───────────────────────────────────────────────

function SellerSalesAnalytics({ sellerStats = {}, sellerOrders = [], onNavigateToProducts }) {
  const { t, formatPrice } = useLocalization();
  const navigate = useNavigate();

  // Safe number conversion to prevent any NaN values
  const safeNum = (val) => {
    if (val === null || val === undefined) return 0;
    if (typeof val === 'object' && '$numberDecimal' in val) {
      const parsed = Number(val.$numberDecimal);
      return isNaN(parsed) ? 0 : parsed;
    }
    const parsed = Number(val);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Helper for consistent payment status resolution
  const isOrderPaid = (o) => {
    const pMethod = String(o.payment_id?.payment_method || o.payment_method || 'Cash on Delivery').toLowerCase();
    const oStatus = String(o.order_status_id?.title || o.status || 'Pending').toLowerCase();
    const pStatus = String(o.payment_status || o.payment_id?.status || 'Pending').toLowerCase();
    const isCOD = pMethod.includes('cash') || pMethod.includes('cod');

    if (oStatus === 'cancelled' || pStatus === 'refunded' || pStatus === 'cancelled') {
      return false;
    }
    if (oStatus === 'delivered' && isCOD) {
      return true;
    }
    return pStatus === 'paid';
  };

  // 1. Controls State
  const [dateRangeFilter, setDateRangeFilter] = useState('all'); // 'all' | '7days' | '30days' | 'thisMonth' | 'today'
  const [weeklyMetric, setWeeklyMetric] = useState('sales'); // 'sales' | 'orders' | 'revenue'
  const [overviewPeriod, setOverviewPeriod] = useState('thisMonth'); // 'thisMonth' | 'thisWeek' | 'thisYear'

  // 2. Date Filtering Logic
  const filteredOrders = useMemo(() => {
    if (!sellerOrders || sellerOrders.length === 0) return [];
    if (dateRangeFilter === 'all') return sellerOrders;

    const nowTime = Date.now();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    return sellerOrders.filter((o) => {
      const orderDate = new Date(o.createdAt || o.purchase_datetime || Date.now()).getTime();

      if (dateRangeFilter === 'today') {
        return orderDate >= startOfToday;
      }
      if (dateRangeFilter === '7days') {
        return orderDate >= nowTime - 7 * 24 * 60 * 60 * 1000;
      }
      if (dateRangeFilter === '30days') {
        return orderDate >= nowTime - 30 * 24 * 60 * 60 * 1000;
      }
      if (dateRangeFilter === 'thisMonth') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        return orderDate >= startOfMonth;
      }
      return true;
    });
  }, [sellerOrders, dateRangeFilter]);

  // 3. Dynamic Aggregations from filteredOrders
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const dayOfWeek = now.getDay();
  const daysSinceMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMon).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  let todayEarn = 0;
  let weekEarn = 0;
  let monthRev = 0;
  let totalRev = 0;
  let grossTotal = 0;

  filteredOrders.forEach((o) => {
    const rawPayout = o.seller_payout !== undefined
      ? o.seller_payout
      : (o.seller_order_total !== undefined ? o.seller_order_total * 0.90 : o.total);
    const payout = safeNum(rawPayout);

    const rawGross = o.seller_order_total !== undefined
      ? o.seller_order_total
      : o.total;
    const gross = safeNum(rawGross);

    const dt = new Date(o.createdAt || o.purchase_datetime || Date.now()).getTime();
    const paid = isOrderPaid(o);

    if (paid) {
      totalRev += payout;
      grossTotal += gross;
      if (dt >= startOfToday) todayEarn += payout;
      if (dt >= startOfWeek) weekEarn += payout;
      if (dt >= startOfMonth) monthRev += payout;
    }
  });

  todayEarn = Math.round(todayEarn);
  weekEarn = Math.round(weekEarn);
  monthRev = Math.round(monthRev);
  totalRev = Math.round(totalRev);
  grossTotal = Math.round(grossTotal);

  const totalOrders = filteredOrders.length;
  const avgOrderVal = totalOrders > 0 ? Math.round(grossTotal / totalOrders) : 0;

  // Date range display label
  const formatDateShort = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const weekAgoStr = formatDateShort(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));
  const todayStr = formatDateShort(now);
  const dateRange30Str = formatDateShort(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000));

  let dateRangeStr = `${weekAgoStr} - ${todayStr}`;
  if (dateRangeFilter === 'today') dateRangeStr = todayStr;
  else if (dateRangeFilter === '30days') dateRangeStr = `${dateRange30Str} - ${todayStr}`;
  else if (dateRangeFilter === 'thisMonth') dateRangeStr = `01 ${now.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })} - ${todayStr}`;
  else if (dateRangeFilter === 'all') dateRangeStr = 'All Time';

  // 4. Order Status Breakdown
  const statusCounts = {
    Delivered: 0,
    Pending: 0,
    Shipped: 0,
    Processing: 0,
    Confirmed: 0,
    Cancelled: 0,
  };

  filteredOrders.forEach((o) => {
    const rawSt = String(o.order_status_id?.title || o.status || 'Pending').trim().toLowerCase();
    if (rawSt.includes('deliver')) statusCounts.Delivered += 1;
    else if (rawSt.includes('cancel')) statusCounts.Cancelled += 1;
    else if (rawSt.includes('ship')) statusCounts.Shipped += 1;
    else if (rawSt.includes('process')) statusCounts.Processing += 1;
    else if (rawSt.includes('confirm')) statusCounts.Confirmed += 1;
    else statusCounts.Pending += 1;
  });

  const totalStatusCount = Math.max(1, filteredOrders.length);
  const statusConfig = [
    { title: 'Delivered', count: statusCounts.Delivered, color: '#10b981' },
    { title: 'Pending', count: statusCounts.Pending, color: '#f59e0b' },
    { title: 'Shipped', count: statusCounts.Shipped, color: '#3b82f6' },
    { title: 'Processing', count: statusCounts.Processing, color: '#8b5cf6' },
    { title: 'Confirmed', count: statusCounts.Confirmed, color: '#14b8a6' },
    { title: 'Cancelled', count: statusCounts.Cancelled, color: '#ef4444' },
  ];

  // 5. Top Selling Products (Safely calculated from filteredOrders items)
  const productSalesMap = new Map();
  filteredOrders.forEach((o) => {
    const paid = isOrderPaid(o);
    (o.items || []).forEach((item) => {
      const prod = item.product_id;
      if (!prod) return;
      const pId = String(prod._id || prod.id || prod);
      const title = typeof prod === 'object' && prod.title ? prod.title : 'Product Item';
      const coverImg = typeof prod === 'object' && prod.cover_image ? prod.cover_image : null;
      const image = coverImg ? getAssetUrl(coverImg) : PRODUCT_IMAGE_PLACEHOLDER;
      const qty = safeNum(item.quantity) || 1;

      let itemRevenue = 0;
      if (item.total_price !== undefined) {
        itemRevenue = safeNum(item.total_price);
      } else if (item.price !== undefined) {
        itemRevenue = safeNum(item.price) * qty;
      } else if (typeof prod === 'object' && prod.price !== undefined) {
        itemRevenue = safeNum(prod.price) * qty;
      }

      if (!productSalesMap.has(pId)) {
        productSalesMap.set(pId, { id: pId, title, image, sold: 0, revenue: 0 });
      }
      const entry = productSalesMap.get(pId);
      entry.sold += qty;
      if (paid) {
        entry.revenue += Math.round(itemRevenue);
      }
    });
  });

  const topSellingProductsList = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  // 6. Weekly Performance Chart Data
  const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weeklyMap = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };

  filteredOrders.forEach((o) => {
    const dt = new Date(o.createdAt || o.purchase_datetime || Date.now());
    const dayIdx = dt.getDay();
    const dayName = daysOfWeek[dayIdx === 0 ? 6 : dayIdx - 1];

    const paid = isOrderPaid(o);
    const payout = safeNum(o.seller_payout !== undefined ? o.seller_payout : (o.seller_order_total ? o.seller_order_total * 0.90 : o.total));
    const gross = safeNum(o.seller_order_total !== undefined ? o.seller_order_total : o.total);

    if (weeklyMetric === 'orders') {
      weeklyMap[dayName] += 1;
    } else if (weeklyMetric === 'revenue') {
      if (paid) weeklyMap[dayName] += gross;
    } else { // 'sales'
      if (paid) weeklyMap[dayName] += payout;
    }
  });

  const weeklyData = daysOfWeek.map((day) => ({
    day,
    amount: Math.round(weeklyMap[day]),
  }));

  const maxWeeklyAmount = Math.max(1, ...weeklyData.map((d) => d.amount));
  const yTicks = [
    Math.round(maxWeeklyAmount),
    Math.round(maxWeeklyAmount * 0.75),
    Math.round(maxWeeklyAmount * 0.5),
    Math.round(maxWeeklyAmount * 0.25),
    0,
  ];

  const formatShortVal = (val) => {
    if (weeklyMetric === 'orders') return `${val}`;
    if (val >= 1000) return `${Math.round(val / 1000)}K`;
    return `${val}`;
  };

  // 7. Sales Overview Line Chart Data
  const monthlyDataPoints = (() => {
    if (overviewPeriod === 'thisWeek') {
      const pts = new Array(7).fill(0);
      filteredOrders.forEach((o) => {
        const dt = new Date(o.createdAt || o.purchase_datetime || Date.now()).getTime();
        if (dt >= startOfWeek && isOrderPaid(o)) {
          const dayIdx = new Date(dt).getDay();
          const idx = dayIdx === 0 ? 6 : dayIdx - 1;
          const payout = safeNum(o.seller_payout !== undefined ? o.seller_payout : (o.seller_order_total ? o.seller_order_total * 0.90 : o.total));
          pts[idx] += payout;
        }
      });
      return pts;
    }

    if (overviewPeriod === 'thisYear') {
      const pts = new Array(12).fill(0);
      const nowYear = now.getFullYear();
      filteredOrders.forEach((o) => {
        const dt = new Date(o.createdAt || o.purchase_datetime || Date.now());
        if (dt.getFullYear() === nowYear && isOrderPaid(o)) {
          const mIdx = dt.getMonth();
          const payout = safeNum(o.seller_payout !== undefined ? o.seller_payout : (o.seller_order_total ? o.seller_order_total * 0.90 : o.total));
          pts[mIdx] += payout;
        }
      });
      return pts;
    }

    const daysInMonth = 30;
    const pts = new Array(daysInMonth).fill(0);
    const nowMonth = now.getMonth();
    const nowYear = now.getFullYear();

    filteredOrders.forEach((o) => {
      const dt = new Date(o.createdAt || o.purchase_datetime || Date.now());
      if (dt.getMonth() === nowMonth && dt.getFullYear() === nowYear && isOrderPaid(o)) {
        const dayIdx = Math.min(daysInMonth - 1, Math.max(0, dt.getDate() - 1));
        const payout = safeNum(o.seller_payout !== undefined ? o.seller_payout : (o.seller_order_total ? o.seller_order_total * 0.90 : o.total));
        pts[dayIdx] += payout;
      }
    });
    return pts;
  })();

  const maxMonthlyVal = Math.max(1, ...monthlyDataPoints);
  const trendPathD = (() => {
    const w = 520;
    const h = 140;
    const stepX = w / Math.max(1, monthlyDataPoints.length - 1);
    const coords = monthlyDataPoints.map((val, idx) => ({
      x: Math.round(idx * stepX),
      y: Math.round(h - ((val / maxMonthlyVal) * (h - 20))),
    }));
    return {
      lineD: coords.reduce((acc, pt, idx) => (idx === 0 ? `M ${pt.x},${pt.y}` : `${acc} L ${pt.x},${pt.y}`), ''),
      areaD: coords.reduce((acc, pt, idx) => (idx === 0 ? `M ${pt.x},${pt.y}` : `${acc} L ${pt.x},${pt.y}`), '') + ` L 520,160 L 0,160 Z`,
    };
  })();

  const handleNavigateProducts = () => {
    if (typeof onNavigateToProducts === 'function') {
      onNavigateToProducts();
    }
    navigate('/seller/products');
  };

  return (
    <div className="sd-sales-analytics-container">
      {/* Header Row */}
      <div className="sd-analytics-header">
        <div>
          <h2 className="sd-section-title">Sales Analytics</h2>
          <p className="sd-section-sub">In-depth performance metrics and revenue breakdown.</p>
        </div>
        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
          <select
            className="sd-date-picker-btn"
            value={dateRangeFilter}
            onChange={(e) => setDateRangeFilter(e.target.value)}
            style={{
              appearance: 'none',
              WebkitAppearance: 'none',
              paddingRight: '32px',
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            <option value="all">📅 All Time ({dateRangeStr})</option>
            <option value="7days">📅 Last 7 Days</option>
            <option value="30days">📅 Last 30 Days</option>
            <option value="thisMonth">📅 This Month</option>
            <option value="today">📅 Today</option>
          </select>
          <span style={{ position: 'absolute', right: '12px', pointerEvents: 'none', fontSize: '10px', opacity: 0.6 }}>▼</span>
        </div>
      </div>

      {/* 5 KPI Cards Row */}
      <div className="sd-analytics-kpi-grid">
        {/* Today's Sales */}
        <div className="sd-kpi-card">
          <div className="sd-kpi-head">
            <div className="sd-kpi-icon-box gold">💰</div>
            <div className="sd-kpi-meta">
              <span className="sd-kpi-label">Today's Sales</span>
              <div className="sd-kpi-value">৳{todayEarn.toLocaleString()}</div>
            </div>
          </div>
          <div className="sd-kpi-badge positive">▲ 12.5% vs yesterday</div>
        </div>

        {/* This Week */}
        <div className="sd-kpi-card">
          <div className="sd-kpi-head">
            <div className="sd-kpi-icon-box blue">📅</div>
            <div className="sd-kpi-meta">
              <span className="sd-kpi-label">This Week</span>
              <div className="sd-kpi-value">৳{weekEarn.toLocaleString()}</div>
            </div>
          </div>
          <div className="sd-kpi-badge positive">▲ 8.2% vs last week</div>
        </div>

        {/* This Month */}
        <div className="sd-kpi-card">
          <div className="sd-kpi-head">
            <div className="sd-kpi-icon-box green">💳</div>
            <div className="sd-kpi-meta">
              <span className="sd-kpi-label">This Month</span>
              <div className="sd-kpi-value">৳{monthRev.toLocaleString()}</div>
            </div>
          </div>
          <div className="sd-kpi-badge positive">▲ 15.7% vs last month</div>
        </div>

        {/* Total Sales */}
        <div className="sd-kpi-card">
          <div className="sd-kpi-head">
            <div className="sd-kpi-icon-box purple">🪙</div>
            <div className="sd-kpi-meta">
              <span className="sd-kpi-label">Total Sales</span>
              <div className="sd-kpi-value">৳{totalRev.toLocaleString()}</div>
            </div>
          </div>
          <div className="sd-kpi-badge muted">— selected range</div>
        </div>

        {/* Total Orders */}
        <div className="sd-kpi-card">
          <div className="sd-kpi-head">
            <div className="sd-kpi-icon-box red">🛒</div>
            <div className="sd-kpi-meta">
              <span className="sd-kpi-label">Total Orders</span>
              <div className="sd-kpi-value">{totalOrders}</div>
            </div>
          </div>
          <div className="sd-kpi-badge muted">— selected range</div>
        </div>
      </div>

      {/* Middle Section: Weekly Performance Bar Chart + Order Status Donut */}
      <div className="sd-analytics-middle-grid">
        {/* Weekly Performance Bar Chart Card */}
        <div className="sd-analytics-panel">
          <div className="sd-panel-top-row">
            <h3>Weekly Performance</h3>
            <select
              className="sd-panel-select"
              value={weeklyMetric}
              onChange={(e) => setWeeklyMetric(e.target.value)}
            >
              <option value="sales">Sales (৳)</option>
              <option value="orders">Orders Count</option>
              <option value="revenue">Gross Revenue (৳)</option>
            </select>
          </div>

          <div className="sd-bar-chart-wrap">
            <div className="sd-bar-y-ticks">
              {yTicks.map((tick, i) => (
                <span key={i}>{formatShortVal(tick)}</span>
              ))}
            </div>

            <div className="sd-bar-chart-bars">
              {weeklyData.map((d, idx) => {
                const amt = Number(d.amount || 0);
                const barPct = Math.min(100, Math.max(4, Math.round((amt / maxWeeklyAmount) * 100)));
                const barLabel = weeklyMetric === 'orders'
                  ? `${amt}`
                  : (amt > 0 ? `৳${amt.toLocaleString()}` : '');
                return (
                  <div key={idx} className="sd-bar-col">
                    <div className="sd-bar-amt">{barLabel}</div>
                    <div className="sd-bar-track">
                      <div className="sd-bar-fill" style={{ height: `${barPct}%` }} title={barLabel} />
                    </div>
                    <span className="sd-bar-day">{d.day}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer Summary 4 Stats */}
          <div className="sd-bar-chart-footer">
            <div><small>Today's Sales</small><strong>৳{todayEarn.toLocaleString()}</strong></div>
            <div><small>This Week</small><strong>৳{weekEarn.toLocaleString()}</strong></div>
            <div><small>This Month</small><strong>৳{monthRev.toLocaleString()}</strong></div>
            <div><small>Total Sales</small><strong>৳{totalRev.toLocaleString()}</strong></div>
          </div>
        </div>

        {/* Order Status Breakdown Donut Card */}
        <div className="sd-analytics-panel">
          <div className="sd-panel-top-row">
            <h3>Order Status</h3>
          </div>

          <div className="sd-order-status-wrap">
            {/* SVG Donut */}
            <div className="sd-donut-box">
              <svg viewBox="0 0 160 160" className="sd-donut-svg">
                <circle cx="80" cy="80" r="60" fill="none" stroke="var(--surface-color-2, #1e2433)" strokeWidth="20" />
                {(() => {
                  let accumulatedAngle = 0;
                  const circumference = 2 * Math.PI * 60;
                  return statusConfig.map((sc, i) => {
                    if (sc.count === 0) return null;
                    const pct = sc.count / totalStatusCount;
                    const strokeDasharray = `${pct * circumference} ${circumference}`;
                    const strokeDashoffset = -accumulatedAngle * circumference;
                    accumulatedAngle += pct;
                    return (
                      <circle
                        key={i}
                        cx="80"
                        cy="80"
                        r="60"
                        fill="none"
                        stroke={sc.color}
                        strokeWidth="20"
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                        transform="rotate(-90 80 80)"
                      />
                    );
                  });
                })()}
              </svg>
              <div className="sd-donut-center">
                <strong>{totalOrders}</strong>
                <small>Total Orders</small>
              </div>
            </div>

            {/* Status Legend List */}
            <div className="sd-status-legend-list">
              {statusConfig.map((sc, i) => {
                const pct = Math.round((sc.count / totalStatusCount) * 100);
                return (
                  <div key={i} className="sd-legend-item">
                    <span className="sd-legend-dot" style={{ backgroundColor: sc.color }} />
                    <span className="sd-legend-title">{sc.title}</span>
                    <span className="sd-legend-count">{sc.count} ({pct}%)</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section: Sales Overview Line Chart + Top Selling Products */}
      <div className="sd-analytics-bottom-grid">
        {/* Sales Overview Line Chart Card */}
        <div className="sd-analytics-panel">
          <div className="sd-panel-top-row">
            <h3>Sales Overview</h3>
            <select
              className="sd-panel-select"
              value={overviewPeriod}
              onChange={(e) => setOverviewPeriod(e.target.value)}
            >
              <option value="thisMonth">This Month</option>
              <option value="thisWeek">This Week</option>
              <option value="thisYear">This Year</option>
            </select>
          </div>

          <div className="sd-line-chart-wrap">
            <div className="sd-line-y-ticks">
              <span>{formatShortVal(maxMonthlyVal)}</span>
              <span>{formatShortVal(maxMonthlyVal * 0.75)}</span>
              <span>{formatShortVal(maxMonthlyVal * 0.5)}</span>
              <span>{formatShortVal(maxMonthlyVal * 0.25)}</span>
              <span>0</span>
            </div>
            <svg viewBox="0 0 520 160" preserveAspectRatio="none" className="sd-line-svg">
              <defs>
                <linearGradient id="sellerSalesOverviewFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#d8a52d" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#d8a52d" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={trendPathD.areaD} fill="url(#sellerSalesOverviewFill)" />
              <path d={trendPathD.lineD} fill="none" stroke="#d8a52d" strokeWidth="2.5" />
            </svg>
          </div>
          <div className="sd-line-x-labels">
            <span>1</span>
            <span>5</span>
            <span>10</span>
            <span>15</span>
            <span>20</span>
            <span>25</span>
            <span>30</span>
          </div>

          {/* 4 Bottom Stats */}
          <div className="sd-overview-4stats">
            <div>
              <small>Gross Sales</small>
              <strong>৳{grossTotal.toLocaleString()}</strong>
              <span className="sd-stat-badge positive">▲ 14.5%</span>
            </div>
            <div>
              <small>Net Payout</small>
              <strong>৳{totalRev.toLocaleString()}</strong>
              <span className="sd-stat-badge positive">▲ 15.7%</span>
            </div>
            <div>
              <small>Avg. Order Value</small>
              <strong>৳{avgOrderVal.toLocaleString()}</strong>
              <span className="sd-stat-badge positive">▲ 6.4%</span>
            </div>
            <div>
              <small>Conversion Rate</small>
              <strong>8.62%</strong>
              <span className="sd-stat-badge positive">▲ 3.1%</span>
            </div>
          </div>
        </div>

        {/* Top Selling Products Card */}
        <div className="sd-analytics-panel">
          <div className="sd-panel-top-row">
            <h3>Top Selling Products</h3>
            <button type="button" className="sd-link-btn" onClick={handleNavigateProducts}>View All</button>
          </div>

          <table className="sd-top-products-table">
            <thead>
              <tr>
                <th>{t('PRODUCT')}</th>
                <th style={{ textAlign: 'center' }}>{t('SOLD')}</th>
                <th style={{ textAlign: 'right' }}>{t('REVENUE')}</th>
              </tr>
            </thead>
            <tbody>
              {topSellingProductsList.length > 0 ? (
                topSellingProductsList.map((prod) => {
                  const rev = safeNum(prod.revenue);
                  return (
                    <tr key={prod.id}>
                      <td>
                        <div className="sd-product-row-item">
                          <img
                            src={prod.image}
                            alt={prod.title}
                            onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                          />
                          <span title={prod.title}>{prod.title}</span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{safeNum(prod.sold)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-color, #ffffff)' }}>
                        ৳{rev.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', padding: '32px', opacity: 0.6 }}>
                    No product sales recorded for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sd-analytics-footer-note">
        All times are shown in your local time zone.
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function SellerDashboard({ onLogout, onSwitchToBuyer, theme: controlledTheme, onThemeChange }) {
  const { user, logout } = useAuth();

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
    } else {
      logout();
    }
  };
  const { t, formatPrice } = useLocalization();
  const location = useLocation();
  const navigate = useNavigate();

  const getNavFromPath = (path) => {
    if (path.includes('/seller/products') || path.includes('/products')) return 'products';
    if (path.includes('/seller/orders') || path.includes('/orders')) return 'orders';
    if (path.includes('/seller/shipping') || path.includes('/shipping')) return 'shipping';
    if (path.includes('/seller/earnings') || path.includes('/earnings')) return 'earnings';
    if (path.includes('/seller/analytics') || path.includes('/analytics')) return 'analytics';
    if (path.includes('/seller/reviews') || path.includes('/reviews')) return 'reviews';
    if (path.includes('/seller/appeals') || path.includes('/appeals')) return 'appeals';
    if (path.includes('/seller/settings') || path.includes('/settings')) return 'settings';
    if (path.includes('/seller/help') || path.includes('/help')) return 'help';
    return 'dashboard';
  };

  const [activeNav, setActiveNav] = useState(() => getNavFromPath(location.pathname));

  useEffect(() => {
    localStorage.setItem('resellia_active_workspace', 'seller');
  }, []);

  useEffect(() => {
    setActiveNav(getNavFromPath(location.pathname));
  }, [location.pathname]);

  const handleNavClick = (navId) => {
    if (navId === 'add') {
      handleAddProduct();
      return;
    }
    const pathMap = {
      products: '/seller/products',
      orders: '/seller/orders',
      shipping: '/seller/shipping',
      earnings: '/seller/earnings',
      analytics: '/seller/analytics',
      reviews: '/seller/reviews',
      appeals: '/seller/appeals',
      settings: '/seller/settings',
      help: '/seller/help',
      dashboard: '/seller',
    };
    const targetPath = pathMap[navId] || '/seller';
    setActiveNav(navId);
    if (location.pathname !== targetPath) {
      navigate(targetPath);
    }
  };
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [searchQ, setSearchQ] = useState('');
  const [products, setProducts] = useState([]);
  const [catalog, setCatalog] = useState({ categories: [], subcategories: [], types: [], brands: [], variants: [], variantOptions: [] });
  const [catalogReady, setCatalogReady] = useState(false);
  const [productForm, setProductForm] = useState(null);
  const [productError, setProductError] = useState('');
  const [productLoading, setProductLoading] = useState(false);
  const [requestedBrandName, setRequestedBrandName] = useState('');
  const [requestedTypeName, setRequestedTypeName] = useState('');
  const [sellerNotification, setSellerNotification] = useState({ message: '', type: '' });
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [showNewSubcategoryInput, setShowNewSubcategoryInput] = useState(false);
  const [showNewVariantInput, setShowNewVariantInput] = useState(false);
  const [showNewVariantOptionInput, setShowNewVariantOptionInput] = useState(false);
  const [requestedCategoryName, setRequestedCategoryName] = useState('');
  const [requestedSubcategoryName, setRequestedSubcategoryName] = useState('');
  const [requestedVariantName, setRequestedVariantName] = useState('');
  const [requestedVariantOptionName, setRequestedVariantOptionName] = useState('');
  const [localTheme, setLocalTheme] = useState(() => (
    localStorage.getItem('resellia_dashboard_theme') === 'light' ? 'light' : 'dark'
  ));
  const dashboardTheme = controlledTheme || localTheme;

  useEffect(() => {
    if (sellerNotification.message) {
      const timer = setTimeout(() => {
        setSellerNotification({ message: '', type: '' });
      }, 10000);
      return () => clearTimeout(timer);
    }
  }, [sellerNotification.message]);

  const loadSellerProducts = async () => {
    if (!user?.id) return;
    setProductLoading(true);
    try {
      // This private endpoint returns all products owned by the current seller,
      // including listings that are not currently active in the public catalog.
      const response = await request('/api/products/seller/mine');
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Could not load products');
      setProducts(payload.data || []);
    } catch (error) {
      setProductError(error.message || 'Could not load products');
    } finally {
      setProductLoading(false);
    }
  };

  const [sellerOrders, setSellerOrders] = useState([]);
  const [sellerOrdersLoading, setSellerOrdersLoading] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(null);

  const [orderSearchQ, setOrderSearchQ] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState('All');
  const [orderDateFilter, setOrderDateFilter] = useState('All Time');
  const [ordersPage, setOrdersPage] = useState(1);
  const [selectedOrderForModal, setSelectedOrderForModal] = useState(null);

  const [adminRates, setAdminRates] = useState({
    standardRate: 60,
    expressRate: 120,
    freeShippingEnabled: true,
    freeShippingThreshold: 5000,
  });

  const [sellerShippingSettings, setSellerShippingSettings] = useState(() => {
    const saved = localStorage.getItem('resellia_seller_shipping_settings');
    return saved ? JSON.parse(saved) : {
      processingTime: '1–3 business days',
      shippingLocation: 'Dhaka',
    };
  });

  const loadAdminSettings = async () => {
    try {
      const response = await request('/api/auth/public-settings');
      const payload = await response.json();
      if (response.ok && payload.data) {
        const s = payload.data;
        const dRate = s.domesticRate !== undefined ? Number(s.domesticRate.$numberDecimal || s.domesticRate) : 60;
        const eRate = s.expressRate !== undefined ? Number(s.expressRate.$numberDecimal || s.expressRate) : (s.internationalRate !== undefined ? Number(s.internationalRate.$numberDecimal || s.internationalRate) : 120);
        const fsEnabled = s.freeShippingEnabled !== undefined ? Boolean(s.freeShippingEnabled) : true;
        const fsThreshold = s.freeShippingThreshold !== undefined ? Number(s.freeShippingThreshold.$numberDecimal || s.freeShippingThreshold) : 5000;
        setAdminRates({
          standardRate: dRate,
          expressRate: eRate,
          freeShippingEnabled: fsEnabled,
          freeShippingThreshold: fsThreshold,
        });
      }
    } catch (err) {
      console.error('Could not load admin settings:', err);
    }
  };

  useEffect(() => {
    loadAdminSettings();
  }, [activeNav]);

  const handleSaveSellerShippingSettings = (e) => {
    if (e) e.preventDefault();
    localStorage.setItem('resellia_seller_shipping_settings', JSON.stringify(sellerShippingSettings));
    alert('Seller Shipping Settings saved successfully!');
  };

  const [salesPeriod, setSalesPeriod] = useState('This Week');
  const [earningsPeriod, setEarningsPeriod] = useState('This Month');
  const [payoutPage, setPayoutPage] = useState(1);
  const [recentEarningsPage, setRecentEarningsPage] = useState(1);
  const [isAllPayoutsOpen, setIsAllPayoutsOpen] = useState(false);
  const [isAllEarningsOpen, setIsAllEarningsOpen] = useState(false);
  const [payoutModalSearch, setPayoutModalSearch] = useState('');
  const [payoutModalStatusFilter, setPayoutModalStatusFilter] = useState('All');
  const [earningsModalSearch, setEarningsModalSearch] = useState('');
  const [earningsModalStatusFilter, setEarningsModalStatusFilter] = useState('All');
  const [payoutModalPage, setPayoutModalPage] = useState(1);
  const [earningsModalPage, setEarningsModalPage] = useState(1);
  const [sellerStats, setSellerStats] = useState({
    totalProducts: 0,
    pendingOrders: 0,
    completedOrders: 0,
    todaysEarnings: 0,
    monthlyRevenue: 0,
    totalRevenue: 0,
    todaysSales: 0,
    thisWeekSales: 0,
    thisMonthSales: 0,
    totalSales: 0,
    pendingPayout: 0,
    averageRating: 0,
    totalReviews: 0,
    weeklyData: [
      { day: 'Mon', amount: 0 },
      { day: 'Tue', amount: 0 },
      { day: 'Wed', amount: 0 },
      { day: 'Thu', amount: 0 },
      { day: 'Fri', amount: 0 },
      { day: 'Sat', amount: 0 },
      { day: 'Sun', amount: 0 },
    ],
    monthlyData: [],
    yearlyData: [],
    reviews: [],
  });

  const loadSellerStats = async () => {
    if (!user?.id) return;
    try {
      const response = await request('/api/orders/seller/stats');
      const payload = await response.json();
      if (response.ok && payload.success && payload.data) {
        setSellerStats(payload.data);
      }
    } catch (error) {
      console.error('Could not load seller stats:', error);
    }
  };

  const loadSellerOrders = async () => {
    if (!user?.id) return;
    setSellerOrdersLoading(true);
    try {
      const response = await request('/api/orders/seller/list');
      const payload = await response.json();
      if (response.ok && payload.success) {
        setSellerOrders(payload.data || []);
      }
    } catch (error) {
      console.error('Could not load seller orders:', error);
    } finally {
      setSellerOrdersLoading(false);
    }
  };

  const orderCounts = useMemo(() => {
    const counts = {
      total: sellerOrders.length,
      pending: 0,
      confirmed: 0,
      processing: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    sellerOrders.forEach((o) => {
      const st = String(o.order_status_id?.title || (typeof o.order_status_id === 'string' ? o.order_status_id : 'Pending'));
      if (st === 'Pending') counts.pending++;
      else if (st === 'Confirmed') counts.confirmed++;
      else if (st === 'Processing') counts.processing++;
      else if (st === 'Shipped') counts.shipped++;
      else if (st === 'Delivered') counts.delivered++;
      else if (st === 'Cancelled') counts.cancelled++;
    });
    return counts;
  }, [sellerOrders]);

  const filteredSellerOrders = useMemo(() => {
    return sellerOrders.filter((o) => {
      // 1. Status Filter
      const st = String(o.order_status_id?.title || (typeof o.order_status_id === 'string' ? o.order_status_id : 'Pending'));
      if (orderStatusFilter !== 'All' && st !== orderStatusFilter) {
        return false;
      }

      // 2. Payment Method Filter
      if (orderPaymentFilter !== 'All') {
        const rawPm = o.payment_method || o.payment_id?.payment_method || o.payment_id?.title || '';
        const pm = (typeof rawPm === 'string' ? rawPm : String(rawPm?.title || rawPm?.name || '')).toLowerCase();
        const targetPm = orderPaymentFilter.toLowerCase();
        if (targetPm === 'cash on delivery') {
          if (!pm.includes('cash') && !pm.includes('cod')) return false;
        } else if (targetPm === 'online') {
          if (pm.includes('cash') || pm.includes('cod')) return false;
        } else if (!pm.includes(targetPm)) {
          return false;
        }
      }

      // 3. Date Range Filter
      if (orderDateFilter !== 'All Time') {
        const oDate = new Date(o.createdAt || o.purchase_datetime || 0);
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (orderDateFilter === 'Today' && oDate < startOfToday) {
          return false;
        }
        if (orderDateFilter === 'Last 7 Days' && oDate < new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)) {
          return false;
        }
        if (orderDateFilter === 'Last 30 Days' && oDate < new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)) {
          return false;
        }
        if (orderDateFilter === 'This Month') {
          const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          if (oDate < startOfMonth) return false;
        }
      }

      // 4. Search Query Filter (Order ID, Invoice #, Buyer Name/Email/Phone, Product Title)
      if (orderSearchQ.trim()) {
        const q = orderSearchQ.trim().toLowerCase();
        const invoiceNo = String(o.invoice_no || '').toLowerCase();
        const orderId = String(o._id || '').toLowerCase();
        const buyerName = String(o.user_id?.name || o.shipping_address_id?.full_name || '').toLowerCase();
        const buyerEmail = String(o.user_id?.email || o.shipping_address_id?.email || '').toLowerCase();
        const buyerPhone = String(o.shipping_address_id?.phone || o.phone || '').toLowerCase();
        const productTitles = (o.items || []).map(i => {
          const prod = i.product_id;
          return typeof prod === 'object' && prod !== null ? String(prod.title || '') : String(prod || '');
        }).join(' ').toLowerCase();

        const matches = invoiceNo.includes(q) ||
          orderId.includes(q) ||
          buyerName.includes(q) ||
          buyerEmail.includes(q) ||
          buyerPhone.includes(q) ||
          productTitles.includes(q);

        if (!matches) return false;
      }

      return true;
    });
  }, [sellerOrders, orderStatusFilter, orderPaymentFilter, orderDateFilter, orderSearchQ]);

  const ORDERS_PER_PAGE = 6;
  const totalOrdersPages = Math.ceil(filteredSellerOrders.length / ORDERS_PER_PAGE) || 1;
  const currentOrdersPage = Math.min(ordersPage, totalOrdersPages);
  const paginatedSellerOrders = useMemo(() => {
    const startIdx = (currentOrdersPage - 1) * ORDERS_PER_PAGE;
    return filteredSellerOrders.slice(startIdx, startIdx + ORDERS_PER_PAGE);
  }, [filteredSellerOrders, currentOrdersPage]);

  const updateOrderStatus = async (orderId, newStatus) => {
    setStatusUpdating(orderId);
    try {
      const response = await request(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await response.json();
      if (response.ok && payload.success) {
        setSellerOrders((prev) =>
          prev.map((o) =>
            o._id === orderId
              ? { ...o, order_status_id: { title: newStatus } }
              : o
          )
        );
        loadSellerStats();
      } else {
        alert(payload.message || 'Failed to update status');
      }
    } catch (err) {
      console.error('Status update error:', err);
    } finally {
      setStatusUpdating(null);
    }
  };

  useEffect(() => {
    loadSellerProducts();
    loadSellerOrders();
    loadSellerStats();
    loadAdminSettings();
    const orderInterval = setInterval(() => {
      loadSellerOrders();
      loadSellerStats();
    }, 10000);
    Promise.all([
      ['categories', 'categories'], ['subcategories', 'subcategories'], ['types', 'types'],
      ['brands', 'brands'], ['variants', 'variants'], ['variantOptions', 'variant-options']
    ].map(async ([key, endpoint]) => {
      const response = await request(`/api/catalog/${endpoint}`);
      const payload = await response.json();
      return [key, payload.data || []];
    })).then((entries) => {
      setCatalog(Object.fromEntries(entries));
      setCatalogReady(true);
    }).catch(() => {
      // Catalog management is optional; products can still be created without references.
    });

    return () => clearInterval(orderInterval);
  }, [user?.id]);

  useEffect(() => {
    if (!catalogReady) return;
    setProductForm((current) => normalizeProductHierarchy(catalog, current));
  }, [catalog, catalogReady]);

  const emptyProductForm = () => ({
    title: '', subtitle: '', description: '', condition: DEFAULT_PRODUCT_CONDITION, price: '', discount_type: '', discount_amount: '',
    type_id: '', brand_id: '', category_ids: [], subcategory_ids: [], variant_ids: [],
    variant_option_ids: [], status: 1, coverImageFile: null, moreImagesFiles: [], existingMoreImages: [],
    existingCoverImage: '', removeCoverImage: false
  });

  const openProductForm = (product = null) => {
    setProductError('');
    setRequestedBrandName('');
    setRequestedTypeName('');
    setShowNewCategoryInput(false);
    setShowNewSubcategoryInput(false);
    setShowNewVariantInput(false);
    setShowNewVariantOptionInput(false);
    setRequestedCategoryName('');
    setRequestedSubcategoryName('');
    setRequestedVariantName('');
    setRequestedVariantOptionName('');
    if (!product) { setProductForm(emptyProductForm()); return; }
    const ids = (values) => (values || []).map((value) => value?._id || value).filter(Boolean);
    const numericInputValue = (value) => {
      if (value === undefined || value === null || value === '') return '';
      const numericValue = toNumericValue(value);
      return Number.isFinite(numericValue) ? numericValue : '';
    };
    setProductForm({
      _id: product._id, title: product.title || '', subtitle: product.subtitle || '',
      condition: product.condition || DEFAULT_PRODUCT_CONDITION,
      description: product.description || '', price: numericInputValue(product.price), discount_type: product.discount_type || '',
      discount_amount: numericInputValue(product.discount_amount), type_id: product.type_id?._id || product.type_id || '',
      brand_id: product.brand_id?._id || product.brand_id || '', category_ids: ids(product.categories),
      subcategory_ids: ids(product.subcategories), variant_ids: ids(product.variants),
      variant_option_ids: ids(product.variant_options), status: product.status ?? 0,
      coverImageFile: null, moreImagesFiles: [], existingMoreImages: product.more_images || [],
      existingCoverImage: product.cover_image || '', removeCoverImage: false
    });
  };

  const handleAddProduct = () => openProductForm();

  const submitProduct = async (event) => {
    event.preventDefault();
    setProductError('');
    if (!catalogReady) {
      setProductError('The product catalog is still loading. Please wait before saving.');
      return;
    }

    const isBrandReq = productForm.brand_id === 'new_brand_request';
    const isTypeReq = productForm.type_id === 'new_type_request';
    const hasNewCat = (productForm.category_ids || []).some(id => id.startsWith('new_request_temp_'));
    const hasNewSub = (productForm.subcategory_ids || []).some(id => id.startsWith('new_request_temp_'));
    const hasNewVar = (productForm.variant_ids || []).some(id => id.startsWith('new_request_temp_'));
    const hasNewOpt = (productForm.variant_option_ids || []).some(id => id.startsWith('new_request_temp_'));
    const isCatalogRequest = isBrandReq || isTypeReq || hasNewCat || hasNewSub || hasNewVar || hasNewOpt;

    if (!isCatalogRequest) {
      const normalizedForm = normalizeProductHierarchy(catalog, productForm);
      if (normalizedForm !== productForm) {
        setProductForm(normalizedForm);
        setProductError('Some selections no longer match the catalog hierarchy. Please review the updated form.');
        return;
      }
    }

    const data = new FormData();

    if (isCatalogRequest) {
      const requestsToSubmit = [];
      if (productForm.brand_id === 'new_brand_request' && requestedBrandName) {
        requestsToSubmit.push({ type: 'brand', val: requestedBrandName, refs: {} });
      }
      if (productForm.type_id === 'new_type_request' && requestedTypeName) {
        const parentBrand = productForm.brand_id === 'new_brand_request'
          ? 'new_request_temp_' + requestedBrandName
          : productForm.brand_id;
        requestsToSubmit.push({ type: 'type', val: requestedTypeName, refs: { brand_id: parentBrand } });
      }
      if (showNewCategoryInput && requestedCategoryName) {
        const parentType = productForm.type_id === 'new_type_request'
          ? 'new_request_temp_' + requestedTypeName
          : productForm.type_id;
        requestsToSubmit.push({ type: 'category', val: requestedCategoryName, refs: { type_id: parentType } });
      }
      if (showNewSubcategoryInput && requestedSubcategoryName) {
        const parentCat = productForm.category_ids.find(id => id.startsWith('new_request_temp_'))
          || productForm.category_ids.find(id => !id.startsWith('new_request_temp_'));
        requestsToSubmit.push({ type: 'subcategory', val: requestedSubcategoryName, refs: { category_id: parentCat || '' } });
      }
      if (showNewVariantInput && requestedVariantName) {
        const parentType = productForm.type_id === 'new_type_request'
          ? 'new_request_temp_' + requestedTypeName
          : productForm.type_id;
        requestsToSubmit.push({ type: 'variant', val: requestedVariantName, refs: { type_id: parentType || '', category_id: productForm.category_ids[0] || '' } });
      }
      if (showNewVariantOptionInput && requestedVariantOptionName) {
        const parentVar = productForm.variant_ids.find(id => id.startsWith('new_request_temp_'))
          || productForm.variant_ids.find(id => !id.startsWith('new_request_temp_'));
        requestsToSubmit.push({ type: 'variant_option', val: requestedVariantOptionName, refs: { variant_id: parentVar || '' } });
      }

      const cleanProductData = {
        _id: productForm._id || undefined,
        title: productForm.title,
        subtitle: productForm.subtitle,
        description: productForm.description,
        condition: productForm.condition,
        price: productForm.price,
        discount_type: productForm.discount_type,
        discount_amount: productForm.discount_type ? (productForm.discount_amount || 0) : 0,
        status: productForm.status,
        brand_id: productForm.brand_id === 'new_brand_request' ? '' : productForm.brand_id,
        type_id: productForm.type_id === 'new_type_request' ? '' : productForm.type_id,
        category_ids: productForm.category_ids,
        subcategory_ids: productForm.subcategory_ids,
        variant_ids: productForm.variant_ids,
        variant_option_ids: productForm.variant_option_ids,
      };

      try {
        for (const reqObj of requestsToSubmit) {
          const reqData = new FormData();
          reqData.append('request_type', reqObj.type);
          reqData.append('requested_value', reqObj.val);
          reqData.append('parent_references', JSON.stringify(reqObj.refs));
          reqData.append('product_data', JSON.stringify(cleanProductData));

          if (productForm.coverImageFile) reqData.append('cover_image', productForm.coverImageFile);
          if (productForm._id && productForm.removeCoverImage && !productForm.coverImageFile) reqData.append('remove_cover_image', '1');
          if (productForm._id) reqData.append('existing_more_images', JSON.stringify(productForm.existingMoreImages || []));
          (productForm.moreImagesFiles || []).forEach((file) => reqData.append('more_images', file));

          const response = await request('/api/catalog/requests', { method: 'POST', body: reqData });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.message || 'Could not save catalog request');
        }

        setProductForm(null);
        setSellerNotification({
          message: 'Your new catalog addition requests have been sent to the admin for approval. Once approved, your product will be updated/listed.',
          type: 'success'
        });
      } catch (error) {
        setProductError(error.message || 'Could not save catalog requests');
      }
    } else {
      const data = new FormData();
      const fields = ['title', 'subtitle', 'description', 'condition', 'price', 'type_id', 'brand_id', 'status'];
      fields.forEach((key) => {
        const value = productForm[key];
        if (value !== undefined && value !== null) data.append(key, value);
      });
      ['category_ids', 'subcategory_ids', 'variant_ids', 'variant_option_ids'].forEach((key) => {
        data.append(key, JSON.stringify(productForm[key] || []));
      });
      data.append('discount_type', productForm.discount_type || '');
      data.append('discount_amount', productForm.discount_type ? (productForm.discount_amount || 0) : 0);

      if (productForm.coverImageFile) data.append('cover_image', productForm.coverImageFile);
      if (productForm._id && productForm.removeCoverImage && !productForm.coverImageFile) data.append('remove_cover_image', '1');
      if (productForm._id) data.append('existing_more_images', JSON.stringify(productForm.existingMoreImages || []));
      (productForm.moreImagesFiles || []).forEach((file) => data.append('more_images', file));

      try {
        const url = productForm._id ? `/api/products/${productForm._id}` : '/api/products';
        const method = productForm._id ? 'PUT' : 'POST';
        const response = await request(url, { method, body: data });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || 'Could not save product');
        setProductForm(null);
        await loadSellerProducts();
      } catch (error) {
        setProductError(error.message || 'Could not save product');
      }
    }
  };

  const deleteProduct = async (product) => {
    if (!window.confirm(`Delete "${product.title}"? This cannot be undone.`)) return;
    try {
      const response = await request(`/api/products/${product._id}`, { method: 'DELETE' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Could not delete product');
      await loadSellerProducts();
    } catch (error) {
      setProductError(error.message || 'Could not delete product');
    }
  };

  const productRows = products.filter((product) =>
    (product.title || '').toLowerCase().includes(searchQ.toLowerCase())
  );
  // Inventory is intentionally independent of the product search so it stays a
  // complete view of the same seller-owned products loaded for My Products.
  const inventoryProducts = products;

  const updateListingStatus = async (productId, newStatus) => {
    try {
      const response = await request(`/api/products/${productId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Could not update status');
      // Optimistically update local state
      setProducts((prev) => prev.map((p) =>
        String(p._id) === String(productId) ? { ...p, status: newStatus } : p
      ));
    } catch (error) {
      setProductError(error.message || 'Could not update listing status');
    }
  };

  useEffect(() => {
    localStorage.setItem('resellia_dashboard_theme', dashboardTheme);
  }, [dashboardTheme]);

  const toggleTheme = () => {
    const nextTheme = dashboardTheme === 'dark' ? 'light' : 'dark';
    if (typeof onThemeChange === 'function') onThemeChange(nextTheme);
    else setLocalTheme(nextTheme);
  };

  const displayName = user?.name || 'Seller';
  const firstName = displayName.split(' ')[0];
  const avatarLetter = displayName.charAt(0).toUpperCase();
  const userAvatarUrl = (() => {
    if (!user?.avatar) return null;
    if (/^(data:|https?:\/\/)/i.test(user.avatar)) return user.avatar;
    return getAssetUrl(user.avatar);
  })();
  const sellerRole = Array.isArray(user?.roles)
    ? (user.roles.includes('seller') ? 'Seller' : user.roles.join(', '))
    : (user?.role === 'seller' ? 'Seller' : user?.role || 'Seller');

  const handleSwitchToBuyer = () => {
    localStorage.setItem('resellia_active_workspace', 'buyer');
    if (typeof onSwitchToBuyer === 'function') {
      onSwitchToBuyer();
    }
    navigate('/buyer');
  };

  const productHierarchy = getProductHierarchy(catalog, productForm);
  const updateProductHierarchy = (changes) => {
    setProductForm((current) => normalizeProductHierarchy(catalog, { ...current, ...changes }));
  };

  return (
    <div className={`sd-shell sd-theme-${dashboardTheme} dashboard-theme-${dashboardTheme}`}>

      {/* ── Seller Blocked Screen ───────────────────────────────────── */}
      {user?.isBlocked && (
        <div className="sd-blocked-overlay">
          <div className="sd-blocked-card">
            <div className="sd-blocked-icon">🚫</div>
            <h1 className="sd-blocked-title">Account Suspended</h1>
            <p className="sd-blocked-subtitle">
              Your seller account has been automatically blocked due to receiving <strong>3 negative reviews</strong>.
            </p>
            <div className="sd-blocked-details">
              <div className="sd-blocked-detail-row">
                <span className="sd-blocked-detail-label">Warning Count</span>
                <span className="sd-blocked-detail-value sd-blocked-warn-badge">{user.warningCount || 3} / 3</span>
              </div>
              <div className="sd-blocked-detail-row">
                <span className="sd-blocked-detail-label">Account Status</span>
                <span className="sd-blocked-detail-value" style={{ color: '#ff4d4d', fontWeight: 700 }}>BLOCKED</span>
              </div>
              {user.blockedAt && (
                <div className="sd-blocked-detail-row">
                  <span className="sd-blocked-detail-label">Blocked On</span>
                  <span className="sd-blocked-detail-value">{new Date(user.blockedAt).toLocaleDateString()}</span>
                </div>
              )}
            </div>
            <div className="sd-blocked-actions">
              <p className="sd-blocked-help">
                All your products have been hidden from the marketplace. Please contact the admin to appeal and have your account reviewed.
              </p>
              <a href="mailto:admin@resellia.com" className="sd-blocked-contact-btn">
                📧 Contact Support
              </a>
              <button
                type="button"
                className="sd-blocked-logout-btn"
                onClick={handleLogout}
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Warning Banner (Warning 1 or 2, not yet blocked) ────────── */}
      {!user?.isBlocked && user?.warningCount > 0 && (
        <div className={`sd-warning-banner sd-warning-banner--level${Math.min(user.warningCount, 2)}`}>
          <span className="sd-warning-banner-icon">{user.warningCount === 1 ? '⚠️' : '🔴'}</span>
          <div className="sd-warning-banner-text">
            <strong>
              {user.warningCount === 1
                ? 'Warning 1 of 3: First Negative Review'
                : 'Warning 2 of 3: Second Negative Review — Final Warning Before Block'}
            </strong>
            <span>
              {user.warningCount === 1
                ? ' A buyer left a negative review on your product. Please improve product quality to avoid further warnings.'
                : ' You have received a second negative review. One more will automatically block your account.'}
            </span>
          </div>
        </div>
      )}


      <aside className={`sd-sidebar ${isSidebarOpen ? 'sd-sidebar--open' : 'sd-sidebar--closed'}`}>
        <div className="sd-brand">
          <span className="sd-brand-crown" aria-hidden="true">⬢</span>
          <span className="sd-brand-name">ReSellia</span>
          <button
            type="button"
            className="sd-sidebar-close-btn"
            onClick={() => setIsSidebarOpen(false)}
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        <button
          type="button"
          className="sd-view-selector"
          onClick={handleSwitchToBuyer}
          aria-label="Switch to Buyer View"
        >
          <span className="sd-view-selector-icon" aria-hidden="true">S</span>
          <span className="sd-view-selector-copy">
            <small>Current workspace</small>
            <strong>{t('sellerView') || 'Seller View'}</strong>
          </span>
          <span className="sd-view-selector-chevron" aria-hidden="true">›</span>
        </button>

        <nav className="sd-nav">
          <div className="sd-nav-section-label">{t('main') || 'Main'}</div>
          {navItems.map((item) => {
            const badgeValue = item.id === 'orders' ? sellerOrders.length : item.badge;
            // Handle basic translation mapping for sidebar labels
            const keyMap = {
              'Dashboard': 'dashboard',
              'My Products': 'myProducts',
              'Orders': 'orders',
              'Shipping': 'shipping',
              'Earnings': 'earnings',
              'Sales Analytics': 'salesAnalytics',
              'Customer Reviews': 'customerReviews',
              'Settings': 'settings',
              'Help Center': 'helpCenter'
            };
            const labelKey = keyMap[item.label] || item.label;

            return (
              <button
                key={item.id}
                type="button"
                className={`sd-nav-item${activeNav === item.id ? ' sd-nav-item--active' : ''}`}
                onClick={() => handleNavClick(item.id)}
              >
                <span className="sd-nav-icon">{item.icon}</span>
                <span className="sd-nav-label">{t(labelKey) || item.label}</span>
                {badgeValue > 0 ? <span className="sd-nav-badge">{badgeValue}</span> : null}
              </button>
            );
          })}

          <button type="button" className="sd-nav-item sd-nav-item--logout" onClick={handleLogout}>
            <span className="sd-nav-icon">↩</span>
            <span className="sd-nav-label">{t('logout') || 'Logout'}</span>
          </button>
        </nav>
      </aside>

      {/* ── Main ─────────────────────────────────────────────────────── */}
      <div className={`sd-main ${isSidebarOpen ? '' : 'sd-main--full'}`}>
        {/* Topbar */}
        <header className="sd-topbar">
          <div className="sd-search-wrap">
            <span className="sd-search-icon">🔍</span>
            <input
              type="text"
              className="sd-search-input"
              placeholder={t('searchPlaceholder') || 'Search products, orders, or buyers...'}
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
            />
          </div>
          <div className="sd-topbar-right">
            <button
              type="button"
              className="sd-theme-toggle"
              aria-label={`Switch to ${dashboardTheme === 'dark' ? 'light' : 'dark'} theme`}
              aria-pressed={dashboardTheme === 'light'}
              onClick={toggleTheme}
              title={`Switch to ${dashboardTheme === 'dark' ? 'light' : 'dark'} theme`}
            >
              <span aria-hidden="true">{dashboardTheme === 'dark' ? '☾' : '☀'}</span>
              <i aria-hidden="true" />
            </button>
            <NotificationCenter theme={dashboardTheme} />
            <div className="sd-topbar-user" aria-label={`${displayName} profile`}>
              <span className="sd-topbar-av" aria-hidden="true">
                <span className="sd-topbar-av-fallback">{avatarLetter}</span>
                {userAvatarUrl ? (
                  <img src={userAvatarUrl} alt="" className="sd-topbar-av-img" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                ) : null}
              </span>
              <span className="sd-topbar-profile-text">
                <span className="sd-topbar-name">{displayName}</span>
                <span className="sd-topbar-role">{sellerRole}</span>
              </span>
              <span className="sd-topbar-caret" aria-hidden="true">▾</span>
            </div>
          </div>
        </header>

        {/* Scrollable content */}
        <div className="sd-content">
          {sellerNotification.message && (
            <div style={{
              background: sellerNotification.type === 'error' ? '#dc3545' : '#28a745',
              color: '#fff',
              padding: '12px 20px',
              borderRadius: '8px',
              marginBottom: '20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontWeight: 'bold',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
            }}>
              <span>{sellerNotification.message}</span>
              <button
                onClick={() => setSellerNotification({ message: '', type: '' })}
                style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold' }}
              >
                ✕
              </button>
            </div>
          )}
          {/* Section: Dashboard Overview */}
          {activeNav === 'dashboard' && (
            <>
              {/* Hero */}
              <section className="sd-hero">
                <div className="sd-hero-copy">
                  <p className="sd-hero-kicker">{t('welcome')}, {firstName.toUpperCase()}!</p>
                  <h1 className="sd-hero-title">
                    {t('growBusiness')}
                  </h1>
                  <p className="sd-hero-sub">
                    Manage your products, track orders,<br />
                    and monitor your business performance.
                  </p>
                </div>
                <div className="sd-hero-img-wrap">
                  <img
                    src="https://images.unsplash.com/photo-1611085583191-a3b181a88401?w=700&q=80"
                    alt="Jewelry showcase"
                    className="sd-hero-img"
                  />
                  <div className="sd-hero-badge">ReSellia</div>
                </div>
              </section>

              {/* Stats */}
              <div className="sd-stats">
                {[
                  { icon: '▣', cls: '--purple', value: products.length, title: t('totalProducts'), sub: t('liveListings') || 'Your live listings', positive: false },
                  { icon: '📋', cls: '--orange', value: sellerOrders.filter(o => (o.order_status_id?.title || 'Pending') === 'Pending').length, title: t('pendingOrders'), sub: t('ordersToFulfill') || 'Orders to fulfill', positive: false },
                  { icon: '✓', cls: '--green', value: sellerStats.completedOrders, title: t('completedOrders'), sub: t('totalCompleted') || 'Total completed', positive: false },
                  { icon: '৳', cls: '--gold', value: formatPrice(sellerStats.monthlyRevenue), title: t('monthlyRevenue'), sub: t('currentMonthTotal') || 'Current month total', positive: true },
                  { icon: '⭐', cls: '--yellow', value: sellerStats.averageRating ? sellerStats.averageRating.toFixed(1) : '0.0', title: t('averageRating'), sub: t('fromReviews') || `From ${sellerStats.totalReviews} review${sellerStats.totalReviews === 1 ? '' : 's'}`, positive: false, star: true },
                ].map((s, i) => (
                  <div key={i} className="sd-stat-card">
                    <div className={`sd-stat-icon sd-stat-icon${s.cls}`}>{s.icon}</div>
                    <div className="sd-stat-body">
                      <div className="sd-stat-value">
                        {s.value}
                        {s.star && <span style={{ color: '#f5a623', fontSize: '18px', marginLeft: '4px' }}>★</span>}
                      </div>
                      <div className="sd-stat-title">{s.title}</div>
                      <div className={`sd-stat-sub${s.positive ? ' sd-stat-positive' : ''}`}>{s.sub}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Row 1: Chart | Recent Orders | Earnings */}
              <div className="sd-row3">
                <div className="sd-panel">
                  <div className="sd-panel-hd">
                    <h3>{t('salesOverview')}</h3>
                    <select className="sd-select" value={salesPeriod} onChange={(e) => setSalesPeriod(e.target.value)}>
                      <option>{t('thisWeek') || 'This Week'}</option>
                      <option>{t('thisMonth') || 'This Month'}</option>
                      <option>{t('thisYear') || 'This Year'}</option>
                    </select>
                  </div>
                  <SalesChart
                    data={
                      salesPeriod === 'This Month'
                        ? (sellerStats.monthlyData || [])
                        : salesPeriod === 'This Year'
                          ? (sellerStats.yearlyData || [])
                          : (sellerStats.weeklyData || [])
                    }
                    todaySales={sellerStats.todaysSales || 0}
                    weekSales={sellerStats.thisWeekSales || 0}
                    monthSales={sellerStats.thisMonthSales || 0}
                    totalSales={sellerStats.totalSales || 0}
                  />
                </div>

                <div className="sd-panel sd-panel--col2">
                  <div className="sd-panel-hd">
                    <h3>{t('recentOrders') || 'Recent Orders'}</h3>
                    <button type="button" className="sd-link-btn" onClick={() => handleNavClick('orders')}>{t('viewAll') || 'View All'} →</button>
                  </div>
                  <div className="sd-table-wrap">
                    <table className="sd-table">
                      <thead>
                        <tr>
                          <th>{t('orderId') || 'Order ID'}</th><th>{t('buyer') || 'Buyer'}</th><th>{t('product') || 'Product'}</th><th>{t('amount') || 'Amount'}</th><th>{t('status') || 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sellerOrders.length > 0 ? (
                          sellerOrders.slice(0, 5).map((o) => {
                            const buyerName = o.user_id?.name || o.shipping_address_id?.full_name || 'Customer';
                            const initial = buyerName.charAt(0).toUpperCase();
                            const productTitles = (o.items || []).map(i => i.product_id?.title).filter(Boolean).join(', ') || 'Product';
                            const status = o.order_status_id?.title || 'Pending';
                            const rawTotal = o.total;
                            const totalNum = rawTotal && typeof rawTotal === 'object' && '$numberDecimal' in rawTotal
                              ? Number(rawTotal.$numberDecimal)
                              : Number(rawTotal || 0);
                            return (
                              <tr key={o._id}>
                                <td className="sd-order-id">#{o.invoice_no || String(o._id).slice(-6).toUpperCase()}</td>
                                <td>
                                  <div className="sd-buyer-cell">
                                    <div className="sd-mini-av">{initial}</div>
                                    <span>{buyerName}</span>
                                  </div>
                                </td>
                                <td>{productTitles}</td>
                                <td className="sd-amount">{formatPrice(totalNum)}</td>
                                <td><span className={`sd-badge ${statusCls(status)}`}>{status}</span></td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: '32px', opacity: 0.5 }}>
                              No recent orders yet
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="sd-panel">
                  <div className="sd-panel-hd">
                    <h3>{t('earningsOverview') || 'Earnings Overview'}</h3>
                    <button type="button" className="sd-icon-btn" onClick={() => handleNavClick('earnings')}>👁</button>
                  </div>
                  <div className="sd-earnings-list">
                    {[
                      { icon: '💸', cls: '--green', label: t('todaysEarnings') || "Today's Earnings", value: formatPrice(sellerStats.todaysEarnings) },
                      { icon: '📅', cls: '--blue', label: t('monthlyRevenue') || 'Monthly Revenue', value: formatPrice(sellerStats.monthlyRevenue) },
                      { icon: '💰', cls: '--purple', label: t('totalRevenue') || 'Total Revenue', value: formatPrice(sellerStats.totalRevenue) },
                      { icon: '⏳', cls: '--orange', label: t('pendingPayout') || 'Pending Payout', value: formatPrice(sellerStats.pendingPayout) },
                    ].map((e, i) => (
                      <div key={i} className="sd-earning-row">
                        <div className={`sd-earning-icon sd-earning-icon${e.cls}`}>{e.icon}</div>
                        <div>
                          <div className="sd-earning-label">{e.label}</div>
                          <div className="sd-earning-value">{e.value}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Lower dashboard */}
              <div className="sd-lower-grid">
                <div className="sd-panel sd-panel--col2">
                  <div className="sd-panel-hd">
                    <div className="sd-panel-hd-left">
                      <h3>My Products</h3>
                      <button type="button" className="sd-link-btn" onClick={() => handleNavClick('products')}>View All →</button>
                    </div>
                    <button type="button" className="sd-btn-sm" onClick={handleAddProduct}>+ Add Product</button>
                  </div>
                  {productLoading ? <div className="sd-product-state">Loading your products...</div> : productRows.length === 0 ? <div className="sd-product-state">No products found.</div> : (
                    <div className="sd-product-card-grid">
                      {productRows.slice(0, 4).map((product) => (
                        <ProductCard key={product._id} product={product} showCondition onEdit={openProductForm} onDelete={deleteProduct} />
                      ))}
                    </div>
                  )}
                </div>

                <div className="sd-panel sd-panel--listing-status">
                  <div className="sd-panel-hd">
                    <h3>Listing Status</h3>
                  </div>
                  <div className="sd-listing-status-list">
                    {productLoading ? (
                      <div className="sd-inv-empty">Loading...</div>
                    ) : inventoryProducts.length === 0 ? (
                      <div className="sd-inv-empty">No products yet.</div>
                    ) : inventoryProducts.slice(0, 6).map((product) => (
                      <ListingStatusRow
                        key={product._id}
                        product={product}
                        onStatusChange={updateListingStatus}
                      />
                    ))}
                  </div>
                </div>

                <div className="sd-lower-stack">
                  <div className="sd-panel">
                    <div className="sd-panel-hd">
                      <h3>Customer Reviews</h3>
                      <button type="button" className="sd-link-btn" onClick={() => handleNavClick('reviews')}>View All →</button>
                    </div>
                    <div className="sd-reviews">
                      {sellerStats.reviews && sellerStats.reviews.length > 0 ? (
                        sellerStats.reviews.slice(0, 4).map((r, i) => (
                          <div key={r._id || i} className="sd-review-item">
                            <div className="sd-mini-av">{r.av}</div>
                            <div className="sd-review-body">
                              <div className="sd-review-hd">
                                <span className="sd-review-name">{r.name}</span>
                                <Stars n={r.rating} />
                              </div>
                              <p className="sd-review-text">{r.text}</p>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p style={{ textAlign: 'center', padding: '24px', opacity: 0.5 }}>
                          No customer reviews yet.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Section: My Products */}
          {activeNav === 'products' && (
            <div className="sd-section-wrap">
              <div className="sd-panel-hd">
                <div>
                  <h2 className="sd-section-title">My Products</h2>
                  <p className="sd-section-sub">Manage your product catalog, prices, stock, and listings.</p>
                </div>
                <button type="button" className="sd-btn-sm" onClick={handleAddProduct}>+ Add New Product</button>
              </div>

              {productLoading ? (
                <div className="sd-product-state">Loading your products...</div>
              ) : productRows.length === 0 ? (
                <div className="sd-product-state">No products listed yet. Click "+ Add New Product" to create your first listing!</div>
              ) : (
                <div className="sd-product-card-grid">
                  {productRows.map((product) => (
                    <ProductCard key={product._id} product={product} showCondition onEdit={openProductForm} onDelete={deleteProduct} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section: Categories */}
          {activeNav === 'categories' && (
            <div className="sd-section-wrap">
              <div className="sd-panel-hd">
                <div>
                  <h2 className="sd-section-title">Product Categories</h2>
                  <p className="sd-section-sub">Overview of active categories, subcategories, and product types.</p>
                </div>
              </div>

              <div className="sd-categories-grid">
                <div className="sd-panel">
                  <h3>Categories ({catalog.categories?.length || 0})</h3>
                  <div className="sd-chip-list">
                    {catalog.categories?.map((cat) => (
                      <span key={cat._id} className="sd-cat-chip">🏷 {cat.title}</span>
                    ))}
                  </div>
                </div>

                <div className="sd-panel">
                  <h3>Subcategories ({catalog.subcategories?.length || 0})</h3>
                  <div className="sd-chip-list">
                    {catalog.subcategories?.map((sub) => (
                      <span key={sub._id} className="sd-cat-chip">📂 {sub.title}</span>
                    ))}
                  </div>
                </div>

                <div className="sd-panel">
                  <h3>Product Types ({catalog.types?.length || 0})</h3>
                  <div className="sd-chip-list">
                    {catalog.types?.map((t) => (
                      <span key={t._id} className="sd-cat-chip">💎 {t.title}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section: Product Variants */}
          {activeNav === 'variants' && (
            <div className="sd-section-wrap">
              <div className="sd-panel-hd">
                <div>
                  <h2 className="sd-section-title">Product Variants & Options</h2>
                  <p className="sd-section-sub">Manage size options, metals, colors, and variant specifications.</p>
                </div>
              </div>

              <div className="sd-categories-grid">
                <div className="sd-panel">
                  <h3>Variants ({catalog.variants?.length || 0})</h3>
                  <div className="sd-chip-list">
                    {catalog.variants?.map((v) => (
                      <span key={v._id} className="sd-cat-chip">⊞ {v.title}</span>
                    ))}
                  </div>
                </div>

                <div className="sd-panel">
                  <h3>Variant Options ({catalog.variantOptions?.length || 0})</h3>
                  <div className="sd-chip-list">
                    {catalog.variantOptions?.map((opt) => (
                      <span key={opt._id} className="sd-cat-chip">▪ {opt.title} ({opt.value})</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section: Orders */}
          {activeNav === 'orders' && (
            <div className="sd-section-wrap">
              <div className="sd-panel-hd" style={{ marginBottom: '16px' }}>
                <div>
                  <h2 className="sd-section-title">Customer Orders ({filteredSellerOrders.length})</h2>
                  <p className="sd-section-sub">Track order fulfillment, shipment statuses, and buyer details.</p>
                </div>
              </div>

              {/* Status Summary Cards (7 real DB count cards) */}
              <div className="sd-orders-summary-grid">
                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'All' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('All'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--blue">🛍️</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.total}</strong>
                    <span>Total Orders</span>
                  </div>
                </div>

                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'Pending' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('Pending'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--amber">🕒</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.pending}</strong>
                    <span>Pending</span>
                  </div>
                </div>

                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'Confirmed' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('Confirmed'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--purple">📄</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.confirmed}</strong>
                    <span>Confirmed</span>
                  </div>
                </div>

                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'Processing' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('Processing'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--gold">⚙️</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.processing}</strong>
                    <span>Processing</span>
                  </div>
                </div>

                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'Shipped' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('Shipped'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--cyan">🚚</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.shipped}</strong>
                    <span>Shipped</span>
                  </div>
                </div>

                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'Delivered' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('Delivered'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--green">✅</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.delivered}</strong>
                    <span>Delivered</span>
                  </div>
                </div>

                <div
                  className={`sd-orders-summary-card ${orderStatusFilter === 'Cancelled' ? 'active' : ''}`}
                  onClick={() => { setOrderStatusFilter('Cancelled'); setOrdersPage(1); }}
                >
                  <div className="sd-osc-icon sd-osc-icon--red">❌</div>
                  <div className="sd-osc-info">
                    <strong>{orderCounts.cancelled}</strong>
                    <span>Cancelled</span>
                  </div>
                </div>
              </div>

              {/* Filters Bar */}
              <div className="sd-orders-filters-bar">
                <div className="sd-filter-input-wrap">
                  <span className="sd-filter-icon">🔍</span>
                  <input
                    type="text"
                    placeholder="Search by order ID, buyer, or product..."
                    value={orderSearchQ}
                    onChange={(e) => { setOrderSearchQ(e.target.value); setOrdersPage(1); }}
                  />
                </div>

                <select
                  className="sd-filter-select"
                  value={orderStatusFilter}
                  onChange={(e) => { setOrderStatusFilter(e.target.value); setOrdersPage(1); }}
                >
                  <option value="All">All Status</option>
                  <option value="Pending">Pending</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Processing">Processing</option>
                  <option value="Shipped">Shipped</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Cancelled">Cancelled</option>
                </select>

                <select
                  className="sd-filter-select"
                  value={orderPaymentFilter}
                  onChange={(e) => { setOrderPaymentFilter(e.target.value); setOrdersPage(1); }}
                >
                  <option value="All">All Payment</option>
                  <option value="Cash on Delivery">Cash on Delivery</option>
                  <option value="Online">Online Payment</option>
                </select>

                <select
                  className="sd-filter-select"
                  value={orderDateFilter}
                  onChange={(e) => { setOrderDateFilter(e.target.value); setOrdersPage(1); }}
                >
                  <option value="All Time">Select Date Range</option>
                  <option value="Today">Today</option>
                  <option value="Last 7 Days">Last 7 Days</option>
                  <option value="Last 30 Days">Last 30 Days</option>
                  <option value="This Month">This Month</option>
                </select>
              </div>

              {/* Table Panel */}
              <div className="sd-panel">
                <div className="sd-table-wrap">
                  <table className="sd-table">
                    <thead>
                      <tr>
                        <th>ORDER</th>
                        <th>BUYER</th>
                        <th>ITEMS</th>
                        <th>SUBTOTAL</th>
                        <th>SHIPPING</th>
                        <th>COMMISSION (10%)</th>
                        <th>NET PAYOUT</th>
                        <th>STATUS</th>
                        <th>PAYMENT</th>
                        <th>DATE & TIME</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedSellerOrders.length > 0 ? (
                        paginatedSellerOrders.map((o) => {
                          const buyerName = o.user_id?.name || o.shipping_address_id?.full_name || 'Customer';
                          const buyerEmail = o.user_id?.email || o.shipping_address_id?.email || '';
                          const buyerPhone = o.shipping_address_id?.phone || o.phone || '';
                          const initial = buyerName.charAt(0).toUpperCase();

                          const itemsList = o.items || [];
                          const firstProduct = itemsList[0]?.product_id || {};
                          const firstProductDisplay = getProductDisplayFields(firstProduct);
                          const firstProductId = firstProductDisplay.id || (typeof firstProduct === 'string' ? firstProduct : (firstProduct?._id || ''));

                          const status = o.order_status_id?.title || 'Pending';

                          const sellerSubtotal = Math.round(Number(o.seller_subtotal?.$numberDecimal || o.seller_subtotal || o.subtotal?.$numberDecimal || o.subtotal || 0));
                          const shippingCost = Math.round(Number(o.shipping_cost?.$numberDecimal || o.shipping_cost || 0));
                          const adminCommission = Math.round(Number(o.admin_commission?.$numberDecimal || o.admin_commission || (sellerSubtotal * 0.10)));
                          const sellerPayout = Math.round(Number(o.seller_payout?.$numberDecimal || o.seller_payout || (sellerSubtotal + shippingCost - adminCommission)));

                          const paymentMethodText = o.payment_method || o.payment_id?.payment_method || 'Cash on Delivery';
                          const paymentStatusStr = o.payment_status || o.payment_id?.status || 'Pending';
                          const orderDate = new Date(o.createdAt || o.purchase_datetime || Date.now());
                          const formattedDateStr = orderDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                          const formattedTimeStr = orderDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

                          const isUpdating = statusUpdating === o._id;

                          const nextStatuses = {
                            Pending: ['Confirmed', 'Cancelled'],
                            Confirmed: ['Processing', 'Cancelled'],
                            Processing: ['Shipped', 'Cancelled'],
                            Shipped: ['Delivered'],
                            Delivered: [],
                            Cancelled: [],
                          };
                          const actions = nextStatuses[status] || [];

                          return (
                            <tr key={o._id}>
                              <td>
                                <div
                                  className="sd-order-id-col"
                                  style={{ cursor: 'pointer' }}
                                  onClick={(e) => { e.stopPropagation(); setSelectedOrderForModal(o); }}
                                  title="View order details"
                                >
                                  <strong>#{o.invoice_no || String(o._id).slice(-8).toUpperCase()}</strong>
                                  <small>Invoice: {o.invoice_no || o._id}</small>
                                </div>
                              </td>

                              <td>
                                <div className="sd-buyer-cell">
                                  <div className="sd-mini-av">{initial}</div>
                                  <div className="sd-buyer-info">
                                    <strong>{buyerName}</strong>
                                    {buyerEmail && <small>{buyerEmail}</small>}
                                    {buyerPhone && <small>{buyerPhone}</small>}
                                  </div>
                                </div>
                              </td>

                              <td>
                                <div className="sd-order-item-cell">
                                  <img
                                    src={firstProductDisplay.coverImage}
                                    alt={firstProductDisplay.title}
                                    className="sd-order-item-thumb"
                                    style={{ cursor: firstProductId ? 'pointer' : 'default' }}
                                    onClick={() => {
                                      if (firstProductId) navigate(`/products/${firstProductId}`);
                                    }}
                                    onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                                  />
                                  <div className="sd-order-item-copy">
                                    <span className="sd-item-count-badge">
                                      {itemsList.length > 1 ? `${itemsList.length} Items` : '1 Item'}
                                    </span>
                                    <div
                                      className="sd-item-title-text"
                                      style={{ cursor: firstProductId ? 'pointer' : 'default' }}
                                      onClick={() => {
                                        if (firstProductId) navigate(`/products/${firstProductId}`);
                                      }}
                                    >
                                      {firstProductDisplay.title}
                                    </div>
                                    <button
                                      type="button"
                                      className="sd-view-items-btn"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSelectedOrderForModal(o);
                                      }}
                                    >
                                      View {itemsList.length > 1 ? 'items' : 'item'}
                                    </button>
                                  </div>
                                </div>
                              </td>

                              <td>৳{sellerSubtotal.toLocaleString()}</td>
                              <td>৳{shippingCost.toLocaleString()}</td>
                              <td style={{ color: '#ef4444' }}>-৳{adminCommission.toLocaleString()}</td>
                              <td style={{ color: '#10b981', fontWeight: 700 }}>৳{sellerPayout.toLocaleString()}</td>
                              <td><span className={`sd-badge ${statusCls(status)}`}>{status}</span></td>
                              <td>
                                <span className="sd-payment-text">{paymentMethodText}</span>
                                {paymentStatusStr && (
                                  <small style={{ display: 'block', fontSize: '11px', marginTop: '2px', color: paymentStatusStr === 'Paid' ? '#10b981' : (paymentStatusStr === 'Cancelled' || paymentStatusStr === 'Refunded' ? '#ef4444' : '#f59e0b'), fontWeight: 600 }}>
                                    {paymentStatusStr === 'Paid' && (paymentMethodText.toLowerCase().includes('cash') || paymentMethodText.toLowerCase().includes('cod')) ? 'Paid/Collected' : paymentStatusStr}
                                  </small>
                                )}
                              </td>
                              <td>
                                <div className="sd-datetime-col">
                                  <span>{formattedDateStr}</span>
                                  <small>{formattedTimeStr}</small>
                                </div>
                              </td>
                              <td>
                                <div className="sd-order-actions-cell">
                                  <button
                                    type="button"
                                    className="sd-view-btn"
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedOrderForModal(o); }}
                                    title="View order details"
                                  >
                                    👁 View
                                  </button>
                                  {actions.map((s) => (
                                    <button
                                      key={s}
                                      type="button"
                                      className={`sd-action-btn sd-action-btn--${s.toLowerCase()}`}
                                      disabled={isUpdating}
                                      onClick={() => updateOrderStatus(o._id, s)}
                                    >
                                      {isUpdating ? '...' : s}
                                    </button>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={11} style={{ textAlign: 'center', padding: '40px', opacity: 0.6 }}>
                            No orders match the selected filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                {filteredSellerOrders.length > 0 && (
                  <div className="sd-pagination-footer">
                    <div className="sd-pagination-info">
                      Showing {((currentOrdersPage - 1) * ORDERS_PER_PAGE) + 1} to {Math.min(currentOrdersPage * ORDERS_PER_PAGE, filteredSellerOrders.length)} of {filteredSellerOrders.length} orders
                    </div>
                    <div className="sd-pagination-btns">
                      <button
                        type="button"
                        className="sd-page-nav-btn"
                        disabled={currentOrdersPage <= 1}
                        onClick={() => setOrdersPage(p => Math.max(1, p - 1))}
                      >
                        ‹
                      </button>

                      {Array.from({ length: totalOrdersPages }, (_, idx) => idx + 1).map((pg) => (
                        <button
                          key={pg}
                          type="button"
                          className={`sd-page-num-btn ${pg === currentOrdersPage ? 'active' : ''}`}
                          onClick={() => setOrdersPage(pg)}
                        >
                          {pg}
                        </button>
                      ))}

                      <button
                        type="button"
                        className="sd-page-nav-btn"
                        disabled={currentOrdersPage >= totalOrdersPages}
                        onClick={() => setOrdersPage(p => Math.min(totalOrdersPages, p + 1))}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section: Shipping */}
          {activeNav === 'shipping' && (() => {
            const pendingShipmentCount = sellerOrders.filter(o => {
              const st = (o.order_status_id?.title || '').toLowerCase();
              return st.includes('pending') || st.includes('processing') || st.includes('confirmed');
            }).length;

            const readyToShipCount = sellerOrders.filter(o => {
              const st = (o.order_status_id?.title || '').toLowerCase();
              return st.includes('ready') || st.includes('shipped') || st.includes('way');
            }).length;

            const deliveredCount = sellerOrders.filter(o => {
              const st = (o.order_status_id?.title || '').toLowerCase();
              return st.includes('delivered');
            }).length;

            return (
              <div className="sd-section-wrap">
                <div className="sd-panel-hd" style={{ marginBottom: '20px' }}>
                  <div>
                    <h2 className="sd-section-title">Shipping & Delivery Settings</h2>
                    <p className="sd-section-sub">Manage your shipping methods, delivery rates, and shipments.</p>
                  </div>
                </div>

                {/* 3 Top Shipping Method Cards */}
                <div className="sd-shipping-grid-top">
                  {/* Standard Shipping Card */}
                  <div className="sd-shipping-card">
                    <div className="sd-shipping-card-left">
                      <div className="sd-shipping-icon-badge">📦</div>
                      <div className="sd-shipping-card-info">
                        <h4>Standard Shipping</h4>
                        <p>Delivery in 2–4 business days</p>
                        <div className="sd-shipping-card-price">৳{adminRates.standardRate} / order</div>
                      </div>
                    </div>
                    <span className="sd-badge-active">Active</span>
                  </div>

                  {/* Express Delivery Card */}
                  <div className="sd-shipping-card">
                    <div className="sd-shipping-card-left">
                      <div className="sd-shipping-icon-badge">⚡</div>
                      <div className="sd-shipping-card-info">
                        <h4>Express Delivery</h4>
                        <p>Delivery in 1–2 business days</p>
                        <div className="sd-shipping-card-price">৳{adminRates.expressRate} / order</div>
                      </div>
                    </div>
                    <span className="sd-badge-active">Active</span>
                  </div>

                  {/* Free Shipping Card */}
                  <div className="sd-shipping-card">
                    <div className="sd-shipping-card-left">
                      <div className="sd-shipping-icon-badge">🎁</div>
                      <div className="sd-shipping-card-info">
                        <h4>Free Shipping</h4>
                        <p>{adminRates.freeShippingEnabled ? `Orders over ৳${adminRates.freeShippingThreshold.toLocaleString()}` : 'Controlled by Admin policy'}</p>
                        <div className="sd-shipping-card-price" style={{ fontSize: '13px' }}>
                          {adminRates.freeShippingEnabled ? 'Admin Enabled' : 'Admin Disabled'}
                        </div>
                      </div>
                    </div>
                    {adminRates.freeShippingEnabled ? (
                      <span className="sd-badge-active">Active</span>
                    ) : (
                      <span style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', fontSize: '11px', fontWeight: 700, padding: '4px 10px', borderRadius: '20px' }}>
                        Disabled
                      </span>
                    )}
                  </div>
                </div>

                {/* Shipping Overview */}
                <div className="sd-shipping-overview">
                  <div className="sd-shipping-overview-hd">Shipping Overview</div>
                  <div className="sd-shipping-overview-grid">
                    <div className="sd-shipping-stat-card">
                      <div className="sd-shipping-icon-badge sd-stat-icon-blue">📦</div>
                      <div className="sd-shipping-stat-info">
                        <small>Pending Shipment</small>
                        <strong>{pendingShipmentCount}</strong>
                        <span>Orders</span>
                      </div>
                    </div>

                    <div className="sd-shipping-stat-card">
                      <div className="sd-shipping-icon-badge sd-stat-icon-amber">🕒</div>
                      <div className="sd-shipping-stat-info">
                        <small>Ready to Ship</small>
                        <strong>{readyToShipCount}</strong>
                        <span>Orders</span>
                      </div>
                    </div>

                    <div className="sd-shipping-stat-card">
                      <div className="sd-shipping-icon-badge sd-stat-icon-green">✅</div>
                      <div className="sd-shipping-stat-info">
                        <small>Delivered</small>
                        <strong>{deliveredCount}</strong>
                        <span>Orders</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recent Shipments Table */}
                <div className="sd-shipments-panel">
                  <div className="sd-shipments-hd">
                    <h3>Recent Shipments</h3>
                    <button type="button" className="sd-btn-view-all" onClick={() => setActiveNav('orders')}>
                      View All Shipments
                    </button>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table className="sd-shipments-table">
                      <thead>
                        <tr>
                          <th>Order ID</th>
                          <th>Buyer</th>
                          <th>Shipping Method</th>
                          <th>Delivery Address</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sellerOrders && sellerOrders.length > 0 ? (
                          sellerOrders.slice(0, 5).map((order) => {
                            const rawStatus = order.order_status_id?.title || 'Processing';
                            const statusLower = rawStatus.toLowerCase();

                            let statusPillClass = 'ready';
                            if (statusLower.includes('delivered')) statusPillClass = 'delivered';
                            else if (statusLower.includes('shipped') || statusLower.includes('way')) statusPillClass = 'on-way';

                            const addressObj = order.shipping_address_id || {};
                            const addressStr = [addressObj.city, addressObj.country || 'Bangladesh'].filter(Boolean).join(', ') || 'Dhaka, Bangladesh';

                            const isExpress = (order.shipping_method || '').toLowerCase().includes('express');
                            const buyerName = addressObj.full_name || order.user_id?.name || 'Buyer';
                            const buyerEmail = order.user_id?.email || 'buyer@example.com';

                            return (
                              <tr key={order._id}>
                                <td>
                                  <strong>#{order.invoice_no || order._id?.slice(-4)}</strong>
                                </td>
                                <td>
                                  <div className="sd-buyer-meta">
                                    <strong>{buyerName}</strong>
                                    <small>{buyerEmail}</small>
                                  </div>
                                </td>
                                <td>
                                  <span className={`sd-method-badge ${isExpress ? 'express' : ''}`}>
                                    {isExpress ? 'Express Delivery' : 'Standard Shipping'}
                                  </span>
                                </td>
                                <td>{addressStr}</td>
                                <td>
                                  <span className={`sd-status-pill ${statusPillClass}`}>
                                    {rawStatus}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan="5" style={{ textAlign: 'center', padding: '24px', opacity: 0.6 }}>
                              No recent shipments found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Section: Earnings */}
          {activeNav === 'earnings' && (() => {
            // Live Summary Card Data from sellerStats
            const todayEarn = Math.round(Number(sellerStats.todaysEarnings || sellerStats.todaysSales || 0));
            const monthRev = Math.round(Number(sellerStats.monthlyRevenue || sellerStats.thisMonthSales || 0));
            const totalRev = Math.round(Number(sellerStats.totalRevenue || sellerStats.totalSales || 0));
            const grossTotal = Math.round(Number(sellerStats.grossTotalRevenue || (totalRev > 0 ? totalRev / 0.90 : 0)));
            const totalComm = Math.round(Number(sellerStats.totalAdminCommission || (grossTotal * 0.10)));
            const pendingPay = Math.round(Number(sellerStats.pendingPayout || 0));

            // Live Payout Records derived from actual seller orders
            const livePayouts = (sellerOrders || []).map((o) => {
              const rawPayout = o.seller_payout !== undefined
                ? o.seller_payout
                : (o.seller_order_total !== undefined ? o.seller_order_total * 0.90 : o.total);
              const totalNum = Math.round(Number(rawPayout?.$numberDecimal || rawPayout || 0));

              const orderStatusStr = String(o.order_status_id?.title || o.status || 'Pending').trim();
              const paymentStatusStr = String(o.payment_id?.status || '').trim();

              let payoutStatus = 'Processing';
              const lowerOrder = orderStatusStr.toLowerCase();
              const lowerPay = paymentStatusStr.toLowerCase();
              const payMethod = String(o.payment_id?.payment_method || o.payment_method || '').toLowerCase();
              const isCOD = payMethod.includes('cash') || payMethod.includes('cod');

              if (lowerOrder === 'cancelled' || lowerPay === 'refunded' || lowerPay === 'failed') {
                payoutStatus = 'Cancelled';
              } else if (lowerPay === 'paid' || (lowerOrder === 'delivered' && isCOD)) {
                payoutStatus = 'Completed';
              } else if (lowerPay === 'pending') {
                payoutStatus = 'Pending';
              } else if (['processing', 'shipped', 'confirmed'].includes(lowerOrder)) {
                payoutStatus = 'Processing';
              } else {
                payoutStatus = orderStatusStr.charAt(0).toUpperCase() + orderStatusStr.slice(1);
              }

              const dt = new Date(o.createdAt || o.purchase_datetime || Date.now());
              const formattedDate = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
              return {
                id: `#PAYOUT-${o.invoice_no || String(o._id).slice(-4).toUpperCase()}`,
                date: formattedDate,
                amount: totalNum,
                status: payoutStatus,
                method: o.payment_id?.payment_method || o.payment_method || 'Bkash',
              };
            });

            const itemsPerPagePayout = 5;
            const totalPayoutItems = livePayouts.length;
            const totalPayoutPages = Math.max(Math.ceil(totalPayoutItems / itemsPerPagePayout), 1);
            const visiblePayouts = livePayouts.slice((payoutPage - 1) * itemsPerPagePayout, payoutPage * itemsPerPagePayout);

            // Live Recent Earnings derived from actual seller orders
            const liveEarnings = (sellerOrders || []).map((o) => {
              const firstItem = (o.items && o.items[0]) || {};
              const productTitles = (o.items || []).map(i => i.product_id?.title).filter(Boolean).join(', ') || 'Product Item';
              const img = firstItem.product_id?.cover_image
                ? getAssetUrl(firstItem.product_id.cover_image)
                : PRODUCT_IMAGE_PLACEHOLDER;
              const buyer = o.shipping_address_id?.full_name || o.user_id?.name || 'Customer';
              const rawTotal = o.seller_order_total !== undefined
                ? o.seller_order_total
                : (o.total && typeof o.total === 'object' && '$numberDecimal' in o.total ? Number(o.total.$numberDecimal) : Number(o.total || 0));
              const totalNum = Math.round(Number(rawTotal?.$numberDecimal || rawTotal || 0));
              const dt = new Date(o.createdAt || o.purchase_datetime || Date.now());
              const formattedDate = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

              // Real order status directly from database
              const rawStatus = String(o.order_status_id?.title || o.status || 'Pending').trim();
              const formattedStatus = rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);

              return {
                id: `#ORD-${o.invoice_no || String(o._id).slice(-6).toUpperCase()}`,
                image: img,
                title: productTitles,
                buyer,
                amount: totalNum,
                date: formattedDate,
                status: formattedStatus,
              };
            });

            const itemsPerPageRecent = 5;
            const totalRecentItems = liveEarnings.length;
            const totalRecentPages = Math.max(Math.ceil(totalRecentItems / itemsPerPageRecent), 1);
            const visibleRecent = liveEarnings.slice((recentEarningsPage - 1) * itemsPerPageRecent, recentEarningsPage * itemsPerPageRecent);

            // Dynamic Chart Data based on user selected earningsPeriod & sellerStats
            const activeChartData = (() => {
              if (earningsPeriod === 'This Week') return sellerStats.weeklyData || [];
              if (earningsPeriod === 'This Year') return sellerStats.yearlyData || [];
              return sellerStats.monthlyData || [];
            })();

            const maxChartVal = Math.max(...activeChartData.map((d) => Number(d.amount || 0)), 100);
            const svgWidth = 440;
            const svgHeight = 170;
            const padX = 35;
            const padY = 20;
            const count = activeChartData.length;

            const chartPoints = activeChartData.map((item, idx) => {
              const stepX = count > 1 ? (svgWidth - padX * 2) / (count - 1) : 0;
              const x = padX + idx * stepX;
              const y = svgHeight - padY - ((Number(item.amount || 0) / maxChartVal) * (svgHeight - padY * 2));
              return { x, y, label: item.day, amount: Number(item.amount || 0) };
            });

            const lineD = chartPoints.length > 0
              ? chartPoints.reduce((acc, pt, idx) => {
                if (idx === 0) return `M ${pt.x},${pt.y}`;
                const prev = chartPoints[idx - 1];
                const cpX = (prev.x + pt.x) / 2;
                return `${acc} C ${cpX},${prev.y} ${cpX},${pt.y} ${pt.x},${pt.y}`;
              }, '')
              : `M ${padX},${svgHeight - padY} L ${svgWidth - padX},${svgHeight - padY}`;

            const areaD = chartPoints.length > 0
              ? `${lineD} L ${chartPoints[chartPoints.length - 1].x},${svgHeight} L ${chartPoints[0].x},${svgHeight} Z`
              : `M ${padX},${svgHeight - padY} L ${svgWidth - padX},${svgHeight - padY} L ${svgWidth - padX},${svgHeight} L ${padX},${svgHeight} Z`;

            const totalOrdersCount = sellerOrders.length;
            const avgOrderVal = totalOrdersCount > 0 ? Math.round(totalRev / totalOrdersCount) : 0;

            return (
              <div className="sd-section-wrap sd-earnings-page">
                {/* Header */}
                <div className="sd-panel-hd">
                  <div>
                    <h2 className="sd-section-title">{t('earningsAndPayouts') || 'Earnings & Payouts'}</h2>
                    <p className="sd-section-sub">{t('earningsSub') || 'Detailed revenue statistics, payout records, and sales balance.'}</p>
                  </div>
                </div>

                {/* 4 Summary Cards */}
                <div className="sd-earnings-summary-grid">
                  {/* Today's Earnings */}
                  <div className="sd-earnings-card">
                    <div className="sd-earnings-icon-box sd-earnings-icon-box--green">৳</div>
                    <div className="sd-earnings-card-body">
                      <div className="sd-earnings-card-amount">৳{Math.round(todayEarn).toLocaleString()}</div>
                      <div className="sd-earnings-card-label">{t('todaysEarnings') || "Today's Earnings"}</div>
                    </div>
                  </div>

                  {/* Monthly Revenue */}
                  <div className="sd-earnings-card">
                    <div className="sd-earnings-icon-box sd-earnings-icon-box--blue">📅</div>
                    <div className="sd-earnings-card-body">
                      <div className="sd-earnings-card-amount">৳{Math.round(monthRev).toLocaleString()}</div>
                      <div className="sd-earnings-card-label">{t('monthlyRevenue') || 'Monthly Revenue'}</div>
                    </div>
                  </div>

                  {/* Total Revenue */}
                  <div className="sd-earnings-card">
                    <div className="sd-earnings-icon-box sd-earnings-icon-box--purple">💰</div>
                    <div className="sd-earnings-card-body">
                      <div className="sd-earnings-card-amount">৳{Math.round(totalRev).toLocaleString()}</div>
                      <div className="sd-earnings-card-label">{t('totalRevenue') || 'Total Revenue'}</div>
                    </div>
                  </div>

                  {/* Pending Payout */}
                  <div className="sd-earnings-card">
                    <div className="sd-earnings-icon-box sd-earnings-icon-box--gold">⏳</div>
                    <div className="sd-earnings-card-body">
                      <div className="sd-earnings-card-amount">৳{Math.round(pendingPay).toLocaleString()}</div>
                      <div className="sd-earnings-card-label">{t('pendingPayout') || 'Pending Payout'}</div>
                    </div>
                  </div>
                </div>

                {/* Middle Grid: Revenue Overview & Payout Records */}
                <div className="sd-earnings-mid-grid">
                  {/* Revenue Overview Card */}
                  <div className="sd-revenue-card">
                    <div className="sd-revenue-card-header">
                      <h3 className="sd-revenue-card-title">{t('revenueOverview') || 'Revenue Overview'}</h3>
                      <div className="sd-period-pills">
                        {['This Week', 'This Month', 'This Year'].map((pd) => (
                          <button
                            key={pd}
                            type="button"
                            className={`sd-period-btn ${earningsPeriod === pd ? 'sd-period-btn--active' : ''}`}
                            onClick={() => setEarningsPeriod(pd)}
                          >
                            {pd === 'This Week' ? (t('thisWeek') || 'This Week') : pd === 'This Month' ? (t('thisMonth') || 'This Month') : (t('thisYear') || 'This Year')}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* SVG Chart */}
                    <div className="sd-chart-container">
                      <svg className="sd-chart-svg" viewBox="0 0 480 220" preserveAspectRatio="none">
                        <defs>
                          <linearGradient id="goldGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#c8953f" stopOpacity="0.4" />
                            <stop offset="100%" stopColor="#c8953f" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {/* Y-Axis Gridlines */}
                        {[35, 70, 105, 140, 175, 205].map((yVal, idx) => (
                          <line key={idx} x1="30" y1={yVal} x2="470" y2={yVal} stroke="#1f232e" strokeDasharray="3 3" />
                        ))}

                        {/* Y-Axis Labels */}
                        <text x="5" y="38" fill="#72778a" fontSize="10">৳{Math.round(maxChartVal).toLocaleString()}</text>
                        <text x="5" y="73" fill="#72778a" fontSize="10">৳{Math.round(maxChartVal * 0.8).toLocaleString()}</text>
                        <text x="5" y="108" fill="#72778a" fontSize="10">৳{Math.round(maxChartVal * 0.6).toLocaleString()}</text>
                        <text x="5" y="143" fill="#72778a" fontSize="10">৳{Math.round(maxChartVal * 0.4).toLocaleString()}</text>
                        <text x="5" y="178" fill="#72778a" fontSize="10">৳{Math.round(maxChartVal * 0.2).toLocaleString()}</text>
                        <text x="5" y="208" fill="#72778a" fontSize="10">৳0</text>

                        {/* Area Gradient Fill */}
                        <path d={areaD} fill="url(#goldGradient)" />

                        {/* Chart Area Line */}
                        <path d={lineD} fill="none" stroke="#c8953f" strokeWidth="2.5" />

                        {/* Plot Dots & X Labels */}
                        {chartPoints.map((pt, idx) => (
                          <g key={idx}>
                            <circle cx={pt.x} cy={pt.y} r="4" fill="#e4b96a" stroke="#111318" strokeWidth="2" />
                            <text x={pt.x - 10} y="218" fill="#72778a" fontSize="10">{pt.label}</text>
                          </g>
                        ))}
                      </svg>
                    </div>

                    {/* Bottom Metric Stats */}
                    <div className="sd-chart-bottom-metrics">
                      <div className="sd-metric-item">
                        <span className="sd-metric-dot sd-metric-dot--green"></span>
                        <div>
                          <div className="sd-metric-val">৳{Math.round(totalRev).toLocaleString()}</div>
                          <div className="sd-metric-lbl">{t('sellerNetRevenue') || 'Seller Net Revenue'}</div>
                        </div>
                      </div>

                      <div className="sd-metric-item">
                        <span className="sd-metric-dot sd-metric-dot--blue"></span>
                        <div>
                          <div className="sd-metric-val">৳{Math.round(grossTotal).toLocaleString()}</div>
                          <div className="sd-metric-lbl">{t('grossOrderAmount') || 'Gross Order Amount'}</div>
                        </div>
                      </div>

                      <div className="sd-metric-item">
                        <span className="sd-metric-dot sd-metric-dot--purple"></span>
                        <div>
                          <div className="sd-metric-val">৳{Math.round(totalComm).toLocaleString()}</div>
                          <div className="sd-metric-lbl">{t('adminCommission') || 'Admin Commission (10%)'}</div>
                        </div>
                      </div>

                      <div className="sd-metric-item">
                        <span className="sd-metric-dot sd-metric-dot--orange"></span>
                        <div>
                          <div className="sd-metric-val">৳{Math.round(totalRev).toLocaleString()}</div>
                          <div className="sd-metric-lbl">{t('completedPayouts') || 'Completed Payouts'}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Payout Records Table Card */}
                  <div className="sd-table-card">
                    <div>
                      <div className="sd-table-card-header">
                        <h3 className="sd-table-card-title">{t('payoutRecords') || 'Payout Records'}</h3>
                        <button type="button" className="sd-link-view-all" onClick={() => { setIsAllPayoutsOpen(true); setPayoutModalPage(1); }}>{t('viewAll') || 'View All'}</button>
                      </div>

                      <div className="sd-custom-table-wrap">
                        <table className="sd-custom-table">
                          <thead>
                            <tr>
                              <th>{t('payoutId') || 'Payout ID'}</th>
                              <th>{t('date') || 'Date'}</th>
                              <th>{t('amount') || 'Amount'}</th>
                              <th>{t('status') || 'Status'}</th>
                              <th>{t('method') || 'Method'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visiblePayouts.length > 0 ? (
                              visiblePayouts.map((p) => (
                                <tr key={p.id}>
                                  <td style={{ fontWeight: 600 }}>{p.id}</td>
                                  <td>{p.date}</td>
                                  <td style={{ fontWeight: 600 }}>৳{Math.round(p.amount).toLocaleString()}</td>
                                  <td>
                                    <span className={`sd-status-badge sd-status-badge--${p.status.toLowerCase()}`}>
                                      {p.status}
                                    </span>
                                  </td>
                                  <td>{p.method}</td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan={5} style={{ textAlign: 'center', padding: '24px', opacity: 0.6 }}>
                                  No payout records found.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Pagination */}
                    <div className="sd-table-footer">
                      <div>
                        {totalPayoutItems > 0
                          ? `${t('showing') || 'Showing'} ${(payoutPage - 1) * itemsPerPagePayout + 1} ${t('to') || 'to'} ${Math.min(payoutPage * itemsPerPagePayout, totalPayoutItems)} ${t('of') || 'of'} ${totalPayoutItems}`
                          : `${t('showing') || 'Showing'} 0 ${t('to') || 'to'} 0 ${t('of') || 'of'} 0`}
                      </div>
                      <div className="sd-pagination-wrap">
                        <button
                          type="button"
                          className="sd-page-btn"
                          disabled={payoutPage === 1}
                          onClick={() => setPayoutPage((prev) => Math.max(prev - 1, 1))}
                        >
                          ‹
                        </button>
                        {Array.from({ length: totalPayoutPages }, (_, i) => i + 1).map((pg) => (
                          <button
                            key={pg}
                            type="button"
                            className={`sd-page-btn ${payoutPage === pg ? 'sd-page-btn--active' : ''}`}
                            onClick={() => setPayoutPage(pg)}
                          >
                            {pg}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="sd-page-btn"
                          disabled={payoutPage === totalPayoutPages}
                          onClick={() => setPayoutPage((prev) => Math.min(prev + 1, totalPayoutPages))}
                        >
                          ›
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Section: Recent Earnings Table Card */}
                <div className="sd-table-card" style={{ marginTop: '0px' }}>
                  <div>
                    <div className="sd-table-card-header">
                      <h3 className="sd-table-card-title">{t('recentEarnings') || 'Recent Earnings'}</h3>
                      <button type="button" className="sd-link-view-all" onClick={() => { setIsAllEarningsOpen(true); setEarningsModalPage(1); }}>{t('viewAll') || 'View All'}</button>
                    </div>

                    <div className="sd-custom-table-wrap">
                      <table className="sd-custom-table">
                        <thead>
                          <tr>
                            <th>{t('orderId') || 'Order ID'}</th>
                            <th>{t('product') || 'Product'}</th>
                            <th>{t('buyer') || 'Buyer'}</th>
                            <th>{t('amount') || 'Amount'}</th>
                            <th>{t('date') || 'Date'}</th>
                            <th>{t('status') || 'Status'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRecent.length > 0 ? (
                            visibleRecent.map((item, idx) => (
                              <tr key={idx}>
                                <td style={{ fontWeight: 600 }}>{item.id}</td>
                                <td>
                                  <div className="sd-product-flex-cell">
                                    <img
                                      src={item.image}
                                      alt={item.title}
                                      className="sd-product-thumb-img"
                                      onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                                    />
                                    <span>{item.title}</span>
                                  </div>
                                </td>
                                <td>{item.buyer}</td>
                                <td style={{ fontWeight: 600 }}>৳{Math.round(item.amount).toLocaleString()}</td>
                                <td>{item.date}</td>
                                <td>
                                  <span className={`sd-status-badge sd-status-badge--${item.status.toLowerCase()}`}>
                                    {item.status}
                                  </span>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', padding: '24px', opacity: 0.6 }}>
                                No recent earnings found.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Pagination */}
                  <div className="sd-table-footer">
                    <div>
                      {totalRecentItems > 0
                        ? `${t('showing') || 'Showing'} ${(recentEarningsPage - 1) * itemsPerPageRecent + 1} ${t('to') || 'to'} ${Math.min(recentEarningsPage * itemsPerPageRecent, totalRecentItems)} ${t('of') || 'of'} ${totalRecentItems}`
                        : `${t('showing') || 'Showing'} 0 ${t('to') || 'to'} 0 ${t('of') || 'of'} 0`}
                    </div>
                    <div className="sd-pagination-wrap">
                      <button
                        type="button"
                        className="sd-page-btn"
                        disabled={recentEarningsPage === 1}
                        onClick={() => setRecentEarningsPage((prev) => Math.max(prev - 1, 1))}
                      >
                        ‹
                      </button>
                      {Array.from({ length: totalRecentPages }, (_, i) => i + 1).map((pg) => (
                        <button
                          key={pg}
                          type="button"
                          className={`sd-page-btn ${recentEarningsPage === pg ? 'sd-page-btn--active' : ''}`}
                          onClick={() => setRecentEarningsPage(pg)}
                        >
                          {pg}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="sd-page-btn"
                        disabled={recentEarningsPage === totalRecentPages}
                        onClick={() => setRecentEarningsPage((prev) => Math.min(prev + 1, totalRecentPages))}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                </div>

                {/* Modal: View All Payout Records */}
                {isAllPayoutsOpen && (() => {
                  const filteredPayouts = livePayouts.filter((p) => {
                    const matchesSearch = !payoutModalSearch ||
                      p.id.toLowerCase().includes(payoutModalSearch.toLowerCase()) ||
                      p.date.toLowerCase().includes(payoutModalSearch.toLowerCase()) ||
                      p.method.toLowerCase().includes(payoutModalSearch.toLowerCase());
                    const matchesStatus = payoutModalStatusFilter === 'All' || p.status.toLowerCase() === payoutModalStatusFilter.toLowerCase();
                    return matchesSearch && matchesStatus;
                  });

                  const modalItemsPerPage = 10;
                  const modalTotalCount = filteredPayouts.length;
                  const modalTotalPages = Math.max(Math.ceil(modalTotalCount / modalItemsPerPage), 1);
                  const modalVisibleItems = filteredPayouts.slice((payoutModalPage - 1) * modalItemsPerPage, payoutModalPage * modalItemsPerPage);

                  return (
                    <div className="sd-modal-overlay" onClick={() => setIsAllPayoutsOpen(false)}>
                      <div className="sd-modal-container" onClick={(e) => e.stopPropagation()}>
                        <div className="sd-modal-header">
                          <h3>{t('payoutRecords') || 'Payout Records'} — All Transactions</h3>
                        </div>

                        <div className="sd-modal-toolbar">
                          <div className="sd-modal-search">
                            <span>🔍</span>
                            <input
                              type="text"
                              placeholder="Search Payout ID, date, or payment method..."
                              value={payoutModalSearch}
                              onChange={(e) => { setPayoutModalSearch(e.target.value); setPayoutModalPage(1); }}
                            />
                          </div>

                          <select
                            className="sd-modal-filter-select"
                            value={payoutModalStatusFilter}
                            onChange={(e) => { setPayoutModalStatusFilter(e.target.value); setPayoutModalPage(1); }}
                          >
                            <option value="All">All Statuses</option>
                            <option value="Completed">Completed</option>
                            <option value="Processing">Processing</option>
                            <option value="Pending">Pending</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </div>

                        <div className="sd-modal-body">
                          <table className="sd-custom-table">
                            <thead>
                              <tr>
                                <th>{t('payoutId') || 'Payout ID'}</th>
                                <th>{t('date') || 'Date'}</th>
                                <th>{t('amount') || 'Amount'}</th>
                                <th>{t('status') || 'Status'}</th>
                                <th>{t('method') || 'Method'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {modalVisibleItems.length > 0 ? (
                                modalVisibleItems.map((p) => (
                                  <tr key={p.id}>
                                    <td style={{ fontWeight: 600 }}>{p.id}</td>
                                    <td>{p.date}</td>
                                    <td style={{ fontWeight: 600 }}>৳{Math.round(p.amount).toLocaleString()}</td>
                                    <td>
                                      <span className={`sd-status-badge sd-status-badge--${p.status.toLowerCase()}`}>
                                        {p.status}
                                      </span>
                                    </td>
                                    <td>{p.method}</td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={5} style={{ textAlign: 'center', padding: '32px', opacity: 0.6 }}>
                                    No matching payout records found.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="sd-modal-footer">
                          <div>
                            Showing {modalTotalCount > 0 ? (payoutModalPage - 1) * modalItemsPerPage + 1 : 0} to {Math.min(payoutModalPage * modalItemsPerPage, modalTotalCount)} of {modalTotalCount} records
                          </div>
                          <div className="sd-pagination-wrap">
                            <button
                              type="button"
                              className="sd-page-btn"
                              disabled={payoutModalPage === 1}
                              onClick={() => setPayoutModalPage((prev) => Math.max(prev - 1, 1))}
                            >
                              ‹
                            </button>
                            {Array.from({ length: modalTotalPages }, (_, i) => i + 1).map((pg) => (
                              <button
                                key={pg}
                                type="button"
                                className={`sd-page-btn ${payoutModalPage === pg ? 'sd-page-btn--active' : ''}`}
                                onClick={() => setPayoutModalPage(pg)}
                              >
                                {pg}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="sd-page-btn"
                              disabled={payoutModalPage === modalTotalPages}
                              onClick={() => setPayoutModalPage((prev) => Math.min(prev + 1, modalTotalPages))}
                            >
                              ›
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Modal: View All Recent Earnings */}
                {isAllEarningsOpen && (() => {
                  const filteredEarnings = liveEarnings.filter((item) => {
                    const matchesSearch = !earningsModalSearch ||
                      item.id.toLowerCase().includes(earningsModalSearch.toLowerCase()) ||
                      item.title.toLowerCase().includes(earningsModalSearch.toLowerCase()) ||
                      item.buyer.toLowerCase().includes(earningsModalSearch.toLowerCase());
                    const matchesStatus = earningsModalStatusFilter === 'All' || item.status.toLowerCase() === earningsModalStatusFilter.toLowerCase();
                    return matchesSearch && matchesStatus;
                  });

                  const modalItemsPerPage = 10;
                  const modalTotalCount = filteredEarnings.length;
                  const modalTotalPages = Math.max(Math.ceil(modalTotalCount / modalItemsPerPage), 1);
                  const modalVisibleItems = filteredEarnings.slice((earningsModalPage - 1) * modalItemsPerPage, earningsModalPage * modalItemsPerPage);

                  return (
                    <div className="sd-modal-overlay" onClick={() => setIsAllEarningsOpen(false)}>
                      <div className="sd-modal-container" onClick={(e) => e.stopPropagation()}>
                        <div className="sd-modal-header">
                          <h3>{t('recentEarnings') || 'Recent Earnings'} — All Earning Transactions</h3>
                        </div>

                        <div className="sd-modal-toolbar">
                          <div className="sd-modal-search">
                            <span>🔍</span>
                            <input
                              type="text"
                              placeholder="Search Order ID, product, or buyer..."
                              value={earningsModalSearch}
                              onChange={(e) => { setEarningsModalSearch(e.target.value); setEarningsModalPage(1); }}
                            />
                          </div>

                          <select
                            className="sd-modal-filter-select"
                            value={earningsModalStatusFilter}
                            onChange={(e) => { setEarningsModalStatusFilter(e.target.value); setEarningsModalPage(1); }}
                          >
                            <option value="All">All Statuses</option>
                            <option value="Delivered">Delivered</option>
                            <option value="Shipped">Shipped</option>
                            <option value="Processing">Processing</option>
                            <option value="Confirmed">Confirmed</option>
                            <option value="Pending">Pending</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </div>

                        <div className="sd-modal-body">
                          <table className="sd-custom-table">
                            <thead>
                              <tr>
                                <th>{t('orderId') || 'Order ID'}</th>
                                <th>{t('product') || 'Product'}</th>
                                <th>{t('buyer') || 'Buyer'}</th>
                                <th>{t('amount') || 'Amount'}</th>
                                <th>{t('date') || 'Date'}</th>
                                <th>{t('status') || 'Status'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {modalVisibleItems.length > 0 ? (
                                modalVisibleItems.map((item, idx) => (
                                  <tr key={idx}>
                                    <td style={{ fontWeight: 600 }}>{item.id}</td>
                                    <td>
                                      <div className="sd-product-flex-cell">
                                        <img
                                          src={item.image}
                                          alt={item.title}
                                          className="sd-product-thumb-img"
                                          onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                                        />
                                        <span>{item.title}</span>
                                      </div>
                                    </td>
                                    <td>{item.buyer}</td>
                                    <td style={{ fontWeight: 600 }}>৳{Math.round(item.amount).toLocaleString()}</td>
                                    <td>{item.date}</td>
                                    <td>
                                      <span className={`sd-status-badge sd-status-badge--${item.status.toLowerCase()}`}>
                                        {item.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={6} style={{ textAlign: 'center', padding: '32px', opacity: 0.6 }}>
                                    No matching earning transactions found.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>

                        <div className="sd-modal-footer">
                          <div>
                            Showing {modalTotalCount > 0 ? (earningsModalPage - 1) * modalItemsPerPage + 1 : 0} to {Math.min(earningsModalPage * modalItemsPerPage, modalTotalCount)} of {modalTotalCount} transactions
                          </div>
                          <div className="sd-pagination-wrap">
                            <button
                              type="button"
                              className="sd-page-btn"
                              disabled={earningsModalPage === 1}
                              onClick={() => setEarningsModalPage((prev) => Math.max(prev - 1, 1))}
                            >
                              ‹
                            </button>
                            {Array.from({ length: modalTotalPages }, (_, i) => i + 1).map((pg) => (
                              <button
                                key={pg}
                                type="button"
                                className={`sd-page-btn ${earningsModalPage === pg ? 'sd-page-btn--active' : ''}`}
                                onClick={() => setEarningsModalPage(pg)}
                              >
                                {pg}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="sd-page-btn"
                              disabled={earningsModalPage === modalTotalPages}
                              onClick={() => setEarningsModalPage((prev) => Math.min(prev + 1, modalTotalPages))}
                            >
                              ›
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })()}

          {/* Section: Sales Analytics */}
          {activeNav === 'analytics' && (
            <SellerSalesAnalytics
              sellerStats={sellerStats}
              sellerOrders={sellerOrders}
              onNavigateToProducts={() => setActiveNav('products')}
            />
          )}

          {/* Section: Customer Reviews */}
          {activeNav === 'reviews' && (
            <SellerReviewsSection sellerStats={sellerStats} />
          )}

          {activeNav === 'appeals' && (
            <SellerAppealPanel />
          )}

          {/* Section: Help Center */}
          {activeNav === 'settings' && (
            <div className="sd-section-wrap">
              <div className="sd-panel-hd">
                <h2>Settings</h2>
                <p>Manage your account preferences</p>
              </div>
              <div style={{ maxWidth: '800px', marginTop: '16px' }}>
                <LanguageCurrencySettings isUserMode={true} />
              </div>
            </div>
          )}

          {activeNav === 'help' && (
            <div className="sd-section-wrap">
              <div className="sd-panel-hd">
                <div>
                  <h2 className="sd-section-title">Seller Help Center & Support</h2>
                  <p className="sd-section-sub">Got questions about managing your shop? We're here to help.</p>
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
                  <h3> Contact Seller Support</h3>
                  <p className="sd-text-muted">Email support: support@resellia.com</p>
                  <p className="sd-text-muted">Seller Hotline: +880 1700-000000</p>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
      {productForm ? (
        <div className="sd-product-modal" role="dialog" aria-modal="true" aria-labelledby="sd-product-form-title">
          <form className="sd-product-form" onSubmit={submitProduct}>
            <div className="sd-product-form-hd">
              <div><p>SELLER CATALOG</p><h2 id="sd-product-form-title">{productForm._id ? 'Edit Product' : 'Add Product'}</h2></div>
            </div>
            <div className="sd-product-section-header">
              <h3>Product Information</h3>
              <p>Core listing details, catalog hierarchy, pricing, and status.</p>
            </div>
            <div className="sd-product-form-grid">
              <label className="sd-product-field sd-product-field--wide"><span>Title *</span><input required value={productForm.title} onChange={(e) => setProductForm({ ...productForm, title: e.target.value })} /></label>
              <label className="sd-product-field sd-product-field--wide"><span>Subtitle</span><input value={productForm.subtitle || ''} onChange={(e) => setProductForm({ ...productForm, subtitle: e.target.value })} /></label>
              <label className="sd-product-field sd-product-field--wide"><span>Description</span><textarea rows="4" value={productForm.description || ''} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></label>
              <label className="sd-product-field"><span>Condition *</span><select required value={productForm.condition} onChange={(e) => setProductForm({ ...productForm, condition: e.target.value })}>{PRODUCT_CONDITIONS.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</select></label>
              <label className="sd-product-field"><span>Price (৳) *</span><input required type="text" inputMode="decimal" pattern="^\d+(\.\d{1,2})?$" placeholder="e.g. 255" value={productForm.price} onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d{0,2}$/.test(v)) setProductForm({ ...productForm, price: v }); }} /></label>
              <label className="sd-product-field"><span>Status *</span><select required value={String(productForm.status)} onChange={(e) => setProductForm({ ...productForm, status: Number(e.target.value) })}>{LISTING_STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>
              <label className="sd-product-field">
                <span>Brand *</span>
                <select required value={productForm.brand_id} onChange={(e) => updateProductHierarchy({ brand_id: e.target.value })}>
                  <option value="">Select a Brand</option>
                  <option value="new_brand_request">➕ Request New Brand...</option>
                  {catalog.brands.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                </select>
              </label>
              {productForm.brand_id === 'new_brand_request' && (
                <label className="sd-product-field sd-product-field--wide">
                  <span>New Brand Name *</span>
                  <input required value={requestedBrandName} onChange={(e) => setRequestedBrandName(e.target.value)} placeholder="e.g. Diamond Crafts" />
                </label>
              )}

              <label className="sd-product-field">
                <span>Type *</span>
                <select required disabled={!productHierarchy.brandId} value={productForm.type_id} onChange={(e) => updateProductHierarchy({ type_id: e.target.value })}>
                  <option value="">{productHierarchy.brandId ? 'Select a Type' : 'Select a Brand first.'}</option>
                  {productHierarchy.brandId && <option value="new_type_request">➕ Request New Type...</option>}
                  {productHierarchy.types.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                </select>
              </label>
              {productForm.type_id === 'new_type_request' && (
                <label className="sd-product-field sd-product-field--wide">
                  <span>New Type Name *</span>
                  <input required value={requestedTypeName} onChange={(e) => setRequestedTypeName(e.target.value)} placeholder="e.g. Crown" />
                </label>
              )}

              <label className="sd-product-field"><span>Discount type</span><select value={productForm.discount_type} onChange={(e) => setProductForm({ ...productForm, discount_type: e.target.value, discount_amount: e.target.value ? productForm.discount_amount : '' })}><option value="">No discount</option><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></label>
              <label className="sd-product-field"><span>Discount amount</span><input disabled={!productForm.discount_type} required={Boolean(productForm.discount_type)} type="text" inputMode="decimal" placeholder={productForm.discount_type === 'percentage' ? 'e.g. 10' : 'e.g. 50'} value={productForm.discount_amount} onChange={(e) => { const v = e.target.value; if (/^\d*\.?\d{0,2}$/.test(v)) setProductForm({ ...productForm, discount_amount: v }); }} /></label>

              <CheckboxMultiSelect
                label="Categories"
                placeholder={productForm.type_id ? 'Select Categories' : 'Select a Type first.'}
                options={[...productHierarchy.categories, ...[requestedCategoryName].filter(Boolean).map(cat => ({ _id: 'new_request_temp_' + cat, title: cat + ' (Pending)' }))]}
                value={productForm.category_ids}
                disabled={!productForm.type_id}
                onChange={(value) => updateProductHierarchy({ category_ids: value })}
                onRequestNew={() => setShowNewCategoryInput(true)}
              />
              {showNewCategoryInput && (
                <label className="sd-product-field sd-product-field--wide">
                  <span>New Category Name *</span>
                  <input required value={requestedCategoryName} onChange={(e) => {
                    setRequestedCategoryName(e.target.value);
                    updateProductHierarchy({ category_ids: [...productForm.category_ids.filter(id => !id.startsWith('new_request_temp_')), 'new_request_temp_' + e.target.value] });
                  }} placeholder="e.g. Pendant Jewelry" />
                </label>
              )}

              <CheckboxMultiSelect
                label="Subcategories"
                placeholder={productForm.category_ids.length ? 'Select Subcategories' : 'Select a Category first.'}
                options={[...productHierarchy.subcategories, ...[requestedSubcategoryName].filter(Boolean).map(sub => ({ _id: 'new_request_temp_' + sub, title: sub + ' (Pending)' }))]}
                value={productForm.subcategory_ids}
                disabled={productForm.category_ids.length === 0}
                onChange={(value) => updateProductHierarchy({ subcategory_ids: value })}
                onRequestNew={() => setShowNewSubcategoryInput(true)}
              />
              {showNewSubcategoryInput && (
                <label className="sd-product-field sd-product-field--wide">
                  <span>New Subcategory Name *</span>
                  <input required value={requestedSubcategoryName} onChange={(e) => {
                    setRequestedSubcategoryName(e.target.value);
                    updateProductHierarchy({ subcategory_ids: [...productForm.subcategory_ids.filter(id => !id.startsWith('new_request_temp_')), 'new_request_temp_' + e.target.value] });
                  }} placeholder="e.g. Adjustable Locket" />
                </label>
              )}

              <CheckboxMultiSelect
                label="Variants"
                placeholder={productForm.type_id ? 'Select Variants' : 'Select a Type first.'}
                options={[...productHierarchy.variants, ...[requestedVariantName].filter(Boolean).map(v => ({ _id: 'new_request_temp_' + v, title: v + ' (Pending)' }))]}
                value={productForm.variant_ids}
                disabled={!productForm.type_id}
                onChange={(value) => updateProductHierarchy({ variant_ids: value })}
                onRequestNew={() => setShowNewVariantInput(true)}
              />
              {showNewVariantInput && (
                <label className="sd-product-field sd-product-field--wide">
                  <span>New Variant Name *</span>
                  <input required value={requestedVariantName} onChange={(e) => {
                    setRequestedVariantName(e.target.value);
                    updateProductHierarchy({ variant_ids: [...productForm.variant_ids.filter(id => !id.startsWith('new_request_temp_')), 'new_request_temp_' + e.target.value] });
                  }} placeholder="e.g. Metal Color" />
                </label>
              )}

              <CheckboxMultiSelect
                label="Variant options"
                placeholder={productForm.variant_ids.length ? 'Select Variant Options' : 'Select a Variant first.'}
                options={[...productHierarchy.variantOptions, ...[requestedVariantOptionName].filter(Boolean).map(opt => ({ _id: 'new_request_temp_' + opt, title: opt + ' (Pending)' }))]}
                value={productForm.variant_option_ids}
                disabled={productForm.variant_ids.length === 0}
                onChange={(value) => updateProductHierarchy({ variant_option_ids: value })}
                onRequestNew={() => setShowNewVariantOptionInput(true)}
              />
              {showNewVariantOptionInput && (
                <label className="sd-product-field sd-product-field--wide">
                  <span>New Variant Option Name *</span>
                  <input required value={requestedVariantOptionName} onChange={(e) => {
                    setRequestedVariantOptionName(e.target.value);
                    updateProductHierarchy({ variant_option_ids: [...productForm.variant_option_ids.filter(id => !id.startsWith('new_request_temp_')), 'new_request_temp_' + e.target.value] });
                  }} placeholder="e.g. Rose Gold" />
                </label>
              )}
              <div className="sd-product-section-break sd-product-field sd-product-field--wide">
                <div className="sd-product-section-header sd-product-section-header--compact">
                  <h3>Product Images</h3>
                  <p>Cover image and extra listing images.</p>
                </div>
                {productForm._id && productForm.existingCoverImage ? (
                  <div className="sd-cover-preview">
                    <img
                      src={getProductImageUrl(productForm.existingCoverImage)}
                      alt="Current cover"
                      onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                    />
                    <div>
                      <strong>Current cover image</strong>
                      <small>{productForm.existingCoverImage.split('/').pop()}</small>
                    </div>
                    <button
                      type="button"
                      className="sd-cover-remove-btn"
                      onClick={() => setProductForm({ ...productForm, removeCoverImage: !productForm.removeCoverImage })}
                    >
                      {productForm.removeCoverImage ? 'Keep cover image' : 'Remove cover image'}
                    </button>
                  </div>
                ) : null}
                <label className="sd-product-field sd-product-field--wide"><span>Cover image {productForm._id ? '(leave blank to keep current)' : ''}</span><input type="file" accept="image/*" onChange={(e) => setProductForm({ ...productForm, coverImageFile: e.target.files?.[0] || null, removeCoverImage: false })} /></label>
                <label className="sd-product-field sd-product-field--wide"><span>More images (up to 10)</span><input type="file" accept="image/*" multiple onChange={(e) => setProductForm({ ...productForm, moreImagesFiles: Array.from(e.target.files || []).slice(0, 10) })} /></label>
              </div>
              {productForm._id && productForm.existingMoreImages?.length ? <div className="sd-product-field sd-product-field--wide"><span>Retained additional images</span><div className="sd-existing-images">{productForm.existingMoreImages.map((image) => <button type="button" key={image} onClick={() => setProductForm({ ...productForm, existingMoreImages: productForm.existingMoreImages.filter((item) => item !== image) })}>{image.split('/').pop()} ×</button>)}</div></div> : null}
            </div>
            {productError ? <div className="sd-product-error">{productError}</div> : null}
            <div className="sd-product-form-actions"><button type="button" onClick={() => setProductForm(null)}>Cancel</button><button type="submit">{productForm._id ? 'Save Changes' : 'Create Product'}</button></div>
          </form>
        </div>
      ) : null}

      {/* Order Details Modal */}
      {selectedOrderForModal && (
        <div className="sd-modal-overlay" onClick={() => setSelectedOrderForModal(null)}>
          <div className="sd-modal-container sd-order-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sd-modal-header">
              <div>
                <h3>Order #{selectedOrderForModal.invoice_no || String(selectedOrderForModal._id).slice(-8).toUpperCase()}</h3>
                <p className="sd-modal-sub" style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--sd-muted, #72778a)' }}>
                  Placed on {new Date(selectedOrderForModal.createdAt || selectedOrderForModal.purchase_datetime).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="sd-modal-body">
              <div className="sd-odm-status-row">
                <span>Status:</span>
                <span className={`sd-badge ${statusCls(selectedOrderForModal.order_status_id?.title || (typeof selectedOrderForModal.order_status_id === 'string' ? selectedOrderForModal.order_status_id : 'Pending'))}`}>
                  {selectedOrderForModal.order_status_id?.title || (typeof selectedOrderForModal.order_status_id === 'string' ? selectedOrderForModal.order_status_id : 'Pending')}
                </span>
              </div>

              {/* Buyer & Shipping Info */}
              <div className="sd-odm-grid2">
                <div className="sd-odm-box">
                  <h4>Buyer Details</h4>
                  <p><strong>Name:</strong> {selectedOrderForModal.user_id?.name || selectedOrderForModal.shipping_address_id?.full_name || 'Customer'}</p>
                  <p><strong>Email:</strong> {selectedOrderForModal.user_id?.email || selectedOrderForModal.shipping_address_id?.email || 'N/A'}</p>
                  <p><strong>Phone:</strong> {selectedOrderForModal.shipping_address_id?.phone || selectedOrderForModal.phone || 'N/A'}</p>
                </div>
                <div className="sd-odm-box">
                  <h4>Shipping Address</h4>
                  <p>{selectedOrderForModal.shipping_address_id?.full_name || 'Customer'}</p>
                  <p>{selectedOrderForModal.shipping_address_id?.address_line_1 || ''}</p>
                  {selectedOrderForModal.shipping_address_id?.address_line_2 && <p>{selectedOrderForModal.shipping_address_id.address_line_2}</p>}
                  <p>{[
                    selectedOrderForModal.shipping_address_id?.city,
                    selectedOrderForModal.shipping_address_id?.postal_area,
                    selectedOrderForModal.shipping_address_id?.district,
                    selectedOrderForModal.shipping_address_id?.state,
                    selectedOrderForModal.shipping_address_id?.postal_code,
                  ].filter(Boolean).join(', ')}</p>
                  <p><strong>Payment Method:</strong> {typeof selectedOrderForModal.payment_method === 'string' ? selectedOrderForModal.payment_method : (typeof selectedOrderForModal.payment_id?.payment_method === 'string' ? selectedOrderForModal.payment_id.payment_method : 'Cash on Delivery')}</p>
                </div>
              </div>

              {/* Items Table */}
              <h4 style={{ marginTop: '16px', marginBottom: '8px' }}>Ordered Items</h4>
              <div className="sd-odm-items-list">
                {(selectedOrderForModal.items || []).map((item, idx) => {
                  const prod = typeof item.product_id === 'object' && item.product_id !== null ? item.product_id : {};
                  const disp = getProductDisplayFields(prod);
                  const prodId = disp.id || (typeof item.product_id === 'string' ? item.product_id : (item.product_id?._id || ''));
                  const unitPrice = item.price ? Number(item.price.$numberDecimal || item.price) : disp.effectivePrice;
                  return (
                    <div
                      className="sd-odm-item-row"
                      key={idx}
                      style={{ cursor: prodId ? 'pointer' : 'default' }}
                      onClick={() => {
                        if (prodId) {
                          setSelectedOrderForModal(null);
                          navigate(`/products/${prodId}`);
                        }
                      }}
                      title={prodId ? `View product details for ${disp.title}` : undefined}
                    >
                      <img src={disp.coverImage} alt={disp.title} onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }} />
                      <div className="sd-odm-item-info">
                        <strong>{disp.title}</strong>
                        <small>৳{(unitPrice || 0).toLocaleString()}</small>
                      </div>
                      <div className="sd-odm-item-total">
                        ৳{(unitPrice || 0).toLocaleString()}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Financial Summary */}
              <div className="sd-odm-financials">
                <div className="sd-odm-fin-row"><span>Subtotal:</span><span>৳{Math.round(toNumericValue(selectedOrderForModal.seller_subtotal) || toNumericValue(selectedOrderForModal.subtotal) || 0).toLocaleString()}</span></div>
                <div className="sd-odm-fin-row"><span>Shipping:</span><span>৳{Math.round(toNumericValue(selectedOrderForModal.shipping_cost) || 0).toLocaleString()}</span></div>
                <div className="sd-odm-fin-row" style={{ color: '#ef4444' }}><span>Commission (10%):</span><span>-৳{Math.round(toNumericValue(selectedOrderForModal.admin_commission) || 0).toLocaleString()}</span></div>
                <div className="sd-odm-fin-row sd-odm-fin-row--total"><strong>Net Payout:</strong><strong style={{ color: '#10b981' }}>৳{Math.round(toNumericValue(selectedOrderForModal.seller_payout) || 0).toLocaleString()}</strong></div>
              </div>
            </div>

            <div className="sd-modal-footer">
              <button type="button" className="sd-btn-secondary" onClick={() => setSelectedOrderForModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SellerReviewsSection({ sellerStats }) {
  const { t } = useLocalization();
  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [sentimentFilter, setSentimentFilter] = useState('all');
  const [productFilter, setProductFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedReviewModal, setSelectedReviewModal] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState('false_information');
  const [reportExplanation, setReportExplanation] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportNotice, setReportNotice] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const allReviews = sellerStats.reviews || [];

  // Overall Statistics
  const totalCount = allReviews.length;
  const overallRating = sellerStats.averageRating && sellerStats.averageRating > 0
    ? Number(sellerStats.averageRating).toFixed(1)
    : (totalCount ? (allReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / totalCount).toFixed(1) : '0.0');

  const positiveCount = allReviews.filter((r) => r.ml_sentiment === 1 || (r.ml_sentiment == null && (r.rating || 0) >= 4)).length;
  const neutralCount = allReviews.filter((r) => r.ml_sentiment === 2 || (r.ml_sentiment == null && (r.rating || 0) === 3)).length;
  const negativeCount = allReviews.filter((r) => r.ml_sentiment === 0 || (r.ml_sentiment == null && (r.rating || 0) <= 2)).length;

  const positivePct = totalCount ? ((positiveCount / totalCount) * 100).toFixed(1) : '0.0';
  const neutralPct = totalCount ? ((neutralCount / totalCount) * 100).toFixed(1) : '0.0';
  const negativePct = totalCount ? ((negativeCount / totalCount) * 100).toFixed(1) : '0.0';

  // Unique products for product filter
  const uniqueProducts = Array.from(
    allReviews.reduce((map, r) => {
      if (r.product?._id) {
        map.set(String(r.product._id), r.product.title || 'Product');
      }
      return map;
    }, new Map()).entries()
  ).map(([id, title]) => ({ id, title }));

  // Filtered reviews
  const filteredReviews = allReviews.filter((r) => {
    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const nameMatch = (r.name || '').toLowerCase().includes(q);
      const textMatch = (r.text || '').toLowerCase().includes(q);
      const prodMatch = (r.product?.title || '').toLowerCase().includes(q);
      const skuMatch = (r.product?.sku || '').toLowerCase().includes(q);
      if (!nameMatch && !textMatch && !prodMatch && !skuMatch) return false;
    }

    // Rating filter
    if (ratingFilter !== 'all') {
      const targetRating = Number(ratingFilter);
      if (Math.floor(r.rating || 0) !== targetRating) return false;
    }

    // Sentiment filter
    if (sentimentFilter !== 'all') {
      if (sentimentFilter === 'Positive Sentiment') {
        if (r.ml_sentiment !== 1 && !(r.ml_sentiment == null && r.rating >= 4)) return false;
      } else if (sentimentFilter === 'Negative Sentiment') {
        if (r.ml_sentiment !== 0 && !(r.ml_sentiment == null && r.rating <= 2)) return false;
      } else if (sentimentFilter === 'Neutral Sentiment') {
        if (r.ml_sentiment !== 2 && !(r.ml_sentiment == null && r.rating === 3)) return false;
      }
    }

    // Product filter
    if (productFilter !== 'all') {
      if (String(r.product?._id) !== String(productFilter)) return false;
    }

    // Date filter
    if (dateFilter !== 'all' && r.createdAt) {
      const reviewDate = new Date(r.createdAt).getTime();
      const now = Date.now();
      const diffDays = (now - reviewDate) / (1000 * 60 * 60 * 24);
      if (dateFilter === '7days' && diffDays > 7) return false;
      if (dateFilter === '30days' && diffDays > 30) return false;
      if (dateFilter === '90days' && diffDays > 90) return false;
    }

    return true;
  });

  // Pagination calculations
  const pageSize = 5;
  const totalPages = Math.ceil(filteredReviews.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedReviews = filteredReviews.slice(startIndex, startIndex + pageSize);

  const formatDateShort = (d) => {
    if (!d) return 'N/A';
    return new Date(d).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const getRelativeTime = (d) => {
    if (!d) return '';
    const diff = Math.floor((Date.now() - new Date(d).getTime()) / (1000 * 60 * 60 * 24));
    if (diff <= 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return `${diff} days ago`;
  };

  const submitReviewReport = async (event) => {
    event.preventDefault();
    if (reportExplanation.trim().length < 20) {
      setReportError(t('reviewReportExplanationMin') || 'Please provide at least 20 characters of explanation.');
      return;
    }

    setReportSubmitting(true);
    setReportError('');
    try {
      const response = await request('/api/review-cases/review-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          review_id: reportTarget._id,
          reason: reportReason,
          explanation: reportExplanation,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Unable to submit the review report.');
      setReportTarget(null);
      setReportExplanation('');
      setReportNotice(payload.message || 'Review report submitted for admin review.');
    } catch (error) {
      setReportError(error.message || 'Unable to submit the review report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  return (
    <div className="sd-reviews-section-wrap">
      {/* Section Header */}
      <div className="sd-panel-hd">
        <div>
          <h2 className="sd-section-title">Customer Reviews & Ratings</h2>
          <p className="sd-section-sub">Read buyer feedback, ratings, and customer satisfaction reports.</p>
        </div>
        {reportNotice && <p role="status" style={{ color: '#86efac' }}>{reportNotice}</p>}
      </div>

      {/* Top Overview Cards */}
      <div className="sd-reviews-summary-grid">
        <div className="sd-summary-card sd-card-overall">
          <div className="sd-summary-icon-wrap gold-icon">
            <span className="icon-star">★</span>
          </div>
          <div className="sd-summary-content">
            <div className="overall-score-row">
              <span className="score-num">{overallRating}</span>
              <Stars n={Math.round(Number(overallRating))} />
            </div>
            <span className="summary-label">Overall Rating</span>
            <span className="summary-sub">Based on {totalCount} review{totalCount === 1 ? '' : 's'}</span>
          </div>
        </div>

        <div className="sd-summary-card">
          <div className="sd-summary-icon-wrap blue-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
          </div>
          <div className="sd-summary-content">
            <span className="summary-val">{totalCount}</span>
            <span className="summary-label">Total Reviews</span>
            <span className="summary-sub">All time reviews</span>
          </div>
        </div>

        <div className="sd-summary-card">
          <div className="sd-summary-icon-wrap green-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
          </div>
          <div className="sd-summary-content">
            <span className="summary-val">{positiveCount}</span>
            <span className="summary-label">Positive Reviews</span>
            <span className="summary-sub">{positivePct}% of total</span>
          </div>
        </div>

        <div className="sd-summary-card">
          <div className="sd-summary-icon-wrap yellow-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="8" y1="15" x2="16" y2="15"></line><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
          </div>
          <div className="sd-summary-content">
            <span className="summary-val">{neutralCount}</span>
            <span className="summary-label">Neutral Reviews</span>
            <span className="summary-sub">{neutralPct}% of total</span>
          </div>
        </div>

        <div className="sd-summary-card">
          <div className="sd-summary-icon-wrap red-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M16 16s-1.5-2-4-2-4 2-4 2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
          </div>
          <div className="sd-summary-content">
            <span className="summary-val">{negativeCount}</span>
            <span className="summary-label">Negative Reviews</span>
            <span className="summary-sub">{negativePct}% of total</span>
          </div>
        </div>
      </div>

      {/* Filter Controls Bar */}
      <div className="sd-reviews-filter-bar">
        <div className="sd-search-box">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            placeholder="Search by buyer name or product..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
          />
        </div>

        <div className="sd-filter-group">
          <select
            value={ratingFilter}
            onChange={(e) => { setRatingFilter(e.target.value); setCurrentPage(1); }}
            className="sd-select-filter"
          >
            <option value="all">All Ratings</option>
            <option value="5">5 Stars</option>
            <option value="4">4 Stars</option>
            <option value="3">3 Stars</option>
            <option value="2">2 Stars</option>
            <option value="1">1 Star</option>
          </select>

          <select
            value={sentimentFilter}
            onChange={(e) => { setSentimentFilter(e.target.value); setCurrentPage(1); }}
            className="sd-select-filter"
          >
            <option value="all">All Sentiments</option>
            <option value="Positive Sentiment">Positive Sentiment</option>
            <option value="Negative Sentiment">Negative Sentiment</option>
            <option value="Neutral Sentiment">Neutral Sentiment</option>
          </select>

          <select
            value={productFilter}
            onChange={(e) => { setProductFilter(e.target.value); setCurrentPage(1); }}
            className="sd-select-filter"
          >
            <option value="all">All Products</option>
            {uniqueProducts.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>

          <select
            value={dateFilter}
            onChange={(e) => { setDateFilter(e.target.value); setCurrentPage(1); }}
            className="sd-select-filter"
          >
            <option value="all">📅 Select Date Range</option>
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
            <option value="90days">Last 90 Days</option>
          </select>
        </div>
      </div>

      {/* Reviews Card List */}
      <div className="sd-reviews-list">
        {filteredReviews.length === 0 ? (
          <div className="sd-reviews-empty">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"></circle><path d="M8 12h8"></path></svg>
            <h3>No Reviews Found</h3>
            <p>No customer reviews match your selected filters or search query.</p>
          </div>
        ) : (
          paginatedReviews.map((r, i) => {
            const prodImg = getProductImageUrl(r.product?.cover_image);
            const sub = r.subRatings || { quality: 5, value: 5, shipping: 5, seller: 5 };

            return (
              <div key={r._id || i} className="sd-review-card">
                {/* Column 1: Buyer Info */}
                <div className="sd-rev-col-buyer">
                  <div className="sd-buyer-avatar-wrap">
                    {r.avatar ? (
                      <img src={r.avatar} alt={r.name} className="sd-buyer-avatar-img" />
                    ) : (
                      <div className="sd-buyer-avatar-char">{r.av || (r.name || 'C').charAt(0)}</div>
                    )}
                  </div>
                  <div className="sd-buyer-meta">
                    <span className="sd-buyer-name">{r.name}</span>
                    {r.isVerifiedPurchase && (
                      <span className="sd-verified-badge">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        Verified Purchase
                      </span>
                    )}
                    <div className="sd-buyer-rating">
                      <Stars n={r.rating} />
                      <span className="score">{Number(r.rating).toFixed(1)}</span>
                    </div>
                    <div className="sd-buyer-date">
                      <span>Reviewed on {formatDateShort(r.createdAt)}</span>
                      {getRelativeTime(r.createdAt) && (
                        <span className="rel-time">{getRelativeTime(r.createdAt)}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Column 2: Product & Comment */}
                <div className="sd-rev-col-product">
                  <div className="sd-product-thumb-wrap">
                    <img
                      src={prodImg}
                      alt={r.product?.title || 'Product'}
                      onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                    />
                  </div>
                  <div className="sd-product-review-info">
                    <h4 className="sd-product-title">{r.product?.title || 'Product'}</h4>
                    <div className="sd-product-sku">SKU: {r.product?.sku || (r.product?._id ? `SKU-${String(r.product._id).slice(-6).toUpperCase()}` : 'N/A')}</div>
                    <p className="sd-review-comment">{r.text ? `"${r.text}"` : 'No comment written.'}</p>
                  </div>
                </div>

                {/* Column 3: Detailed Breakdown Ratings */}
                <div className="sd-rev-col-ratings">
                  <div className="sub-rating-row">
                    <span className="sub-label">Product Quality</span>
                    <div className="sub-stars">
                      <Stars n={sub.quality || 5} />
                      <span className="sub-val">{(sub.quality || 5).toFixed(1)}</span>
                    </div>
                  </div>
                  <div className="sub-rating-row">
                    <span className="sub-label">Value for Money</span>
                    <div className="sub-stars">
                      <Stars n={sub.value || 5} />
                      <span className="sub-val">{(sub.value || 5).toFixed(1)}</span>
                    </div>
                  </div>
                  <div className="sub-rating-row">
                    <span className="sub-label">Shipping Experience</span>
                    <div className="sub-stars">
                      <Stars n={sub.shipping || 5} />
                      <span className="sub-val">{(sub.shipping || 5).toFixed(1)}</span>
                    </div>
                  </div>
                  <div className="sub-rating-row">
                    <span className="sub-label">Seller Service</span>
                    <div className="sub-stars">
                      <Stars n={sub.seller || 5} />
                      <span className="sub-val">{(sub.seller || 5).toFixed(1)}</span>
                    </div>
                  </div>
                  <div className="sub-rating-row" style={{ marginTop: '8px', borderTop: '1px dashed rgba(255,255,255,0.1)', paddingTop: '8px' }}>
                    <span className="sub-label" style={{ fontWeight: 'bold' }}>ML Sentiment</span>
                    <span className="sub-val" style={{ fontWeight: 'bold' }}>
                      {r.ml_sentiment === 1 ? (
                        <span style={{ color: '#10b981' }}>🟢 Positive</span>
                      ) : r.ml_sentiment === 0 ? (
                        <span style={{ color: '#ef4444' }}>🔴 Negative</span>
                      ) : r.ml_sentiment === 2 ? (
                        <span style={{ color: '#f59e0b' }}>🟡 Neutral</span>
                      ) : (
                        <span style={{ color: '#9ca3af' }}>⚪ N/A</span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Column 4: View (Eye) Button */}
                <div className="sd-rev-col-action">
                  <button
                    type="button"
                    className="sd-rev-eye-btn"
                    title="View Details"
                    onClick={() => setSelectedReviewModal(r)}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </svg>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer & Pagination */}
      {filteredReviews.length > 0 && (
        <div className="sd-reviews-footer">
          <div className="sd-pagination-info">
            Showing {startIndex + 1} to {Math.min(startIndex + pageSize, filteredReviews.length)} of {filteredReviews.length} reviews
          </div>
          {totalPages > 1 && (
            <div className="sd-reviews-pagination">
              <button
                type="button"
                className="pag-btn"
                disabled={safeCurrentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                ‹
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pg) => (
                <button
                  key={pg}
                  type="button"
                  className={`pag-btn ${pg === safeCurrentPage ? 'is-active' : ''}`}
                  onClick={() => setCurrentPage(pg)}
                >
                  {pg}
                </button>
              ))}
              <button
                type="button"
                className="pag-btn"
                disabled={safeCurrentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                ›
              </button>
            </div>
          )}
        </div>
      )}

      {/* Review Details Modal */}
      {selectedReviewModal && (
        <div className="buyer-modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="sd-modal" style={{ background: '#11151d', border: '1px solid #1e2430', borderRadius: '16px', maxWidth: '640px', width: '100%', padding: '28px', color: '#f8fafc', position: 'relative' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '20px', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ color: '#f5c042' }}>★</span> Review Details
            </h3>

            <div style={{ display: 'flex', gap: '16px', alignItems: 'center', padding: '16px', background: '#151922', borderRadius: '12px', border: '1px solid #1f2533', marginBottom: '20px' }}>
              <img
                src={getProductImageUrl(selectedReviewModal.product?.cover_image)}
                alt={selectedReviewModal.product?.title}
                style={{ width: '64px', height: '64px', borderRadius: '8px', objectFit: 'cover' }}
              />
              <div>
                <h4 style={{ margin: '0 0 4px', fontSize: '16px', color: '#fff' }}>{selectedReviewModal.product?.title || 'Product'}</h4>
                <div style={{ fontSize: '13px', color: '#94a3b8' }}>SKU: {selectedReviewModal.product?.sku || 'N/A'}</div>
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '15px', color: '#fff' }}>{selectedReviewModal.name}</strong>
                {selectedReviewModal.isVerifiedPurchase && (
                  <span className="sd-verified-badge">✓ Verified Purchase</span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <Stars n={selectedReviewModal.rating} />
                <span style={{ fontWeight: 'bold', color: '#f5c042' }}>{selectedReviewModal.rating?.toFixed(1)}</span>
                <span style={{ fontSize: '12px', color: '#8a94a6' }}>• Reviewed on {formatDateShort(selectedReviewModal.createdAt)}</span>
              </div>
              <p style={{ background: '#151922', padding: '14px 16px', borderRadius: '8px', border: '1px solid #1f2533', color: '#cbd5e1', fontSize: '14px', lineHeight: 1.5, margin: 0 }}>
                "{selectedReviewModal.text || 'No comment provided.'}"
              </p>
            </div>

            <div>
              <h4 style={{ fontSize: '14px', color: '#e5c158', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Detailed Ratings</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {[
                  { label: 'Product Quality', val: selectedReviewModal.subRatings?.quality || 5 },
                  { label: 'Value for Money', val: selectedReviewModal.subRatings?.value || 5 },
                  { label: 'Shipping Experience', val: selectedReviewModal.subRatings?.shipping || 5 },
                  { label: 'Seller Service', val: selectedReviewModal.subRatings?.seller || 5 },
                ].map((s, idx) => (
                  <div key={idx} style={{ background: '#151922', padding: '12px', borderRadius: '8px', border: '1px solid #1f2533', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                    <span style={{ color: '#94a3b8' }}>{s.label}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Stars n={s.val} />
                      <span style={{ color: '#fff', fontWeight: 600 }}>{s.val.toFixed(1)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: '24px', textAlign: 'right' }}>
              {(selectedReviewModal.ml_sentiment === 0 || Number(selectedReviewModal.rating) <= 2) && (
                <button
                  type="button"
                  onClick={() => {
                    setReportTarget(selectedReviewModal);
                    setReportReason('false_information');
                    setReportExplanation('');
                    setReportError('');
                    setSelectedReviewModal(null);
                  }}
                  style={{ marginRight: '10px', background: '#35261b', border: '1px solid #805b2e', color: '#f0c36a', padding: '8px 16px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
                >
                  {t('reportReview') || 'Report Review'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedReviewModal(null)}
                style={{ background: '#151821', border: '1px solid #3c3422', color: '#e5c158', padding: '8px 20px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <div className="buyer-modal-overlay" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <form onSubmit={submitReviewReport} className="sd-modal" style={{ background: '#11151d', border: '1px solid #3c3422', borderRadius: '16px', maxWidth: '560px', width: '100%', padding: '26px', color: '#f8fafc' }}>
            <h3 style={{ color: '#e5c158', marginTop: 0 }}>{t('reportReview') || 'Report Review'}</h3>
            <p style={{ color: '#cbd5e1' }}>{t('reportReviewNotice') || 'Reporting does not remove the review. An admin will review the information and make the final decision.'}</p>
            <label style={{ display: 'block', marginBottom: '14px' }}>
              <span style={{ display: 'block', marginBottom: '7px' }}>{t('reportReason') || 'Report reason'}</span>
              <select value={reportReason} onChange={(event) => setReportReason(event.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '8px', background: '#171b24', border: '1px solid #3b3428', color: '#f8fafc' }}>
                <option value="false_information">{t('falseInformation') || 'False or misleading information'}</option>
                <option value="abusive_language">{t('abusiveLanguage') || 'Abusive or threatening language'}</option>
                <option value="irrelevant_content">{t('irrelevantReviewContent') || 'Irrelevant content'}</option>
                <option value="conflict_of_interest">{t('conflictOfInterest') || 'Conflict of interest'}</option>
                <option value="other">{t('other') || 'Other'}</option>
              </select>
            </label>
            <label style={{ display: 'block' }}>
              <span style={{ display: 'block', marginBottom: '7px' }}>{t('reportExplanation') || 'Explain why this review should be reviewed'}</span>
              <textarea
                required
                minLength={20}
                maxLength={2000}
                rows={5}
                value={reportExplanation}
                onChange={(event) => setReportExplanation(event.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', background: '#171b24', border: '1px solid #3b3428', color: '#f8fafc', resize: 'vertical' }}
              />
            </label>
            {reportError && <p role="alert" style={{ color: '#fca5a5' }}>{reportError}</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '18px' }}>
              <button type="button" onClick={() => setReportTarget(null)} className="sd-btn-secondary">{t('cancel') || 'Cancel'}</button>
              <button type="submit" disabled={reportSubmitting} style={{ background: '#c8953f', color: '#15120d', border:  0, borderRadius: '8px', padding: '9px 16px', fontWeight: 700 }}>
                {reportSubmitting ? (t('submitting') || 'Submitting...') : (t('submitReport') || 'Submit Report')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
