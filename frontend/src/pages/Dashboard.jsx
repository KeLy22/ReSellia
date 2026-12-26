import { useMemo, useState, useEffect } from 'react';
import { resolveIcon } from '../utils/iconMap';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import Profile from './Profile';
import Settings from './Settings';
import AdminReviewsView from './AdminReviewsView';
import AdminReviewCasesView from './AdminReviewCasesView';
import AdminProductManagement from './AdminProductManagement';
import AdminCatalogManagement from './AdminCatalogManagement';
import AdminOrderPaymentView from './AdminOrderPaymentView';
import AdminUserManagement from './AdminUserManagement';
import AdminCatalogRequestsView from './AdminCatalogRequestsView';
import { getAssetUrl, request } from '../api/client';
import NotificationCenter from '../components/NotificationCenter';
import './Dashboard.css';

const dashboardStats = [
  { key: 'activeListings', label: 'Active Listings', accent: 'gold', meta: 'Live product data', section: 'products' },
  { key: 'sellerAccounts', label: 'Seller Accounts', accent: 'rose', meta: 'Live account data', section: 'sellers' },
  { key: 'completedOrders', label: 'Completed Orders', accent: 'slate', meta: 'Delivered orders', section: 'analytics' },
  { key: 'catalogGroups', label: 'Catalog Groups', accent: 'emerald', meta: 'Active catalog records', section: 'category' },
];

const isActiveCatalogStatus = (status) => String(status) === '1';

const sectionPluralLabels = {
  brand: 'brands',
  type: 'types',
  category: 'categories',
  subcategory: 'subcategories',
  variant: 'variants',
  variant_option: 'variant options',
  products: 'products',
  sellers: 'sellers',
  buyers: 'buyers',
  orders: 'orders',
  payments: 'payments',
  reviews: 'reviews',
};

const LIVE_ADMIN_SECTIONS = new Set([
  'dashboard',
  'analytics',
  'brand',
  'type',
  'category',
  'subcategory',
  'variant',
  'variant_option',
  'products',
  'sellers',
  'buyers',
  'orders',
  'payments',
  'reviews',
  'catalog_requests',
]);

const catalogEmptyMessages = {
  brand: 'No brands yet — click Add Brand to create one.',
  type: 'No types yet — click Add Type to create one.',
  category: 'No categories yet — click Add Category to create one.',
  subcategory: 'No subcategories yet — click Add Subcategory to create one.',
  variant: 'No variants yet — click Add Variant to create one.',
  variant_option: 'No variant options yet — click Add Option to create one.',
  products: 'No products yet — click Add Product to create one.',
};

const PRODUCT_CONDITIONS = ['New', 'Like New', 'Excellent', 'Good', 'Fair', 'Antique'];
const PRODUCT_STATUS_OPTIONS = [
  { value: 1, label: 'Active' },
  { value: 2, label: 'Pending' },
  { value: 0, label: 'Inactive' },
  { value: 3, label: 'Sold' },
];

const toNumberValue = (value) => {
  if (value && typeof value === 'object' && '$numberDecimal' in value) {
    return Number(value.$numberDecimal);
  }
  return Number(value);
};

const formatProductPrice = (value) => `৳${Number.isFinite(toNumberValue(value)) ? toNumberValue(value).toLocaleString('en-BD', { maximumFractionDigits: 0 }) : '0'}`;

const formatRelativeTime = (value) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Recently';

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (elapsedSeconds < 60) return 'Just now';
  if (elapsedSeconds < 3600) return `${Math.floor(elapsedSeconds / 60)} min ago`;
  if (elapsedSeconds < 86400) return `${Math.floor(elapsedSeconds / 3600)} hr ago`;
  if (elapsedSeconds < 604800) return `${Math.floor(elapsedSeconds / 86400)} day${elapsedSeconds < 172800 ? '' : 's'} ago`;
  return new Date(timestamp).toLocaleDateString('en-BD', { day: 'numeric', month: 'short' });
};

const getSelectedValues = (event) => Array.from(event.target.selectedOptions || []).map((option) => option.value);

const catalogRelationId = (value) => String(value?._id || value || '');

const getUserRolePrefix = (account) => String(
  account?.role_id?.prefix || account?.role || account?.roles?.[0] || ''
).trim().toLowerCase();

const userHasRole = (account, targetRole) => {
  const target = String(targetRole).toLowerCase();
  const roles = Array.isArray(account?.roles)
    ? account.roles.map((r) => String(r).toLowerCase())
    : [];
  const prefix = String(account?.role_id?.prefix || account?.role || '').trim().toLowerCase();

  if (target === 'seller') {
    return prefix === 'seller' || roles.includes('seller');
  }

  if (target === 'buyer') {
    return prefix !== 'admin' && !roles.includes('admin');
  }

  return prefix === target || roles.includes(target);
};

const buildUserOverview = (users = [], stats = null) => {
  const countUniqueAccounts = (accounts) => new Set(
    accounts.map((account) => String(account?._id || account?.id || account?.user_id || '')).filter(Boolean)
  ).size;
  const buyerCount = countUniqueAccounts(users.filter((account) => userHasRole(account, 'buyer')));
  const sellerCount = countUniqueAccounts(users.filter((account) => userHasRole(account, 'seller')));
  const buyers = Number(stats?.buyers ?? buyerCount) || 0;
  const sellers = Number(stats?.sellers ?? sellerCount) || 0;
  const total = users.length > 0
    ? countUniqueAccounts(users)
    : Number(stats?.total ?? (buyers + sellers)) || 0;
  const percentage = (count) => (total > 0 ? Math.round((count / total) * 100) : 0);

  return {
    total,
    buyers,
    sellers,
    buyerPercentage: Number(stats?.buyerPercentage ?? percentage(buyers)) || 0,
    sellerPercentage: Number(stats?.sellerPercentage ?? percentage(sellers)) || 0,
  };
};

const getAdminProductHierarchy = (catalog, form = {}) => {
  const brandId = String(form.brand_id || '');
  // A type's catalog owner brand must not restrict which brand an item can list.
  const types = brandId ? (catalog.type || []) : [];
  const typeId = types.some((item) => String(item._id) === String(form.type_id || ''))
    ? String(form.type_id)
    : '';
  const categories = typeId
    ? (catalog.category || []).filter((item) => catalogRelationId(item.type_id) === typeId)
    : [];
  const categoryIds = (form.category_ids || []).filter((id) => categories.some((item) => String(item._id) === String(id)));
  const selectedCategoryIds = new Set(categoryIds.map(String));
  const subcategories = selectedCategoryIds.size
    ? (catalog.subcategory || []).filter((item) => selectedCategoryIds.has(catalogRelationId(item.category_id)))
    : [];
  const subcategoryIds = (form.subcategory_ids || []).filter((id) => subcategories.some((item) => String(item._id) === String(id)));
  const selectedSubcategoryIds = new Set(subcategoryIds.map(String));
  const variants = typeId
    ? (catalog.variant || []).filter((item) => {
      const variantTypeId = catalogRelationId(item.type_id);
      const variantCategoryId = catalogRelationId(item.category_id);
      const variantSubcategoryId = catalogRelationId(item.subcategory_id);
      return (!variantTypeId || variantTypeId === typeId)
        && (!variantCategoryId || selectedCategoryIds.has(variantCategoryId))
        && (!variantSubcategoryId || selectedSubcategoryIds.has(variantSubcategoryId));
    })
    : [];
  const variantIds = (form.variant_ids || []).filter((id) => variants.some((item) => String(item._id) === String(id)));
  const selectedVariantIds = new Set(variantIds.map(String));
  const variantOptions = selectedVariantIds.size
    ? (catalog.variant_option || []).filter((item) => selectedVariantIds.has(catalogRelationId(item.variant_id)))
    : [];
  const variantOptionIds = (form.variant_option_ids || []).filter((id) => variantOptions.some((item) => String(item._id) === String(id)));

  return { brandId, types, typeId, categories, categoryIds, subcategories, subcategoryIds, variants, variantIds, variantOptions, variantOptionIds };
};

const normalizeAdminProductHierarchy = (catalog, form = {}) => {
  const hierarchy = getAdminProductHierarchy(catalog, form);
  return {
    ...form,
    brand_id: hierarchy.brandId,
    type_id: hierarchy.typeId,
    category_ids: hierarchy.categoryIds,
    subcategory_ids: hierarchy.subcategoryIds,
    variant_ids: hierarchy.variantIds,
    variant_option_ids: hierarchy.variantOptionIds,
  };
};

const mapProductItemToRow = (item) => [
  item._id || '',
  item.title || 'Untitled product',
  item.user_id?.name || 'Unknown seller',
  item.user_id?.email || 'No email',
  item.brand_id?.title || item.brand_id?.name || item.brand_id || '',
  item.type_id?.title || item.type_id?.name || item.type_id || '',
  formatProductPrice(item.price),
  item.condition || 'Good',
  isActiveCatalogStatus(item.status) ? 'Active' : (String(item.status) === '2' ? 'Pending' : String(item.status) === '3' ? 'Sold' : 'Inactive'),
];

const mapSectionItemToRow = (item, section) => {
  if (section === 'products') {
    return mapProductItemToRow(item);
  }

  if (section === 'variant') {
    return [item._id || '', item.title || '', item.slug || '', isActiveCatalogStatus(item.status) ? 'Active' : 'Inactive'];
  }

  if (section === 'variant_option') {
    return [
      item._id || '',
      item.variant_id?.title || item.variant_id?._id || item.variant_id || '',
      item.title || '',
      item.slug || '',
      item.value || '',
      isActiveCatalogStatus(item.status) ? 'Active' : 'Inactive',
    ];
  }

  return [
    item._id || '',
    resolveIcon(item.icon, item.title),
    item.title || '',
    item.slug || '',
    isActiveCatalogStatus(item.status) ? 'Active' : 'Inactive',
  ];
};

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { t } = useLocalization();
  const navigate = useNavigate();
  const location = useLocation();
  const [activeSection, setActiveSection] = useState('dashboard');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editFormData, setEditFormData] = useState({ name: user?.name || '', email: user?.email || '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [isEditingSettings, setIsEditingSettings] = useState(false);
  const [settingsFormData, setSettingsFormData] = useState(() => {
    const saved = localStorage.getItem('resellia_settings');
    return saved
      ? JSON.parse(saved)
      : {
        defaultStatus: '1 (active)',
        inactiveStatus: '0',
        escrowExpiry: '7 days',
      };
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [notification, setNotification] = useState({ message: '', type: '' });
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(true);
  const [dashboardTheme, setDashboardTheme] = useState(() => {
    const savedTheme = localStorage.getItem('resellia_dashboard_theme');
    if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [managementSearchQuery, setManagementSearchQuery] = useState('');
  const [dashboardCounts, setDashboardCounts] = useState({
    activeListings: null,
    sellerAccounts: null,
    completedOrders: null,
    catalogGroups: null,
  });
  const [adminStats, setAdminStats] = useState({
    dashboardCounts: { activeListings: 0, sellerAccounts: 0, completedOrders: 0, catalogGroups: 0 },
    revenueStats: {
      todaysCommission: 0,
      thisWeekCommission: 0,
      thisMonthCommission: 0,
      totalCommission: 0,
      todaysGrossSales: 0,
      thisWeekGrossSales: 0,
      thisMonthGrossSales: 0,
      totalGrossSales: 0,
      commissionRate: '10%',
    },
    userOverview: { total: 0, buyers: 0, sellers: 0, buyerPercentage: 0, sellerPercentage: 0 },
    weeklyChartPoints: [],
    revenueBars: [],
    recentOrders: [],
    recentCommissionOrders: [],
    recentProducts: [],
    topSellingProducts: [],
    recentPayments: [],
    customerReviews: [],
    activities: [],
    loading: true,
    error: '',
  });

  const [userOverview, setUserOverview] = useState({
    total: 0,
    buyers: 0,
    sellers: 0,
    buyerPercentage: 0,
    sellerPercentage: 0,
  });
  const [dashboardOverview, setDashboardOverview] = useState({
    recentProducts: [],
    activities: [],
    loading: true,
    error: '',
  });
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmModalData, setConfirmModalData] = useState({ title: '', message: '', onConfirm: () => { } });
  const userRolesLabel = Array.isArray(user?.roles) && user.roles.length > 0 ? user.roles.join(', ') : user?.role || 'admin';

  useEffect(() => {
    localStorage.setItem('resellia_dashboard_theme', dashboardTheme);
  }, [dashboardTheme]);

  useEffect(() => {
    if (activeSection !== 'dashboard' && activeSection !== 'analytics') return;

    let isCurrent = true;
    const fetchAdminStats = async () => {
      setAdminStats((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const token = localStorage.getItem('resellia_token');
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await request('/api/admin/stats', { headers });
        const payload = await res.json();

        if (res.ok && payload.success && payload.data) {
          if (isCurrent) {
            setAdminStats({
              ...payload.data,
              loading: false,
              error: '',
            });
            setDashboardCounts({
              activeListings: payload.data.dashboardCounts.activeListings,
              sellerAccounts: payload.data.dashboardCounts.sellerAccounts,
              completedOrders: payload.data.dashboardCounts.completedOrders,
              catalogGroups: payload.data.dashboardCounts.catalogGroups,
            });
            setUserOverview(payload.data.userOverview);
            setDashboardOverview({
              recentProducts: payload.data.recentProducts || [],
              activities: payload.data.activities || [],
              loading: false,
              error: '',
            });
          }
        } else {
          if (isCurrent) {
            setAdminStats((prev) => ({ ...prev, loading: false, error: payload.message || 'Could not load admin stats' }));
          }
        }
      } catch (err) {
        console.error('Error fetching admin stats:', err);
        if (isCurrent) {
          setAdminStats((prev) => ({ ...prev, loading: false, error: 'Could not load admin stats' }));
        }
      }
    };

    fetchAdminStats();
    return () => {
      isCurrent = false;
    };
  }, [activeSection, reloadTrigger]);

  useEffect(() => {
    if (!LIVE_ADMIN_SECTIONS.has(activeSection)) return undefined;
    const refreshInterval = window.setInterval(() => {
      setReloadTrigger((previous) => previous + 1);
    }, 30000);
    return () => window.clearInterval(refreshInterval);
  }, [activeSection]);

  useEffect(() => {
    setRowStatusChanges({});
    setShowAddForm(false);
    setAddFormData({});
    setAddFormError('');
    setIsEditing(false);
    setEditingId(null);
    setManagementSearchQuery('');
    setRawItems([]);
  }, [activeSection]);


  const handleEditProfile = () => {
    setIsEditingProfile(true);
    setEditFormData({ name: user?.name || '', email: user?.email || '' });
    setProfileError('');
  };

  const handleCancelEdit = () => {
    setIsEditingProfile(false);
    setProfileError('');
  };

  const handleSaveProfile = async () => {
    if (!editFormData.name.trim()) {
      setProfileError('Name is required');
      return;
    }
    if (!editFormData.email.trim()) {
      setProfileError('Email is required');
      return;
    }

    setSavingProfile(true);
    try {
      const token = localStorage.getItem('resellia_token');
      console.log('Token found:', !!token);
      console.log('Sending data:', editFormData);

      if (!token) {
        setProfileError('Session expired. Please login again.');
        setSavingProfile(false);
        return;
      }

      const response = await request('/api/auth/update-profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: editFormData.name,
          email: editFormData.email,
        }),
      });

      console.log('Response status:', response.status);
      console.log('Response ok:', response.ok);

      const data = await response.json();
      console.log('Response data:', data);

      if (!response.ok) {
        setProfileError(data.message || `Error: ${response.status}`);
        setSavingProfile(false);
        return;
      }

      // Update user in localStorage
      if (data.user) {
        localStorage.setItem('resellia_user', JSON.stringify(data.user));
        console.log('Profile updated successfully');
      }

      setIsEditingProfile(false);
      setProfileError('');
      setSavingProfile(false);

      // Show success notification
      setNotification({ message: 'Profile updated successfully!', type: 'success' });

      // Reload to show updated data
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (err) {
      console.error('Save profile error:', err);
      console.error('Error message:', err.message);
      setProfileError(`Network error: ${err.message}`);
      setSavingProfile(false);

      // Show error notification
      setNotification({ message: 'Failed to update profile', type: 'error' });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);
    }
  };

  const handleEditSettings = () => {
    setIsEditingSettings(true);
    setSettingsError('');
  };

  const handleCancelEditSettings = () => {
    setIsEditingSettings(false);
    setSettingsError('');
    setSettingsFormData({
      defaultStatus: '1 (active)',
      inactiveStatus: '0',
      escrowExpiry: '7 days',
    });
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      // Save to localStorage
      localStorage.setItem('resellia_settings', JSON.stringify(settingsFormData));
      console.log('Settings saved:', settingsFormData);

      setIsEditingSettings(false);
      setSettingsError('');
      setSavingSettings(false);

      // Show success notification
      setNotification({ message: 'Settings saved successfully!', type: 'success' });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);
    } catch (err) {
      console.error('Save settings error:', err);
      setSettingsError('Failed to save settings. Please try again.');
      setSavingSettings(false);

      // Show error notification
      setNotification({ message: 'Failed to save settings', type: 'error' });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);
    }
  };

  const [expandedParent, setExpandedParent] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addFormData, setAddFormData] = useState({});
  const [addFormError, setAddFormError] = useState('');
  const [addedItems, setAddedItems] = useState({
    brand: [],
    type: [],
    category: [],
    subcategory: [],
    variant: [],
    variant_option: [],
    products: [],
    sellers: [],
  });

  // State for fetched data
  const [fetchedData, setFetchedData] = useState({
    brand: [],
    type: [],
    category: [],
    subcategory: [],
    variant: [],
    variant_option: [],
    products: [],
    sellers: [],
    buyers: [],
  });
  const [loading, setLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [sectionError, setSectionError] = useState('');
  const [rowStatusChanges, setRowStatusChanges] = useState({});
  const [rawCatalog, setRawCatalog] = useState({
    brand: [],
    type: [],
    category: [],
    subcategory: [],
    variant: [],
    variant_option: [],
  });
  const [rawItems, setRawItems] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deletingItemId, setDeletingItemId] = useState(null);

  useEffect(() => {
    // derive active section from URL if present: /dashboard[/section]
    try {
      const parts = location.pathname.split('/').filter(Boolean);
      // parts like ['dashboard','brand']
      if (parts[0] === 'dashboard' && parts[1]) {
        const rawChildKey = parts[1];
        const childKey = (rawChildKey === 'catalog-requests' || rawChildKey === 'catalog_request' || rawChildKey === 'category_request' || rawChildKey === 'catalog-request')
          ? 'catalog_requests'
          : rawChildKey;
        setActiveSection(childKey);

        // determine parent for this child and expand it
        try {
          const parent = navItems.find((it) => it.children && it.children.some((c) => c.key === childKey));
          if (parent) setExpandedParent(parent.key);
          else setExpandedParent(childKey || 'dashboard');
        } catch (err) {
          setExpandedParent(childKey || 'dashboard');
        }
      } else {
        setActiveSection('dashboard');
        setExpandedParent(null);
      }
    } catch (e) {
      setActiveSection('dashboard');
      setExpandedParent(null);
    }
  }, [location.pathname]);

  // Fetch all raw catalog items for select option lists
  useEffect(() => {
    const fetchAllCatalog = async () => {
      const fetchResource = async (endpoint) => {
        try {
          const token = localStorage.getItem('resellia_token');
          const headers = { 'Content-Type': 'application/json' };
          if (token) {
            headers['Authorization'] = `Bearer ${token}`;
          }
          const res = await request(`/api/catalog/${endpoint}`, {
            headers
          });
          if (res.ok) {
            const json = await res.json();
            return json.data || json || [];
          }
        } catch (err) {
          console.error(`Error fetching raw catalog ${endpoint}:`, err);
        }
        return [];
      };

      try {
        const brands = await fetchResource('brands');
        const types = await fetchResource('types');
        const categories = await fetchResource('categories');
        const subcategories = await fetchResource('subcategories');
        const variants = await fetchResource('variants');
        const variantOptions = await fetchResource('variant-options');

        setRawCatalog({
          brand: brands,
          type: types,
          category: categories,
          subcategory: subcategories,
          variant: variants,
          variant_option: variantOptions,
        });
      } catch (err) {
        console.error('Error in fetchAllCatalog batch sequence:', err);
      }
    };

    if (['products', 'type', 'category', 'subcategory', 'variant', 'variant_option'].includes(activeSection)) {
      fetchAllCatalog();
    }
  }, [activeSection, reloadTrigger]);

  // Fetch data from backend based on active section
  useEffect(() => {
    const fetchSectionData = async () => {
      if (activeSection === 'dashboard' || activeSection === 'profile' || activeSection === 'settings' || activeSection === 'analytics' || activeSection === 'review_cases') {
        return; // Skip fetching for these sections
      }

      setLoading(true);
      setSectionError('');
      try {
        const token = localStorage.getItem('resellia_token');
        const apiEndpoints = {
          brand: '/api/catalog/brands',
          type: '/api/catalog/types',
          category: '/api/catalog/categories',
          subcategory: '/api/catalog/subcategories',
          variant: '/api/catalog/variants',
          variant_option: '/api/catalog/variant-options',
          products: '/api/products/admin/all',
          sellers: '/api/auth/users',
          buyers: '/api/auth/users',
          orders: '/api/admin/orders',
          payments: '/api/admin/payments',
          reviews: '/api/admin/reviews',
          catalog_requests: '/api/catalog/requests',
        };

        const endpoint = apiEndpoints[activeSection];
        if (!endpoint) {
          setLoading(false);
          return;
        }

        const response = await request(endpoint, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });

        if (response.ok) {
          const data = await response.json();
          const allUsers = data.data || data || [];
          const isTestUser = (u) => {
            const email = String(u?.email || '').toLowerCase();
            const name = String(u?.name || '').trim();
            return email.endsWith('@example.com') || email.includes('@example.com') || /^Test (Buyer|Seller)/i.test(name);
          };

          const isTestProduct = (p) => {
            const title = String(p?.title || '').trim();
            const sellerName = String(p?.user_id?.name || '').trim();
            const sellerEmail = String(p?.user_id?.email || '').toLowerCase();
            return /^Gold Ring \d{10,}$/i.test(title) || /^Test Seller/i.test(sellerName) || sellerEmail.includes('@example.com');
          };

          let items = activeSection === 'products'
            ? allUsers.filter((p) => !isTestProduct(p))
            : activeSection === 'sellers'
              ? allUsers.filter((item) => userHasRole(item, 'seller') && !isTestUser(item))
              : activeSection === 'buyers'
                ? allUsers.filter((item) => userHasRole(item, 'buyer') && !isTestUser(item))
                : allUsers;

          if (activeSection === 'payments' && Array.isArray(items)) {
            const seenKeys = new Set();
            items = items.filter((item) => {
              const key = String(item._id || item.paymentNo || item.invoice_no || '').trim();
              if (!key || seenKeys.has(key)) return false;
              seenKeys.add(key);
              return true;
            });
          }
          setRawItems(items);

          // Transform data to table row format
          const transformedData = items.map(item => {
            if (activeSection === 'buyers') {
              return [
                item._id || '',
                item.name || '',
                item.email || '',
                item.phone || 'N/A',
                item.provider || 'local',
                item.is_active ? 'Active' : 'Inactive'
              ];
            } else if (activeSection === 'sellers') {
              return [
                item._id || '',
                item.name || 'Unnamed seller',
                item.email || '',
                item.phone || 'N/A',
                item.is_verified ? 'Email confirmed' : 'Email unconfirmed'
              ];
            } else if (activeSection === 'orders') {
              return [
                item._id || '',
                item.invoice_no || `INV-${String(item._id).slice(-6)}`,
                item.buyerName || 'Customer',
                item.buyerEmail || 'N/A',
                formatProductPrice(item.grossAmount || item.total),
                formatProductPrice(item.commissionAmount || (toNumberValue(item.total) * 0.1)),
                item.status || 'Pending',
              ];
            } else if (activeSection === 'payments') {
              return [
                item._id || '',
                item.paymentNo || `#PAY-${String(item._id).slice(-6)}`,
                item.invoice_no || 'N/A',
                item.buyerName || 'Customer',
                formatProductPrice(item.grossAmount || item.amount),
                formatProductPrice(item.commissionAmount || (toNumberValue(item.amount) * 0.1)),
                item.status || 'Paid',
              ];
            } else if (activeSection === 'reviews' || activeSection === 'catalog_requests') {
              return item;
            } else {
              return mapSectionItemToRow(item, activeSection);
            }
          });

          setFetchedData(prev => ({
            ...prev,
            [activeSection]: (['reviews', 'catalog_requests', 'orders', 'payments'].includes(activeSection)) ? items : transformedData
          }));
        } else {
          throw new Error(`Request failed with status ${response.status}`);
        }
      } catch (err) {
        console.error('Error fetching data:', err);
        setSectionError(`Failed to load ${sectionPluralLabels[activeSection] || activeSection} — try again.`);
      } finally {
        setLoading(false);
      }
    };

    fetchSectionData();
  }, [activeSection, reloadTrigger]);

  const navItems = useMemo(
    () => [
      { key: 'dashboard', label: t('Dashboard'), icon: <DashboardIcon /> },
      { key: 'brand', label: t('Brand'), icon: <BrandIcon /> },
      { key: 'type', label: t('Type'), icon: <TypeIcon /> },
      {
        key: 'category',
        label: t('Category'),
        icon: <CategoryIcon />,
        children: [{ key: 'subcategory', label: t('Subcategory'), icon: <SubcategoryIcon /> }],
      },
      {
        key: 'variant',
        label: t('Variant'),
        icon: <VariantIcon />,
        children: [{ key: 'variant_option', label: t('Variant Option'), icon: <VariantOptionIcon /> }],
      },
      { key: 'products', label: t('Products'), icon: <InventoryIcon /> },
      { key: 'catalog_requests', label: t('Catalog Requests'), icon: <TrustIcon /> },
      { key: 'orders', label: t('Orders'), icon: <BagIcon /> },
      { key: 'payments', label: t('Payments'), icon: <ShieldIcon /> },
      { key: 'sellers', label: t('Sellers'), icon: <SellerIcon /> },
      { key: 'buyers', label: t('Buyers'), icon: <BuyerIcon /> },
      { key: 'reviews', label: t('Reviews'), icon: <TrustIcon /> },
      { key: 'review_cases', label: t('reviewReports') || 'Review Reports', icon: <TrustIcon /> },
      { key: 'analytics', label: t('Analytics'), icon: <ChartIcon /> },
      { key: 'profile', label: t('Profile'), icon: <ProfileIcon /> },
      { key: 'settings', label: t('Settings'), icon: <SettingsIcon /> },
    ],
    [t]
  );

  const section = useMemo(() => {
    const sections = {
      dashboard: {
        title: 'Jewelry Admin Overview',
        subtitle: 'Track listings, catalog records, accounts, and fulfillment from one place.',
      },
      brand: {
        title: 'Brand Management',
        subtitle: 'Maintain jewelry brands that feed the catalog structure.',
        action: 'Add Brand',
        tableTitle: 'Brand List',
        columns: ['ID', 'Icon', 'Title', 'Slug', 'Status', 'Actions'],
        rows: fetchedData.brand,
      },
      type: {
        title: 'Type Management',
        subtitle: 'Organize jewelry by product type under each brand.',
        action: 'Add Type',
        tableTitle: 'Type List',
        columns: ['ID', 'Icon', 'Title', 'Slug', 'Status', 'Actions'],
        rows: fetchedData.type,
      },
      category: {
        title: 'Category Management',
        subtitle: 'Group products by jewelry family and merchandising style.',
        action: 'Add Category',
        tableTitle: 'Category List',
        columns: ['ID', 'Icon', 'Title', 'Slug', 'Status', 'Actions'],
        rows: fetchedData.category,
      },
      subcategory: {
        title: 'Subcategory Management',
        subtitle: 'Fine-tune collections for higher conversion and cleaner browsing.',
        action: 'Add Subcategory',
        tableTitle: 'Subcategory List',
        columns: ['ID', 'Icon', 'Title', 'Slug', 'Status', 'Actions'],
        rows: fetchedData.subcategory,
      },
      variant: {
        title: 'Variant Management',
        subtitle: 'Track variants by metal, stone, and design style.',
        action: 'Add Variant',
        tableTitle: 'Variant List',
        columns: ['ID', 'Title', 'Slug', 'Status', 'Actions'],
        rows: fetchedData.variant,
      },
      variant_option: {
        title: 'Variant Option Management',
        subtitle: 'Keep jewelry options organized by size, carat, metal, and finish.',
        action: 'Add Option',
        tableTitle: 'Variant Options',
        columns: ['ID', 'Variant-ID', 'Title', 'Slug', 'Value', 'Status'],
        rows: fetchedData.variant_option,
      },
      products: {
        title: 'Product Management',
        subtitle: 'Review seller listings and remove products that should no longer appear in the marketplace.',
        action: 'Add Product',
        tableTitle: 'Seller Product List',
        columns: ['ID', 'Title', 'Seller', 'Seller Email', 'Brand', 'Type', 'Price', 'Condition', 'Status', 'Actions'],
        rows: fetchedData.products,
      },
      sellers: {
        title: 'Seller Management',
        subtitle: 'View registered seller accounts and account email status.',
        action: 'View Sellers',
        tableTitle: 'Registered Sellers',
        columns: ['ID', 'Seller', 'Email', 'Phone', 'Status'],
        rows: fetchedData.sellers,
      },
      buyers: {
        title: 'Buyer Management',
        subtitle: 'Track buyers and their activity.',
        action: 'View Buyers',
        tableTitle: 'Top Buyers',
        columns: ['ID', 'Name', 'Email', 'Phone', 'Provider', 'Status', 'Actions'],
        rows: fetchedData.buyers.length > 0 ? fetchedData.buyers : [],
      },
      orders: {
        title: 'Order Management',
        subtitle: 'Track customer orders, fulfillment status, and 10% platform commission.',
        action: 'View Orders',
        tableTitle: 'All Customer Orders',
        columns: ['ID', 'Invoice #', 'Buyer', 'Buyer Email', 'Gross Total', '10% Commission', 'Status'],
        rows: fetchedData.orders || [],
      },
      payments: {
        title: 'Payment & Commission Ledger',
        subtitle: 'Review recorded payment transactions and platform 10% commission fees.',
        action: 'View Payments',
        tableTitle: 'Recorded Payments',
        columns: ['Payment ID', 'Payment #', 'Invoice #', 'Buyer Name', 'Gross Sale', '10% Commission', 'Status'],
        rows: fetchedData.payments || [],
      },
      reviews: {
        title: 'Customer Reviews',
        subtitle: 'Monitor customer reviews, star ratings, and buyer feedback.',
        action: 'View Reviews',
        tableTitle: 'Customer Reviews List',
        columns: ['Review ID', 'Product Name', 'Buyer Name', 'Seller Name', 'Rating', 'Category Ratings', 'Comment', 'Review Date'],
        rows: fetchedData.reviews || [],
      },
      review_cases: {
        title: 'Review Reports & Seller Appeals',
        subtitle: 'Review seller reports and appeals, and make final moderation decisions.',
      },
      analytics: {
        title: 'Jewelry Analytics',
        subtitle: 'Study category performance and marketplace conversion.',
        action: 'Export Report',
      },
      profile: {
        title: 'Admin Profile',
        subtitle: 'Manage your identity and access settings.',
        action: 'Edit Profile',
        tableTitle: 'Profile Details',
        columns: ['Field', 'Value'],
        rows: [
          ['Name', user?.name || 'System Admin'],
          ['Email', user?.email || 'admin@resellia.com'],
          ['Role', userRolesLabel],
        ],
      },
      settings: {
        title: 'Marketplace Settings',
        subtitle: 'Adjust default values for marketplace workflows.',
        action: 'Save Settings',
        tableTitle: 'Current Defaults',
        columns: ['Setting', 'Value'],
        rows: [
          ['Default status', settingsFormData.defaultStatus],
          ['Inactive status', settingsFormData.inactiveStatus],
          ['Order processing time', settingsFormData.orderProcessingTime],
        ],
      },
    };

    const activeSec = sections[activeSection] || sections.dashboard;
    return {
      ...activeSec,
      title: t(activeSec.title) || activeSec.title,
      subtitle: t(activeSec.subtitle) || activeSec.subtitle,
      action: t(activeSec.action) || activeSec.action,
      tableTitle: t(activeSec.tableTitle) || activeSec.tableTitle,
      columns: (activeSec.columns || []).map((col) => t(col) || col),
    };
  }, [activeSection, user, settingsFormData, fetchedData, t]);

  // Merge added items with section rows
  const sectionWithAddedItems = useMemo(() => {
    const baseSection = section || { rows: [] };
    if (baseSection.rows && addedItems[activeSection]?.length > 0) {
      return {
        ...baseSection,
        rows: [...baseSection.rows, ...addedItems[activeSection]]
      };
    }
    return baseSection;
  }, [activeSection, addedItems, section]);

  const filteredManagementRows = useMemo(() => {
    const rows = sectionWithAddedItems.rows || [];
    const query = managementSearchQuery.trim().toLowerCase();
    if (!query) return rows;

    return rows.filter((row) => {
      return row.some((cell) => {
        if (cell === null || cell === undefined) return false;
        const cellString = typeof cell === 'object'
          ? (cell.title || cell.name || cell.email || cell._id || cell.slug || cell.value || JSON.stringify(cell))
          : String(cell);
        return cellString.toLowerCase().includes(query);
      });
    });
  }, [sectionWithAddedItems.rows, managementSearchQuery]);

  const currentNav = useMemo(() => {
    const parentKeys = navItems.map((item) => item.key);
    return navItems.map((item) => {
      const childKeys = item.children?.map((child) => child.key) || [];
      const active = activeSection === item.key || childKeys.includes(activeSection);
      return { ...item, active, parentKeys };
    });
  }, [activeSection, navItems]);

  const dashboardSearchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    const entries = [
      ...(adminStats.recentOrders || []).map((order) => ({
        id: order.id,
        type: 'Order',
        title: `${order.invoice_no || 'Order'} - ${order.buyerName || 'Customer'}`,
        detail: [order.productTitle, order.sellerName, order.status].filter(Boolean).join(' | '),
        section: 'orders',
      })),
      ...(adminStats.recentPayments || []).map((payment) => ({
        id: payment.id,
        type: 'Payment',
        title: `${payment.paymentNo || 'Payment'} - ${payment.buyerName || 'Customer'}`,
        detail: [payment.status, `৳${Number(payment.grossAmount || 0).toLocaleString()}`].join(' | '),
        section: 'payments',
      })),
      ...(adminStats.customerReviews || []).map((review) => ({
        id: review.id,
        type: 'Review',
        title: review.name || 'Customer',
        detail: review.text || '',
        section: 'reviews',
      })),
      ...(adminStats.recentProducts || []).map((product) => ({
        id: product._id,
        type: 'Product',
        title: product.title || 'Product',
        detail: [product.user_id?.name, product.brand_id?.title, product.type_id?.title].filter(Boolean).join(' | '),
        section: 'products',
      })),
      ...Object.entries(fetchedData).flatMap(([sectionKey, items]) => {
        const typeBySection = {
          brand: 'Brand',
          type: 'Type',
          category: 'Category',
          subcategory: 'Subcategory',
          variant: 'Variant',
          variant_option: 'Variant option',
          products: 'Product',
          sellers: 'Seller',
          buyers: 'Buyer',
          orders: 'Order',
          payments: 'Payment',
          reviews: 'Review',
          catalog_requests: 'Catalog request',
        };
        const sectionName = sectionKey === 'catalog_requests' ? 'catalog_requests' : sectionKey;
        return (Array.isArray(items) ? items : []).map((item) => {
          if (Array.isArray(item)) {
            const titleIndex = ['brand', 'type', 'category', 'subcategory', 'variant', 'variant_option'].includes(sectionName) ? 2 : 1;
            return {
              id: item[0],
              type: typeBySection[sectionName] || 'Record',
              title: String(item[titleIndex] || item[1] || item[0] || 'Record'),
              detail: item.slice(titleIndex + 1).filter(Boolean).join(' | '),
              section: sectionName,
            };
          }
          const product = item.product_data || {};
          const title = item.invoice_no
            ? `${item.invoice_no} - ${item.buyerName || 'Customer'}`
            : item.productTitle
              ? `${item.productTitle} - ${item.buyerName || 'Customer'}`
              : item.title || item.name || product.title || item.email || item._id;
          const details = item.invoice_no
            ? [item.sellerName, item.status]
            : item.productTitle
              ? [item.comment, item.rating ? `${item.rating} / 5` : '']
              : [item.email, item.status, item.requested_value];
          return {
            id: item._id,
            type: typeBySection[sectionName] || 'Record',
            title: String(title || 'Record'),
            detail: details.filter(Boolean).join(' | '),
            section: sectionName,
          };
        });
      }),
    ];

    const seen = new Set();
    return entries
      .filter((entry) => `${entry.type} ${entry.title} ${entry.detail}`.toLowerCase().includes(query))
      .filter((entry) => {
        const key = `${entry.section}-${entry.id || entry.title}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 8);
  }, [searchQuery, adminStats, fetchedData]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const emptyProductForm = () => ({
    title: '',
    subtitle: '',
    description: '',
    condition: 'Good',
    price: '',
    discount_type: '',
    discount_amount: '',
    type_id: '',
    brand_id: '',
    category_ids: [],
    subcategory_ids: [],
    variant_ids: [],
    variant_option_ids: [],
    status: 1,
    coverImageFile: null,
    moreImagesFiles: [],
    existingMoreImages: [],
    existingCoverImage: '',
    removeCoverImage: false,
  });

  const openProductForm = (product = null) => {
    if (!product) {
      setAddFormData(emptyProductForm());
      setAddFormError('');
      setShowAddForm(true);
      setIsEditing(false);
      setEditingId(null);
      return;
    }

    const ids = (values) => (values || []).map((value) => value?._id || value).filter(Boolean);
    setEditingId(product._id);
    setIsEditing(true);
    setAddFormData({
      _id: product._id,
      title: product.title || '',
      subtitle: product.subtitle || '',
      description: product.description || '',
      condition: product.condition || 'Good',
      price: toNumberValue(product.price) || '',
      discount_type: product.discount_type || '',
      discount_amount: toNumberValue(product.discount_amount) || '',
      type_id: product.type_id?._id || product.type_id || '',
      brand_id: product.brand_id?._id || product.brand_id || '',
      category_ids: ids(product.categories),
      subcategory_ids: ids(product.subcategories),
      variant_ids: ids(product.variants),
      variant_option_ids: ids(product.variant_options),
      status: product.status ?? 1,
      coverImageFile: null,
      moreImagesFiles: [],
      existingMoreImages: product.more_images || [],
      existingCoverImage: product.cover_image || '',
      removeCoverImage: false,
    });
    setAddFormError('');
    setShowAddForm(true);
  };

  const productHierarchy = getAdminProductHierarchy(rawCatalog, addFormData);
  const updateProductHierarchy = (changes) => {
    setAddFormData((current) => normalizeAdminProductHierarchy(rawCatalog, { ...current, ...changes }));
  };

  const getSectionFields = () => {
    switch (activeSection) {
      case 'products':
        return [];
      case 'brand':
        return [
          { key: 'Brand', label: 'Brand Name', type: 'text', placeholder: 'e.g. Gold & Glam' },
          { key: 'Icon', label: 'Icon (Emoji or Icon Code)', type: 'text', placeholder: 'e.g. 💎' },
        ];
      case 'type':
        return [
          { key: 'Type', label: 'Type Name', type: 'text', placeholder: 'e.g. Luxury Gold' },
          {
            key: 'Brand',
            label: 'Brand',
            type: 'select',
            options: (rawCatalog.brand || []).map((b) => ({ value: b._id, label: b.title })),
          },
        ];
      case 'category':
        return [
          { key: 'Category', label: 'Category Name', type: 'text', placeholder: 'e.g. Rings' },
          {
            key: 'Type',
            label: 'Product Type',
            type: 'select',
            options: (rawCatalog.type || []).map((t) => ({ value: t._id, label: t.title })),
          },
        ];
      case 'subcategory':
        return [
          { key: 'Subcategory', label: 'Subcategory Name', type: 'text', placeholder: 'e.g. Bridal Rings' },
          {
            key: 'Category',
            label: 'Parent Category',
            type: 'select',
            options: (rawCatalog.category || []).map((c) => ({ value: c._id, label: c.title })),
          },
        ];
      case 'variant':
        return [
          { key: 'Variant', label: 'Variant Name', type: 'text', placeholder: 'e.g. Halo Ring' },
        ];
      case 'variant_option':
        return [
          {
            key: 'Variant',
            label: 'Parent Variant',
            type: 'select',
            options: (rawCatalog.variant || []).map((v) => ({ value: v._id, label: v.title })),
          },
          { key: 'Option Name', label: 'Option Name', type: 'text', placeholder: 'e.g. Metal, Stone' },
          { key: 'Option Value', label: 'Option Value', type: 'text', placeholder: 'e.g. 18K Gold, Diamond' },
        ];
      default:
        return [];
    }
  };

  const handleAddClick = () => {
    if (activeSection === 'products') {
      openProductForm();
      return;
    }
    setShowAddForm(true);
    setAddFormData({});
    setAddFormError('');
    setIsEditing(false);
    setEditingId(null);
  };

  const handleCancelAdd = () => {
    setShowAddForm(false);
    setAddFormData({});
    setAddFormError('');
    setIsEditing(false);
    setEditingId(null);
  };

  const handleEditClick = (itemId) => {
    const item = rawItems.find(it => it._id === itemId);
    if (!item) {
      alert("Editing is only supported for live database catalog items.");
      return;
    }

    if (activeSection === 'products') {
      openProductForm(item);
      return;
    }

    setEditingId(itemId);
    setIsEditing(true);

    const formData = {};
    if (activeSection === 'brand') {
      formData.Brand = item.title;
      formData.Icon = item.icon;
    } else if (activeSection === 'type') {
      formData.Type = item.title;
      formData.Brand = item.brand_id?._id || item.brand_id || '';
    } else if (activeSection === 'category') {
      formData.Category = item.title;
      formData.Type = item.type_id?._id || item.type_id || '';
    } else if (activeSection === 'subcategory') {
      formData.Subcategory = item.title;
      formData.Category = item.category_id?._id || item.category_id || '';
    } else if (activeSection === 'variant') {
      formData.Variant = item.title;
    }
    formData.Status = isActiveCatalogStatus(item.status) ? 'Active' : 'Inactive';

    setAddFormData(formData);
    setShowAddForm(true);
    setAddFormError('');
  };

  const handleDeleteClick = (itemId) => {
    const item = rawItems.find(it => it._id === itemId);
    if (!item) {
      alert("Deleting is only supported for live database catalog items.");
      return;
    }

    const sectionName = activeSection === 'buyers' ? 'buyer' : activeSection === 'products' ? 'product' : activeSection;
    const productOwner = activeSection === 'products'
      ? item.user_id?.name || item.user_id?.email || 'this seller'
      : '';
    setConfirmModalData({
      title: `Delete ${sectionName}`,
      message: activeSection === 'products'
        ? `Delete “${item.title || 'Untitled product'}” listed by ${productOwner}? This action cannot be undone.`
        : `Are you sure you want to delete this ${sectionName}?`,
      onConfirm: () => handleDelete(itemId),
    });
    setShowConfirmModal(true);
  };

  const handleDelete = async (itemId) => {
    setShowConfirmModal(false);
    setDeletingItemId(itemId);

    try {
      const token = localStorage.getItem('resellia_token');
      const apiEndpoints = {
        brand: '/api/catalog/brands',
        type: '/api/catalog/types',
        category: '/api/catalog/categories',
        subcategory: '/api/catalog/subcategories',
        variant: '/api/catalog/variants',
        products: '/api/products',
        buyers: '/api/auth/users',
        sellers: '/api/auth/users',
        reviews: '/api/admin/reviews',
      };
      const endpoint = apiEndpoints[activeSection];
      if (!endpoint) return;

      const response = await request(`${endpoint}/${itemId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        setNotification({ message: errData.message || 'Failed to delete item', type: 'error' });
        setTimeout(() => setNotification({ message: '', type: '' }), 4000);
        return;
      }

      const successMessage = activeSection === 'buyers'
        ? 'Buyer deleted successfully!'
        : activeSection === 'products'
          ? 'Product deleted successfully!'
          : `${activeSection} deleted successfully!`;
      setNotification({ message: successMessage, type: 'success' });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);

      // Remove from frontend state immediately without forcing hard page reloads
      setFetchedData(prev => ({
        ...prev,
        [activeSection]: (prev[activeSection] || []).filter((row) => (
          String(Array.isArray(row) ? row[0] : row?._id) !== String(itemId)
        ))
      }));
      setRawItems(prev => prev.filter(it => it._id !== itemId));
      setReloadTrigger((previous) => previous + 1);
    } catch (err) {
      console.error('Error deleting item:', err);
      setNotification({ message: `Could not delete item: ${err.message}`, type: 'error' });
      setTimeout(() => setNotification({ message: '', type: '' }), 4000);
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleApproveRequest = async (id) => {
    try {
      const token = localStorage.getItem('resellia_token');
      const response = await request(`/api/catalog/requests/${id}/approve`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Approval failed');
      setNotification({ message: 'Catalog request approved successfully!', type: 'success' });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);
      setReloadTrigger((prev) => prev + 1);
    } catch (err) {
      console.error('Error approving request:', err);
      alert(err.message);
    }
  };

  const handleRejectRequest = async (id) => {
    try {
      const token = localStorage.getItem('resellia_token');
      const response = await request(`/api/catalog/requests/${id}/reject`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Rejection failed');
      setNotification({ message: 'Catalog request rejected.', type: 'success' });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);
      setReloadTrigger((prev) => prev + 1);
    } catch (err) {
      console.error('Error rejecting request:', err);
      alert(err.message);
    }
  };

  const handleAddSubmit = async () => {
    if (activeSection === 'products') {
      const requiredProductFields = [
        ['title', 'Title'],
        ['brand_id', 'Brand'],
        ['type_id', 'Type'],
        ['price', 'Price'],
      ];

      for (const [key, label] of requiredProductFields) {
        if (!addFormData[key] || !String(addFormData[key]).trim()) {
          setAddFormError(`"${label}" is required`);
          return;
        }
      }

      try {
        const data = new FormData();
        ['title', 'subtitle', 'description', 'condition', 'price', 'type_id', 'brand_id', 'status'].forEach((key) => {
          const value = addFormData[key];
          if (value !== undefined && value !== null) data.append(key, value);
        });
        ['category_ids', 'subcategory_ids', 'variant_ids', 'variant_option_ids'].forEach((key) => {
          data.append(key, JSON.stringify(addFormData[key] || []));
        });
        data.append('discount_type', addFormData.discount_type || '');
        data.append('discount_amount', addFormData.discount_type ? (addFormData.discount_amount || 0) : 0);
        if (addFormData.coverImageFile) data.append('cover_image', addFormData.coverImageFile);
        if (addFormData._id && addFormData.removeCoverImage && !addFormData.coverImageFile) data.append('remove_cover_image', '1');
        if (addFormData._id) data.append('existing_more_images', JSON.stringify(addFormData.existingMoreImages || []));
        (addFormData.moreImagesFiles || []).forEach((file) => data.append('more_images', file));

        const endpoint = addFormData._id ? `/api/products/${addFormData._id}` : '/api/products';
        const response = await request(endpoint, {
          method: addFormData._id ? 'PUT' : 'POST',
          body: data,
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.message || 'Could not save product');
        }

        setNotification({
          message: addFormData._id ? 'Product updated successfully!' : 'Product added successfully!',
          type: 'success'
        });
        setTimeout(() => setNotification({ message: '', type: '' }), 3000);
        setShowAddForm(false);
        setAddFormData({});
        setAddFormError('');
        setIsEditing(false);
        setEditingId(null);
        setReloadTrigger((value) => value + 1);
      } catch (err) {
        setAddFormError(err.message || 'Could not save product');
      }
      return;
    }

    const fields = getSectionFields();
    for (const f of fields) {
      if (!addFormData[f.key] || !addFormData[f.key].toString().trim()) {
        setAddFormError(`"${f.label}" is required`);
        return;
      }
    }

    setSavingSettings(true);
    try {
      const token = localStorage.getItem('resellia_token');
      const apiEndpoints = {
        brand: '/api/catalog/brands',
        type: '/api/catalog/types',
        category: '/api/catalog/categories',
        subcategory: '/api/catalog/subcategories',
        variant: '/api/catalog/variants',
        variant_option: '/api/catalog/variant-options',
      };

      const endpoint = apiEndpoints[activeSection];
      if (!endpoint) {
        setAddFormError('Endpoint not found');
        return;
      }

      const body = {
        ...addFormData,
        Status: addFormData.Status || 'Active'
      };

      const requestUrl = isEditing
        ? `${endpoint}/${editingId}`
        : endpoint;

      const response = await request(requestUrl, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errData = await response.json();
        setAddFormError(errData.message || `Failed to ${isEditing ? 'update' : 'add'} item in database`);
        return;
      }

      const responseData = await response.json();
      const savedItem = responseData.data || responseData;

      if (savedItem?._id) {
        setRawItems((previousItems) => {
          const itemExists = previousItems.some((item) => item._id === savedItem._id);
          return itemExists
            ? previousItems.map((item) => item._id === savedItem._id ? savedItem : item)
            : [...previousItems, savedItem];
        });
        setFetchedData((previousData) => {
          const savedRow = mapSectionItemToRow(savedItem, activeSection);
          const previousRows = previousData[activeSection] || [];
          const rowExists = previousRows.some((row) => row[0] === savedItem._id);
          return {
            ...previousData,
            [activeSection]: rowExists
              ? previousRows.map((row) => row[0] === savedItem._id ? savedRow : row)
              : [...previousRows, savedRow],
          };
        });
      }

      // Show success notification
      setNotification({
        message: isEditing
          ? `${activeSection} updated successfully!`
          : `New ${activeSection} added successfully!`,
        type: 'success'
      });
      setTimeout(() => setNotification({ message: '', type: '' }), 3000);

      // Reset form
      setShowAddForm(false);
      setAddFormData({});
      setAddFormError('');
      setIsEditing(false);
      setEditingId(null);

      // Reload lists using the trigger
      setReloadTrigger(prev => prev + 1);
    } catch (err) {
      console.error('Error submitting form:', err);
      setAddFormError('Network error: ' + err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className={`dash-wrapper dashboard-theme-${dashboardTheme}`}>
      <aside className={`dash-sidebar ${isSidebarOpen ? 'open' : 'closed'}`}>
        <div className="dash-logo">
          <LogoIcon />
          <span>ReSellia</span>
        </div>

        <nav className="dash-nav">
          {currentNav.map((item) => (
            <div key={item.key} className="nav-group">
              <button
                type="button"
                className={`nav-item ${item.active ? 'active' : ''}`}
                onClick={() => {
                  if (item.children && item.children.length > 0) {
                    const isExpanded = expandedParent === item.key;
                    if (isExpanded) {
                      // if a child is currently active, navigate to parent route instead of collapsing
                      const childKeys = item.children.map((c) => c.key);
                      if (childKeys.includes(activeSection) && activeSection !== item.key) {
                        setActiveSection(item.key);
                        navigate(`/dashboard/${item.key}`);
                        return;
                      }

                      // otherwise collapse parent: go back to main dashboard
                      setExpandedParent(null);
                      setActiveSection('dashboard');
                      navigate('/dashboard');
                    } else {
                      // expand parent and navigate to its route
                      setExpandedParent(item.key);
                      setActiveSection(item.key);
                      navigate(`/dashboard/${item.key}`);
                    }
                  } else {
                    setActiveSection(item.key);
                    setExpandedParent(null);
                    navigate(`/dashboard/${item.key}`);
                  }
                }}
              >
                {item.icon}
                {t(item.label) || item.label}
              </button>

              {item.children && expandedParent === item.key && (
                <div className="nav-children">
                  {item.children.map((child) => (
                    <button
                      key={child.key}
                      type="button"
                      className={`nav-item nav-child ${activeSection === child.key ? 'active' : ''}`}
                      onClick={() => {
                        setActiveSection(child.key);
                        setExpandedParent(item.key);
                        navigate(`/dashboard/${child.key}`);
                      }}
                    >
                      {child.icon}
                      {t(child.label) || child.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button className="sidebar-logout" onClick={handleLogout}>
            <LogoutIcon /> {t('logout') || 'Logout'}
          </button>
        </div>
      </aside>

      <main className={`dash-main ${isSidebarOpen ? '' : 'full-width'}`}>
        {notification.message && (
          <div className={`notification notification-${notification.type}`}>
            {notification.message}
          </div>
        )}
        {activeSection === 'dashboard' ? (
          <div className="admin-overview">
            <header className="overview-topbar">
              <div className="overview-search-wrap">
                <label className="overview-search">
                  <span aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    placeholder={t('searchPlaceholder') || "Search products, orders, or buyers..."}
                    aria-label="Search dashboard"
                    aria-controls="dashboard-search-results"
                    aria-expanded={Boolean(searchQuery.trim())}
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setSearchQuery('');
                      if (event.key === 'Enter' && dashboardSearchResults[0]) {
                        navigate(`/dashboard/${dashboardSearchResults[0].section}`);
                        setSearchQuery('');
                      }
                    }}
                  />
                  {searchQuery && (
                    <button type="button" className="overview-search-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">×</button>
                  )}
                </label>
                {searchQuery.trim() && (
                  <div id="dashboard-search-results" className="overview-search-results" role="listbox">
                    {dashboardSearchResults.length > 0 ? dashboardSearchResults.map((result) => (
                      <button
                        type="button"
                        role="option"
                        aria-selected="false"
                        key={`${result.type}-${result.title}`}
                        onClick={() => {
                          navigate(`/dashboard/${result.section}`);
                          setSearchQuery('');
                        }}
                      >
                        <span>{t(result.type) || result.type}</span>
                        <strong>{result.title}</strong>
                        <small>{result.detail}</small>
                      </button>
                    )) : (
                      <p>No results found for “{searchQuery.trim()}”</p>
                    )}
                  </div>
                )}
              </div>
              <div className="overview-top-actions">
                <button
                  type="button"
                  className="overview-theme-toggle"
                  aria-label={`Switch to ${dashboardTheme === 'dark' ? 'light' : 'dark'} theme`}
                  aria-pressed={dashboardTheme === 'light'}
                  title={`Switch to ${dashboardTheme === 'dark' ? 'light' : 'dark'} theme`}
                  onClick={() => setDashboardTheme((currentTheme) => currentTheme === 'dark' ? 'light' : 'dark')}
                >
                  <span className="theme-toggle-icon" aria-hidden="true">
                    {dashboardTheme === 'dark' ? <MoonIcon /> : <SunIcon />}
                  </span>
                  <span className="theme-toggle-track" aria-hidden="true">
                    <i />
                  </span>
                </button>
                <NotificationCenter theme={dashboardTheme} />
                <button
                  type="button"
                  className="overview-profile"
                  onClick={() => navigate('/dashboard/profile')}
                >
                  <span className="overview-avatar">
                    <img
                      src={
                        user?.avatar
                          ? user.avatar.startsWith('http')
                            ? user.avatar
                            : getAssetUrl(user.avatar)
                          : "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTIiIGZpbGw9IiNlMmU4ZjAiLz48cGF0aCBkPSJNMTIgMTJjMi4yMSAwIDQtMS43OSA0LTRzLTEuNzktNC00LTQtNCAxLjc5LTQgNCAxLjc5IDQgNCA0em0wIDJjLTIuNjcgMC04IDEuMzQtOCA0djEuMmExMiAxMiAwIDAgMCAxNiAwVjE4YzAtMi42Ni01LjMzLTQtOC00eiIgZmlsbD0iIzk0YTNiOCIvPjwvc3ZnPg=="
                      }
                      alt=""
                    />
                  </span>
                  <span><strong>{user?.name || 'Admin'}</strong></span>
                  <span aria-hidden="true">⌄</span>
                </button>
              </div>
            </header>

            <section className="overview-hero">
              <div>
                <h1>{t('welcomeBack') || 'Welcome Back,'} <span>{user?.name?.split(' ')[0] || 'Admin'} ♛</span></h1>
                <p>{t('storeStatusDesc') || "Here's what's happening with your store today."}</p>
              </div>
            </section>

            <section className="overview-stat-grid" aria-label="Marketplace summary">
              {dashboardStats.map((stat) => (
                <button
                  type="button"
                  key={stat.label}
                  className={`overview-stat-card ${stat.accent}`}
                  onClick={() => navigate(`/dashboard/${stat.section}`)}
                >
                  <span className="overview-stat-icon" aria-hidden="true">
                    {stat.accent === 'gold' && <ViewIcon />}
                    {stat.accent === 'rose' && <CheckIcon />}
                    {stat.accent === 'slate' && <ShieldCheckIcon />}
                    {stat.accent === 'emerald' && <TrustIcon />}
                  </span>
                  <span className="overview-stat-copy">
                    <small>{t(stat.label) || stat.label}</small>
                    <strong>{stat.key ? (dashboardCounts[stat.key] ?? '—') : stat.value}</strong>
                    <em>{t(stat.meta) || stat.meta}</em>
                  </span>
                </button>
              ))}
            </section>

            <section className="overview-chart-grid">
              <article className="overview-panel sales-panel">
                <PanelHeading title="Sales Overview" />
                <div className="line-chart" aria-label="Sales trend chart">
                  <div className="chart-y-labels">
                    {(() => {
                      const maxSales = Math.max(100, ...(adminStats.weeklyChartPoints || []).map((p) => p.grossSales || 0));
                      const fmt = (n) => n >= 1000 ? `৳${Math.round(n / 1000)}k` : `৳${Math.round(n)}`;
                      return [fmt(maxSales), fmt(maxSales * 0.75), fmt(maxSales * 0.5), fmt(maxSales * 0.25), '৳0'].map((lbl, idx) => (
                        <span key={idx}>{lbl}</span>
                      ));
                    })()}
                  </div>
                  <svg viewBox="0 0 520 160" preserveAspectRatio="none" role="img" aria-label="Live Sales Trend Chart">
                    <defs>
                      <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#d8a52d" stopOpacity=".24" />
                        <stop offset="1" stopColor="#d8a52d" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {(() => {
                      const pts = adminStats.weeklyChartPoints || [];
                      if (!pts.length) return null;
                      const maxSales = Math.max(1, ...pts.map((p) => p.grossSales || 0));
                      const stepX = 520 / Math.max(1, pts.length - 1);
                      const validPts = pts.map((p, idx) => ({ ...p, originalIdx: idx })).filter(p => !p.isFuture);
                      if (!validPts.length) return null;
                      const coords = validPts.map((p) => {
                        const x = Math.round(p.originalIdx * stepX);
                        const y = Math.round(140 - ((p.grossSales || 0) / maxSales) * 118);
                        return { x, y };
                      });
                      const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
                      const lastX = coords[coords.length - 1]?.x || 0;
                      const pathD = `M0 160 L${coords.map((c) => `${c.x} ${c.y}`).join(' L')} L${lastX} 160 Z`;
                      return (
                        <>
                          <path className="chart-area" d={pathD} />
                          <polyline points={polylinePoints} />
                        </>
                      );
                    })()}
                  </svg>
                  <div className="chart-x-labels">
                    {(adminStats.weeklyChartPoints || []).map((p) => (
                      <span key={p.label}>{p.label}</span>
                    ))}
                  </div>
                </div>
              </article>

              <article className="overview-panel revenue-panel">
                <PanelHeading title="Platform Revenue (10% Commission)" />
                <div style={{ padding: '4px 12px', fontSize: '12px', color: 'var(--accent-gold)' }}>
                  Total Comm: <strong>৳{Number(adminStats.revenueStats?.totalCommission || 0).toLocaleString()}</strong>
                  <span style={{ opacity: 0.7, marginLeft: '8px' }}>(This Month: ৳{Number(adminStats.revenueStats?.thisMonthCommission || 0).toLocaleString()})</span>
                </div>
                <div className="bar-chart" aria-label="Weekly revenue chart">
                  {(adminStats.revenueBars || []).map((bar, index) => (
                    <div className="bar-column" key={index}>
                      <span
                        style={{ height: `${bar.heightPercentage}%` }}
                        title={`10% Platform Commission: ৳${Number(bar.commission || 0).toLocaleString()}`}
                      />
                      <small>{bar.weekLabel}</small>
                    </div>
                  ))}
                </div>
              </article>

              <article className="overview-panel users-panel">
                <PanelHeading title="User Overview" compact />
                <div className="user-overview-body">
                  <div
                    className="user-donut"
                    style={{ '--buyer-share': `${adminStats.userOverview?.buyerPercentage || 0}%` }}
                    aria-label={`${adminStats.userOverview?.total || 0} total users: ${adminStats.userOverview?.buyers || 0} buyers and ${adminStats.userOverview?.sellers || 0} sellers`}
                  >
                    <span>{(adminStats.userOverview?.total || 0).toLocaleString('en-BD')}<small>{t('Total Users') || 'Total Users'}</small></span>
                  </div>
                  <div className="user-legend">
                    <p><i className="buyer-dot" /> {t('Buyers') || 'Buyers'} <strong>{(adminStats.userOverview?.buyers || 0).toLocaleString('en-BD')} <small>({adminStats.userOverview?.buyerPercentage || 0}%)</small></strong></p>
                    <p><i className="seller-dot" /> {t('Sellers') || 'Sellers'} <strong>{(adminStats.userOverview?.sellers || 0).toLocaleString('en-BD')} <small>({adminStats.userOverview?.sellerPercentage || 0}%)</small></strong></p>
                  </div>
                </div>
              </article>
            </section>

            <section className="overview-data-grid">
              <article className="overview-panel recent-orders">
                <PanelHeading title="Recent Orders" action="View All" onAction={() => navigate('/dashboard/orders')} />
                <div className="mini-table-wrap">
                  <table className="overview-table">
                    <thead><tr><th>{t('Order ID') || 'Order ID'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Seller') || 'Seller'}</th><th>{t('Product') || 'Product'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('10% Commission') || '10% Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
                    <tbody>
                      {adminStats.recentOrders && adminStats.recentOrders.length > 0 ? (
                        adminStats.recentOrders.map((o) => (
                          <tr key={o.id}>
                            <td>{o.invoice_no}</td>
                            <td>{o.buyerName}</td>
                            <td>{o.sellerName}</td>
                            <td>{o.productTitle}</td>
                            <td>৳{Number(o.grossAmount || 0).toLocaleString()}</td>
                            <td style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>৳{Number(o.commissionAmount || 0).toLocaleString()}</td>
                            <td><StatusPill status={o.status} /></td>
                          </tr>
                        ))
                      ) : (
                        <tr><td colSpan={7} style={{ textAlign: 'center', opacity: 0.5, padding: '24px' }}>{t('noRecentOrders') || 'No recent orders yet'}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="overview-panel pending-products">
                <PanelHeading title="Recent Products" action="View All" onAction={() => navigate('/dashboard/products')} />
                <ProductList
                  products={adminStats.recentProducts || []}
                  loading={adminStats.loading}
                  error={adminStats.error}
                />
              </article>

              <article className="overview-panel top-products">
                <PanelHeading title="Top Selling Products" action="View All" onAction={() => navigate('/dashboard/products')} />
                <ProductList
                  products={adminStats.topSellingProducts || []}
                  loading={adminStats.loading}
                  error={adminStats.error}
                />
              </article>
            </section>

            <section className="overview-bottom-grid">
              <article className="overview-panel payments-panel">
                <PanelHeading title="Recent Payments (10% Comm)" action="View All" onAction={() => navigate('/dashboard/payments')} />
                <div className="payment-list">
                  {adminStats.recentPayments && adminStats.recentPayments.length > 0 ? (
                    adminStats.recentPayments.map((payment) => (
                      <div key={payment.id}>
                        <strong>{payment.paymentNo}</strong>
                        <span>{payment.buyerName}</span>
                        <b>৳{Number(payment.grossAmount || 0).toLocaleString()} <small style={{ color: 'var(--accent-gold)' }}>(Comm: ৳{Number(payment.commissionAmount || 0).toLocaleString()})</small></b>
                        <em>{payment.status}</em>
                        <small>{formatRelativeTime(payment.createdAt)}</small>
                      </div>
                    ))
                  ) : (
                    <p className="overview-empty-state">{t('noRecentPayments') || 'No recent payments yet.'}</p>
                  )}
                </div>
              </article>

              <article className="overview-panel reviews-panel">
                <PanelHeading title="Customer Reviews" action="View All" onAction={() => navigate('/dashboard/reviews')} />
                <div className="review-list">
                  {adminStats.customerReviews && adminStats.customerReviews.length > 0 ? (
                    adminStats.customerReviews.map((review) => (
                      <div key={review.id}>
                        <i>{review.initial}</i>
                        <p>
                          <strong>{review.name} <span>{review.rating}</span></strong>
                          <small>{review.text || t('noComment') || 'No comment'}</small>
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="overview-empty-state">{t('noCustomerReviews') || 'No customer reviews yet.'}</p>
                  )}
                </div>
              </article>

              <article className="overview-panel activity-panel">
                <PanelHeading title="Platform Activity" />
                <div className="activity-list">
                  {adminStats.loading ? (
                    <p className="overview-empty-state">{t('loadingActivity') || 'Loading activity...'}</p>
                  ) : adminStats.error ? (
                    <p className="overview-empty-state overview-empty-state--error">{adminStats.error}</p>
                  ) : (!adminStats.activities || adminStats.activities.length === 0) ? (
                    <p className="overview-empty-state">{t('noRecentActivity') || 'No recent activity.'}</p>
                  ) : adminStats.activities.map((activity) => (
                    <div key={activity.id}>
                      <i />
                      <span>{activity.message}</span>
                      <small>{formatRelativeTime(activity.createdAt)}</small>
                    </div>
                  ))}
                </div>
              </article>
            </section>

            <footer className="overview-footer">© 2026 ReSellia. All rights reserved.</footer>
          </div>
        ) : activeSection === 'profile' ? (
          <Profile />
        ) : activeSection === 'settings' ? (
          <Settings />
        ) : activeSection === 'analytics' ? (
          <AnalyticsView adminStats={adminStats} onRefresh={() => setReloadTrigger((prev) => prev + 1)} />
        ) : activeSection === 'reviews' ? (
          <AdminReviewsView reviews={fetchedData.reviews || []} onDelete={handleDeleteClick} />
        ) : activeSection === 'review_cases' ? (
          <AdminReviewCasesView />
        ) : activeSection === 'catalog_requests' ? (
          <AdminCatalogRequestsView
            theme={dashboardTheme}
            requests={fetchedData.catalog_requests || []}
            onApprove={handleApproveRequest}
            onReject={handleRejectRequest}
            loading={loading}
          />
        ) : activeSection === 'products' && !showAddForm ? (
          <AdminProductManagement
            products={rawItems}
            catalog={rawCatalog}
            onAddProduct={() => openProductForm()}
            onEditProduct={(product) => openProductForm(product)}
            onDeleteProduct={(product) => handleDeleteClick(product._id || product)}
            loading={loading}
            t={t}
          />
        ) : ['brand', 'type', 'category', 'subcategory', 'variant', 'variant_option'].includes(activeSection) && !showAddForm ? (
          <AdminCatalogManagement
            section={activeSection}
            items={rawItems}
            catalog={rawCatalog}
            onAdd={handleAddClick}
            onEdit={(itemId) => handleEditClick(itemId)}
            onDelete={(itemId) => handleDeleteClick(itemId)}
            loading={loading}
            t={t}
          />
        ) : ['orders', 'payments'].includes(activeSection) ? (
          <AdminOrderPaymentView
            theme={dashboardTheme}
            section={activeSection}
            items={rawItems.length > 0 ? rawItems : (fetchedData[activeSection] || [])}
            loading={loading}
            t={t}
            onUpdateItem={(updatedItem) => {
              setRawItems((prev) => prev.map((it) => (it._id === updatedItem._id ? { ...it, ...updatedItem } : it)));
              setFetchedData((prev) => ({
                ...prev,
                [activeSection]: (prev[activeSection] || []).map((it) => (it._id === updatedItem._id ? { ...it, ...updatedItem } : it))
              }));
              setReloadTrigger((prev) => prev + 1);
            }}
            onRefresh={() => setReloadTrigger((prev) => prev + 1)}
          />
        ) : ['sellers', 'buyers'].includes(activeSection) ? (
          <AdminUserManagement
            type={activeSection}
            items={rawItems.length > 0 ? rawItems : (fetchedData[activeSection] || [])}
            loading={loading}
            onDeleteUser={(userId) => handleDeleteClick(userId)}
            onUpdateUser={(updatedUser) => {
              setRawItems((prev) => prev.map((u) => ((u._id || u[0]) === updatedUser._id ? updatedUser : u)));
              setReloadTrigger((prev) => prev + 1);
            }}
            t={t}
          />
        ) : (
          <section className="content-card">
            <div className="content-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div>
                  <h2>{sectionWithAddedItems.title}</h2>
                  <p>{sectionWithAddedItems.subtitle}</p>
                </div>
              </div>
              {activeSection !== 'buyers' && activeSection !== 'sellers' && activeSection !== 'products' && (
                <button type="button" className="primary-btn" onClick={handleAddClick}>{sectionWithAddedItems.action}</button>
              )}
            </div>

            {showAddForm && activeSection === 'products' ? (
              <div className="admin-product-form-shell">
                <h3 className="admin-product-form-title">
                  {isEditing ? (t('editProduct') || 'Edit Product') : (t('addNewProduct') || 'Add New Product')}
                </h3>
                {addFormError && <div className="profile-error">{addFormError}</div>}
                <form className="profile-edit-form admin-product-form" onSubmit={(event) => { event.preventDefault(); handleAddSubmit(); }}>
                  <div className="profile-form-group">
                    <label htmlFor="product-title">{t('Title *') || 'Title *'}</label>
                    <input id="product-title" type="text" value={addFormData.title || ''} onChange={(e) => setAddFormData({ ...addFormData, title: e.target.value })} placeholder="e.g. Elegant Gold Necklace" />
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-subtitle">{t('Subtitle') || 'Subtitle'}</label>
                    <input id="product-subtitle" type="text" value={addFormData.subtitle || ''} onChange={(e) => setAddFormData({ ...addFormData, subtitle: e.target.value })} placeholder="e.g. Handmade bridal piece" />
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-description">{t('Description') || 'Description'}</label>
                    <textarea id="product-description" rows="4" value={addFormData.description || ''} onChange={(e) => setAddFormData({ ...addFormData, description: e.target.value })} placeholder="Product details, materials, finish, and care instructions" />
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-condition">{t('Condition *') || 'Condition *'}</label>
                    <select id="product-condition" value={addFormData.condition || 'Good'} onChange={(e) => setAddFormData({ ...addFormData, condition: e.target.value })}>
                      {PRODUCT_CONDITIONS.map((condition) => <option key={condition} value={condition}>{t(condition) || condition}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-price">{t('Price (৳) *') || 'Price (৳) *'}</label>
                    <input id="product-price" type="number" min="0" step="0.01" value={addFormData.price || ''} onChange={(e) => setAddFormData({ ...addFormData, price: e.target.value })} />
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-status">{t('Status *') || 'Status *'}</label>
                    <select id="product-status" value={String(addFormData.status ?? 1)} onChange={(e) => setAddFormData({ ...addFormData, status: Number(e.target.value) })}>
                      {PRODUCT_STATUS_OPTIONS.map((status) => <option key={status.value} value={status.value}>{t(status.label) || status.label}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-brand">{t('Brand *') || 'Brand *'}</label>
                    <select id="product-brand" value={addFormData.brand_id || ''} onChange={(e) => updateProductHierarchy({ brand_id: e.target.value })}>
                      <option value="">{t('selectBrand') || 'Select brand'}</option>
                      {(rawCatalog.brand || []).map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-type">{t('Type *') || 'Type *'}</label>
                    <select id="product-type" disabled={!productHierarchy.brandId} value={addFormData.type_id || ''} onChange={(e) => updateProductHierarchy({ type_id: e.target.value })}>
                      <option value="">{productHierarchy.brandId ? (t('selectType') || 'Select type') : (t('selectBrandFirst') || 'Select a brand first')}</option>
                      {productHierarchy.types.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-categories">{t('Categories') || 'Categories'}</label>
                    <select id="product-categories" multiple disabled={!productHierarchy.typeId} value={addFormData.category_ids || []} onChange={(e) => updateProductHierarchy({ category_ids: getSelectedValues(e) })}>
                      {productHierarchy.categories.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-subcategories">{t('Subcategories') || 'Subcategories'}</label>
                    <select id="product-subcategories" multiple disabled={productHierarchy.categoryIds.length === 0} value={addFormData.subcategory_ids || []} onChange={(e) => updateProductHierarchy({ subcategory_ids: getSelectedValues(e) })}>
                      {productHierarchy.subcategories.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-variants">{t('Variants') || 'Variants'}</label>
                    <select id="product-variants" multiple disabled={!productHierarchy.typeId} value={addFormData.variant_ids || []} onChange={(e) => updateProductHierarchy({ variant_ids: getSelectedValues(e) })}>
                      {productHierarchy.variants.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-variant-options">{t('Variant Options') || 'Variant Options'}</label>
                    <select id="product-variant-options" multiple disabled={productHierarchy.variantIds.length === 0} value={addFormData.variant_option_ids || []} onChange={(e) => updateProductHierarchy({ variant_option_ids: getSelectedValues(e) })}>
                      {productHierarchy.variantOptions.map((item) => <option key={item._id} value={item._id}>{item.title}</option>)}
                    </select>
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-discount-type">{t('Discount type') || 'Discount type'}</label>
                    <select id="product-discount-type" value={addFormData.discount_type || ''} onChange={(e) => setAddFormData({ ...addFormData, discount_type: e.target.value, discount_amount: e.target.value ? addFormData.discount_amount : '' })}>
                      <option value="">{t('noDiscount') || 'No discount'}</option>
                      <option value="percentage">{t('Percentage') || 'Percentage'}</option>
                      <option value="fixed">{t('Fixed amount') || 'Fixed amount'}</option>
                    </select>
                  </div>
                  <div className="profile-form-group">
                    <label htmlFor="product-discount-amount">{t('Discount amount') || 'Discount amount'}</label>
                    <input id="product-discount-amount" type="number" min="0" step="0.01" disabled={!addFormData.discount_type} value={addFormData.discount_amount || ''} onChange={(e) => setAddFormData({ ...addFormData, discount_amount: e.target.value })} />
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-cover">{t('Cover image') || 'Cover image'} {addFormData._id ? '(replace or leave blank to keep current)' : ''}</label>
                    {addFormData._id && addFormData.existingCoverImage ? (
                      <div className="admin-cover-preview">
                        <img src={getAssetUrl(addFormData.existingCoverImage)} alt="Current cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                        <div>
                          <strong>{addFormData.existingCoverImage.split('/').pop()}</strong>
                          <small>Current cover image</small>
                        </div>
                        <button type="button" className="admin-inline-btn" onClick={() => setAddFormData({ ...addFormData, removeCoverImage: !addFormData.removeCoverImage })}>
                          {addFormData.removeCoverImage ? (t('keepCover') || 'Keep cover') : (t('removeCover') || 'Remove cover')}
                        </button>
                      </div>
                    ) : null}
                    <input id="product-cover" type="file" accept="image/*" onChange={(e) => setAddFormData({ ...addFormData, coverImageFile: e.target.files?.[0] || null, removeCoverImage: false })} />
                  </div>
                  <div className="profile-form-group profile-form-group--wide">
                    <label htmlFor="product-more-images">{t('More images (up to 10)') || 'More images (up to 10)'}</label>
                    <input id="product-more-images" type="file" accept="image/*" multiple onChange={(e) => setAddFormData({ ...addFormData, moreImagesFiles: Array.from(e.target.files || []).slice(0, 10) })} />
                  </div>
                  {addFormData._id && addFormData.existingMoreImages?.length ? (
                    <div className="profile-form-group profile-form-group--wide">
                      <label>Retained additional images</label>
                      <div className="admin-image-list">
                        {addFormData.existingMoreImages.map((image) => (
                          <button
                            key={image}
                            type="button"
                            className="admin-image-chip"
                            onClick={() => setAddFormData({ ...addFormData, existingMoreImages: addFormData.existingMoreImages.filter((item) => item !== image) })}
                          >
                            {image.split('/').pop()} ×
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="profile-form-buttons">
                    <button type="button" className="profile-save-btn" onClick={handleAddSubmit}>{isEditing ? (t('saveChanges') || 'Save Changes') : (t('addProduct') || 'Add Product')}</button>
                    <button type="button" className="profile-cancel-btn" onClick={handleCancelAdd}>{t('cancel') || 'Cancel'}</button>
                  </div>
                </form>
              </div>
            ) : showAddForm && activeSection !== 'buyers' ? (
              <div style={{ padding: '20px' }}>
                <h3 style={{ margin: '0 0 20px 0', color: '#d4af37', fontSize: '18px', fontWeight: '600' }}>
                  {isEditing ? `Edit ${t(activeSection) || activeSection}` : `Add New ${t(activeSection) || activeSection}`}
                </h3>
                {addFormError && <div className="profile-error">{addFormError}</div>}
                <form className="profile-edit-form">
                  {getSectionFields().map((field) => (
                    <div key={field.key} className="profile-form-group">
                      <label htmlFor={`add-${field.key}`}>{t(field.label) || field.label}</label>
                      {field.type === 'select' ? (
                        <select
                          id={`add-${field.key}`}
                          value={addFormData[field.key] || ''}
                          onChange={(e) => setAddFormData({ ...addFormData, [field.key]: e.target.value })}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '6px',
                            border: '1px solid #404050',
                            background: '#16192b',
                            color: '#d4af37',
                            fontWeight: '600',
                            cursor: 'pointer',
                            fontSize: '14px',
                            width: '100%',
                          }}
                        >
                          <option value="">{t('selectOption') || 'Select option'}</option>
                          {field.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={`add-${field.key}`}
                          type="text"
                          value={addFormData[field.key] || ''}
                          onChange={(e) => setAddFormData({ ...addFormData, [field.key]: e.target.value })}
                          placeholder={field.placeholder}
                        />
                      )}
                    </div>
                  ))}
                  {/* Status dropdown for add form */}
                  <div className="profile-form-group">
                    <label htmlFor="add-Status">{t('Status') || 'Status'}</label>
                    <select
                      id="add-Status"
                      value={addFormData.Status || 'Active'}
                      onChange={(e) => setAddFormData({ ...addFormData, Status: e.target.value })}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid #404050',
                        background: '#16192b',
                        color: '#d4af37',
                        fontWeight: '600',
                        cursor: 'pointer',
                        fontSize: '14px',
                        width: '100%',
                      }}
                    >
                      <option value="Active">{t('Active') || 'Active'}</option>
                      <option value="Inactive">{t('Inactive') || 'Inactive'}</option>
                    </select>
                  </div>
                  <div className="profile-form-buttons">
                    <button
                      type="button"
                      className="profile-save-btn"
                      onClick={handleAddSubmit}
                    >
                      {isEditing ? (t('saveChanges') || 'Save Changes') : `Add ${t(activeSection) || activeSection}`}
                    </button>
                    <button
                      type="button"
                      className="profile-cancel-btn"
                      onClick={handleCancelAdd}
                    >
                      {t('cancel') || 'Cancel'}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="table-wrap">
                <div className="table-header-bar">
                  {sectionWithAddedItems.tableTitle && (
                    <h3 className="table-title" style={{ color: '#d4af37', fontSize: '16px', fontWeight: '600' }}>
                      {sectionWithAddedItems.tableTitle}
                    </h3>
                  )}
                  {['brand', 'type', 'category', 'subcategory', 'variant', 'variant_option', 'products', 'sellers', 'buyers', 'orders', 'payments'].includes(activeSection) && (
                    <div className="management-search-wrap">
                      <label className="overview-search management-search">
                        <span aria-hidden="true">⌕</span>
                        <input
                          type="search"
                          placeholder={
                            activeSection === 'orders'
                              ? (t('searchOrdersPlaceholder') || 'Search by Order ID, Invoice #, Buyer Name, or Email...')
                              : activeSection === 'payments'
                                ? (t('searchPaymentsPlaceholder') || 'Search by Payment ID, Payment #, Invoice #, or Buyer Name...')
                                : `${t('search') || 'Search'} ${t(sectionPluralLabels[activeSection]) || sectionPluralLabels[activeSection] || activeSection}...`
                          }
                          aria-label={`Search ${t(sectionPluralLabels[activeSection]) || sectionPluralLabels[activeSection] || activeSection}`}
                          value={managementSearchQuery}
                          onChange={(event) => setManagementSearchQuery(event.target.value)}
                        />
                        {managementSearchQuery && (
                          <button
                            type="button"
                            className="overview-search-clear"
                            onClick={() => setManagementSearchQuery('')}
                            aria-label="Clear search"
                          >
                            ×
                          </button>
                        )}
                      </label>
                    </div>
                  )}
                </div>
                {loading ? (
                  <p className="table-state" role="status">{t('loadingData') || 'Loading...'} {t(sectionPluralLabels[activeSection]) || sectionPluralLabels[activeSection] || activeSection}...</p>
                ) : sectionError ? (
                  <div className="table-state" role="alert">
                    <p>{t(sectionError) || sectionError}</p>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => setReloadTrigger((value) => value + 1)}
                    >
                      {t('retry') || 'Retry'}
                    </button>
                  </div>
                ) : sectionWithAddedItems.rows.length === 0 ? (
                  <p className="table-state">
                    {t(catalogEmptyMessages[activeSection]) || catalogEmptyMessages[activeSection] || `No registered ${t(sectionPluralLabels[activeSection]) || sectionPluralLabels[activeSection] || activeSection} found.`}
                  </p>
                ) : filteredManagementRows.length === 0 ? (
                  <p className="table-state">
                    {t('noMatchingFound') || 'No matching'} {t(sectionPluralLabels[activeSection]) || sectionPluralLabels[activeSection] || activeSection} {t('foundFor') || 'found for'} &ldquo;{managementSearchQuery.trim()}&rdquo;.
                  </p>
                ) : <table className="erd-table">
                  <thead>
                    <tr>
                      {sectionWithAddedItems.columns.map((col) => (
                        <th key={col}>{t(col) || col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredManagementRows.map((row, rowIdx) => {
                      const itemId = row[0];
                      const hasActions = ['brand', 'type', 'category', 'subcategory', 'variant', 'products', 'buyers'].includes(activeSection);
                      return (
                        <tr key={row.join('-')}>
                          {row.map((cell, cellIdx) => {
                            const displayCell = cell && typeof cell === 'object'
                              ? cell.title || cell.name || cell._id || JSON.stringify(cell)
                              : cell;
                            const isLastColumn = cellIdx === row.length - 1;
                            const isStatusColumn = isLastColumn && ['Active', 'Inactive', 'Verified', 'Pending', 'Sold', 'Email confirmed', 'Email unconfirmed', 'Paid', 'Unpaid', 'Delivered', 'Processing', 'Shipped', 'Cancelled'].includes(displayCell);
                            const rowKey = `${activeSection}-${rowIdx}`;
                            const currentStatus = rowStatusChanges[rowKey] !== undefined ? rowStatusChanges[rowKey] : displayCell;

                            if (isStatusColumn) {
                              const isPositiveStatus = displayCell === 'Active' || displayCell === 'Verified' || displayCell === 'Email confirmed' || displayCell === 'Paid' || displayCell === 'Delivered' || displayCell === '1' || displayCell === 1;
                              return (
                                <td key={`${rowIdx}-${cellIdx}`}>
                                  <span style={{
                                    display: 'inline-block',
                                    padding: '4px 10px',
                                    borderRadius: '12px',
                                    fontSize: '12px',
                                    fontWeight: '600',
                                    background: isPositiveStatus ? 'rgba(100, 200, 150, 0.12)' : 'rgba(255, 184, 77, 0.12)',
                                    color: isPositiveStatus ? '#64c896' : '#ffb84d',
                                    border: `1px solid ${isPositiveStatus ? 'rgba(100, 200, 150, 0.25)' : 'rgba(255, 184, 77, 0.3)'}`
                                  }}>
                                    {t(displayCell) || displayCell}
                                  </span>
                                </td>
                              );
                            }

                            return <td key={`${rowIdx}-${cellIdx}`}>{t(String(displayCell)) || String(displayCell)}</td>;
                          })}
                          {hasActions && (
                            <td key={`${rowIdx}-actions`}>
                              <div className="admin-row-actions">
                                {activeSection !== 'buyers' && (
                                  <button
                                    type="button"
                                    className="admin-row-action admin-row-action--edit"
                                    onClick={() => handleEditClick(itemId)}
                                    disabled={deletingItemId === itemId}
                                  >
                                    {t('Edit') || 'Edit'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="admin-row-action admin-row-action--delete"
                                  onClick={() => handleDeleteClick(itemId)}
                                  disabled={deletingItemId === itemId}
                                >
                                  {deletingItemId === itemId ? (t('Deleting...') || 'Deleting...') : (t('Delete') || 'Delete')}
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>}
              </div>
            )}
          </section>
        )}
        {showConfirmModal && (
          <div
            className="confirm-modal-backdrop"
            role="presentation"
            onClick={() => setShowConfirmModal(false)}
          >
            <div
              className="confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <h2 id="confirm-modal-title">{t(confirmModalData.title) || confirmModalData.title}</h2>
              <p>{t(confirmModalData.message) || confirmModalData.message}</p>
              <div className="confirm-modal-actions">
                <button
                  type="button"
                  className="confirm-cancel-btn"
                  onClick={() => setShowConfirmModal(false)}
                >
                  {t('Cancel') || 'Cancel'}
                </button>
                <button
                  type="button"
                  className="confirm-delete-btn"
                  onClick={confirmModalData.onConfirm}
                >
                  {t('Delete') || 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function PanelHeading({ title, action, onAction }) {
  const { t } = useLocalization();
  return (
    <div className="overview-panel-head">
      <h2>{t(title) || title}</h2>
      {action ? (
        <button type="button" onClick={onAction}>{t(action) || action} ›</button>
      ) : title.includes('Overview') ? (
        <span>{t('This Month') || 'This Month'}⌄</span>
      ) : null}
    </div>
  );
}

function StatusPill({ status }) {
  const { t } = useLocalization();
  return <span className={`order-status ${String(status).toLowerCase()}`}>{t(status) || status}</span>;
}

function ProductList({ products, loading = false, error = '' }) {
  const displayProducts = products || [
    { _id: 'top-1', title: 'Elegant Gold Necklace', seller: 'GoldCraft', price: '৳2,450', meta: '320 Sold' },
    { _id: 'top-2', title: 'Diamond Stud Earrings', seller: 'Diamond House', price: '৳1,800', meta: '280 Sold' },
    { _id: 'top-3', title: 'Silver Charm Bracelet', seller: 'Silver Shine', price: '৳1,250', meta: '230 Sold' },
    { _id: 'top-4', title: 'Pearl Drop Earrings', seller: 'Pearl Palace', price: '৳1,450', meta: '210 Sold' },
  ];

  if (loading) return <p className="overview-empty-state">Loading products...</p>;
  if (error) return <p className="overview-empty-state overview-empty-state--error">{error}</p>;
  if (displayProducts.length === 0) return <p className="overview-empty-state">No products have been added yet.</p>;

  return (
    <div className="product-list">
      {displayProducts.map((product, index) => (
        <div className="product-row" key={product._id || product.title}>
          {product.cover_image ? (
            <img className="product-thumb product-thumb--image" src={getAssetUrl(product.cover_image)} alt="" />
          ) : (
            <span className={`product-thumb thumb-${index}`} aria-hidden="true">{['◇', '✦', '◉', '♢'][index % 4]}</span>
          )}
          <p>
            <strong>{product.title || 'Untitled product'}</strong>
            <small>By {product.user_id?.name || product.seller || 'Unknown seller'}</small>
          </p>
          <div className="product-row-summary">
            <b>{typeof product.price === 'string' ? product.price : formatProductPrice(product.price)}</b>
            <small>{product.meta || (Number(product.status) === 1 ? 'Active' : Number(product.status) === 2 ? 'Pending' : Number(product.status) === 3 ? 'Sold' : 'Inactive')}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

function LogoIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 30,10 30,22 16,30 2,22 2,10" fill="url(#dgrad)" />
      <defs>
        <linearGradient id="dgrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#b88743" />
          <stop offset="100%" stopColor="#2a211d" />
        </linearGradient>
      </defs>
      <polygon points="16,8 24,13 24,21 16,26 8,21 8,13" fill="rgba(255,255,255,0.25)" />
    </svg>
  );
}

function DashboardIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>;
}
function BrandIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l3.5 6.5L22 10l-5 4.9L18 22l-6-3.2L6 22l1-7.1L2 10l6.5-1.5L12 2z" /></svg>; }
function TypeIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h10M4 18h13" /></svg>; }
function CategoryIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>; }
function SubcategoryIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H3z" /><path d="M3 10h18v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>; }
function VariantIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>; }
function VariantOptionIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 7h-9" /><path d="M14 17H5" /><circle cx="17" cy="17" r="3" /><circle cx="7" cy="7" r="3" /></svg>; }
function InventoryIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7h18M5 7v14h14V7M8 7V5a4 4 0 0 1 8 0v2" /></svg>; }
function ShieldIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z" /></svg>; }
function BagIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 7V6a6 6 0 0 1 12 0v1M4 7h16l-1.5 14h-13z" /></svg>; }
function SellerIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>; }
function BuyerIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>; }
function ChartIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19V5m0 14h16" /><path d="M8 15v-4m4 4V8m4 7V10" /></svg>; }
function ProfileIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>; }
function SettingsIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>; }
function LogoutIcon() { return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>; }
function NotificationIcon() { return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>; }
function MoonIcon() { return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" /></svg>; }
function SunIcon() { return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41" /></svg>; }
function GemIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3h12l4 6-10 12L2 9z" /></svg>; }

function ViewIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>;
}

function CheckIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12" /></svg>;
}

function ShieldCheckIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z" /><polyline points="16 12 12 16 9 13" /></svg>;
}

function TrustIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>;
}

function AnalyticsView({ adminStats, onRefresh }) {
  const { t } = useLocalization();
  const revenue = adminStats.revenueStats || {};
  const userOv = adminStats.userOverview || {};
  const statusBreakdown = adminStats.orderStatusBreakdown || [];
  const topSellers = adminStats.topSellers || [];
  const recentOrders = adminStats.recentOrders || [];
  const recentCommissionOrders = adminStats.recentCommissionOrders || [];
  const [detailView, setDetailView] = useState(null);
  const [detailOrders, setDetailOrders] = useState([]);
  const [detailSellerOrders, setDetailSellerOrders] = useState([]);
  const [detailUsers, setDetailUsers] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailSearchQuery, setDetailSearchQuery] = useState('');
  const [detailError, setDetailError] = useState('');

  const openDetailView = (type, payload = {}) => {
    setDetailView({ type, ...payload });
    setDetailSearchQuery('');
  };

  const filterData = (data) => {
    if (!detailSearchQuery) return data;
    const q = detailSearchQuery.toLowerCase();
    return data.filter((item) => {
      const searchString = `${item.invoice_no || ''} ${item.paymentNo || ''} ${item._id || item.id || ''} ${item.buyerName || item.user_id?.name || item.name || ''} ${item.sellerName || item.seller?.name || ''} ${item.status || ''} ${item.email || ''} ${item.sellerEmail || ''} ${item.productTitle || ''}`.toLowerCase();
      return searchString.includes(q);
    });
  };

  const filterByDateRange = (orders, period) => {
    const start = Date.parse(period?.startAt || '');
    const end = Date.parse(period?.endAt || '');
    if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
    return orders.filter((order) => {
      const createdAt = Date.parse(order.createdAt || order.created_at || '');
      return Number.isFinite(createdAt) && createdAt >= start && createdAt < end;
    });
  };

  useEffect(() => {
    if (!detailView) return undefined;

    let isCurrent = true;
    const loadDetailData = async () => {
      setDetailLoading(true);
      setDetailError('');
      try {
        const token = localStorage.getItem('resellia_token');
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        let orders = [];
        let sellerOrders = [];
        let users = [];

        if (['orders', 'sales', 'commission', 'status', 'seller', 'salesTrend', 'revenueProgression', 'commissionOrder'].includes(detailView.type)) {
          const response = await request('/api/admin/analytics/orders', { headers });
          const payload = await response.json();
          if (!response.ok || !payload.success) throw new Error(payload.message || 'Could not load analytics order details.');
          orders = payload.data || [];
          sellerOrders = payload.sellerOrders || [];
        }

        if (detailView.type === 'users') {
          const response = await request('/api/auth/users', { headers });
          const payload = await response.json();
          if (!response.ok || !payload.success) throw new Error(payload.message || 'Could not load user details.');
          users = payload.data || [];
        }

        if (isCurrent) {
          setDetailOrders(orders);
          setDetailSellerOrders(sellerOrders);
          setDetailUsers(users);
        }
      } catch (error) {
        console.error('Error loading analytics detail:', error);
        if (isCurrent) {
          setDetailOrders([]);
          setDetailSellerOrders([]);
          setDetailUsers([]);
          setDetailError(error.message || 'Could not load analytics details.');
        }
      } finally {
        if (isCurrent) {
          setDetailLoading(false);
        }
      }
    };

    loadDetailData();
    return () => {
      isCurrent = false;
    };
  }, [detailView, adminStats]);

  const detailTitleMap = {
    commission: t('Platform 10% Commission Details') || 'Platform 10% Commission Details',
    sales: t('Total Gross Sales (GMV) Details') || 'Total Gross Sales (GMV) Details',
    orders: t('Orders & AOV Details') || 'Orders & AOV Details',
    users: t('Marketplace User Breakdown') || 'Marketplace User Breakdown',
    salesTrend: t('Weekly Sales & Commission Detail') || 'Weekly Sales & Commission Detail',
    revenueProgression: t('Monthly Revenue Progression Detail') || 'Monthly Revenue Progression Detail',
    status: t('Order Status Details') || 'Order Status Details',
    seller: t('Seller Performance Detail') || 'Seller Performance Detail',
    commissionOrder: t('Commission Order Details') || 'Commission Order Details',
    topSellersList: t('Top Performing Sellers') || 'Top Performing Sellers',
    recentCommissionOrders: t('Recent 10% Commission Orders') || 'Recent 10% Commission Orders',
  };

  const renderedDetailContent = () => {
    if (!detailView) return null;

    if (detailView.type === 'commission') {
      const items = filterData(detailOrders.filter((order) => order.financiallyEligible)).slice(0, 12);
      return (
        <div className="analytics-detail-content">
          <div className="analytics-detail-kpis">
            <div><span>{t('Total Commission') || 'Total Commission'}</span><strong>৳{Number(revenue.totalCommission || 0).toLocaleString()}</strong></div>
            <div><span>{t('This Month') || 'This Month'}</span><strong>৳{Number(revenue.thisMonthCommission || 0).toLocaleString()}</strong></div>
            <div><span>{t('Today') || 'Today'}</span><strong>৳{Number(revenue.todaysCommission || 0).toLocaleString()}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Reference') || 'Reference'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('10% Commission') || '10% Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {items.length > 0 ? items.map((item, index) => (
                <tr key={item.id || item.paymentNo || item.invoice_no || index}>
                  <td>{item.paymentNo || item.invoice_no || item.id}</td>
                  <td>{item.buyerName || item.name || 'Customer'}</td>
                  <td>৳{Number(item.grossAmount || item.amount || 0).toLocaleString()}</td>
                  <td style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>৳{Number(item.commissionAmount || 0).toLocaleString()}</td>
                  <td><StatusPill status={item.status || 'Paid'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No commission transactions available') || 'No commission transactions available'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'sales') {
      const rows = filterData(detailOrders.filter((order) => order.financiallyEligible));
      return (
        <div className="analytics-detail-content">
          <div className="analytics-detail-kpis">
            <div><span>{t('Gross Sales') || 'Gross Sales'}</span><strong>৳{Number(revenue.totalGrossSales || 0).toLocaleString()}</strong></div>
            <div><span>{t('Monthly') || 'Monthly'}</span><strong>৳{Number(revenue.thisMonthGrossSales || 0).toLocaleString()}</strong></div>
            <div><span>{t('Today') || 'Today'}</span><strong>৳{Number(revenue.todaysGrossSales || 0).toLocaleString()}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Invoice') || 'Invoice'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Seller') || 'Seller'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {rows.length > 0 ? rows.slice(0, 10).map((order) => (
                <tr key={order._id || order.id}>
                  <td>{order.invoice_no || order.id}</td>
                  <td>{order.buyerName || order.user_id?.name || 'Customer'}</td>
                  <td>{order.sellerName || 'Seller'}</td>
                  <td>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</td>
                  <td><StatusPill status={order.status || 'Pending'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No sales records available') || 'No sales records available'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'orders') {
      const rows = filterData(detailOrders);
      const aov = Number(revenue.averageOrderValue || 0);
      return (
        <div className="analytics-detail-content">
          <div className="analytics-detail-kpis">
            <div><span>{t('Order Count') || 'Order Count'}</span><strong>{revenue.totalOrdersCount ?? rows.length}</strong></div>
            <div><span>{t('Average Order Value') || 'Average Order Value'}</span><strong>৳{aov.toLocaleString()}</strong></div>
            <div><span>{t('Pending') || 'Pending'}</span><strong>{(rows.filter((item) => String(item.status || '').toLowerCase() === 'pending').length) || 0}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Invoice') || 'Invoice'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('Commission') || 'Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {rows.length > 0 ? rows.slice(0, 12).map((order) => (
                <tr key={order._id || order.id}>
                  <td>{order.invoice_no || order.id}</td>
                  <td>{order.buyerName || order.user_id?.name || 'Customer'}</td>
                  <td>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</td>
                  <td>৳{Number(order.commissionAmount || 0).toLocaleString()}</td>
                  <td><StatusPill status={order.status || 'Pending'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No order data available') || 'No order data available'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'users') {
      const filteredDetailUsers = filterData(detailUsers);
      const buyers = filteredDetailUsers.filter((user) => {
        const role = String(user.role_id?.prefix || user.role || '').toLowerCase();
        const roles = Array.isArray(user.roles) ? user.roles.map((value) => String(value).toLowerCase()) : [];
        return role !== 'admin' && !roles.includes('admin');
      });
      const sellers = filteredDetailUsers.filter((user) => String(user.role_id?.prefix || user.role || '').toLowerCase() === 'seller' || (Array.isArray(user.roles) && user.roles.includes('seller')));
      return (
        <div className="analytics-detail-content">
          <div className="analytics-detail-kpis">
            <div><span>{t('Total Users') || 'Total Users'}</span><strong>{userOv.total ?? filteredDetailUsers.length}</strong></div>
            <div><span>{t('Buyers') || 'Buyers'}</span><strong>{userOv.buyers ?? buyers.length}</strong></div>
            <div><span>{t('Sellers') || 'Sellers'}</span><strong>{userOv.sellers ?? sellers.length}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Type') || 'Type'}</th><th>{t('Name') || 'Name'}</th><th>{t('Email') || 'Email'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {filteredDetailUsers.length > 0 ? filteredDetailUsers.slice(0, 15).map((user) => {
                const roles = [];
                if (userHasRole(user, 'buyer')) roles.push('Buyer');
                if (userHasRole(user, 'seller')) roles.push('Seller');
                const type = roles.join(' / ') || 'Account';
                const status = user.isBlocked || user.is_blocked || user.accountStatus === 'blocked' || user.status === 'Blocked'
                  ? 'Blocked'
                  : user.status || (user.is_active ? 'Active' : 'Inactive');
                return (
                  <tr key={user._id}>
                    <td>{t(type) || type}</td>
                    <td>{user.name || 'Unknown'}</td>
                    <td>{user.email || 'N/A'}</td>
                    <td><StatusPill status={status} /></td>
                  </tr>
                );
              }) : (
                <tr><td colSpan={4} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No user breakdown data available') || 'No user breakdown data available'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'salesTrend') {
      const dayInfo = detailView.day || {};
      const filtered = filterData(filterByDateRange(
        detailOrders.filter((order) => order.financiallyEligible),
        dayInfo
      ));
      return (
        <div className="analytics-detail-content">
          <div className="line-chart" aria-label="Weekly gross sales and 10% commission details" style={{ marginBottom: '32px', height: '240px', paddingRight: '42px' }}>
            <div className="chart-y-labels">
              {(() => {
                const maxComm = Math.max(100, ...(adminStats.weeklyChartPoints || []).map((p) => p.commission || 0));
                const fmt = (n) => n >= 1000 ? `৳${Math.round(n / 1000)}k` : `৳${Math.round(n)}`;
                return [fmt(maxComm), fmt(maxComm * 0.75), fmt(maxComm * 0.5), fmt(maxComm * 0.25), '৳0'].map((lbl, idx) => (
                  <span key={idx}>{lbl}</span>
                ));
              })()}
            </div>
            <div className="chart-y-labels" style={{ left: 'auto', right: '7px', color: '#8e9aaa' }}>
              {(() => {
                const maxSales = Math.max(100, ...(adminStats.weeklyChartPoints || []).map((p) => p.grossSales || 0));
                const fmt = (n) => n >= 1000 ? `৳${Math.round(n / 1000)}k` : `৳${Math.round(n)}`;
                return [fmt(maxSales), fmt(maxSales * 0.75), fmt(maxSales * 0.5), fmt(maxSales * 0.25), '৳0'].map((lbl, idx) => (
                  <span key={idx}>{lbl}</span>
                ));
              })()}
            </div>
            <div style={{ position: 'absolute', top: '1px', right: '42px', display: 'flex', gap: '10px', fontSize: '9px' }}>
              <span style={{ color: '#8e9aaa' }}>{t('Gross Sales') || 'Gross Sales'}</span>
              <span style={{ color: 'var(--accent-gold)' }}>{t('10% Commission') || '10% Commission'}</span>
            </div>
            <svg viewBox="0 0 520 160" preserveAspectRatio="none" role="img" aria-label="Weekly gross sales and commission chart" style={{ height: '200px' }}>
              <defs>
                <linearGradient id="analyticsSalesFillDetail" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#d8a52d" stopOpacity=".24" />
                  <stop offset="1" stopColor="#d8a52d" stopOpacity="0" />
                </linearGradient>
              </defs>
              {(() => {
                const pts = adminStats.weeklyChartPoints || [];
                if (!pts.length) return null;
                const maxComm = Math.max(1, ...pts.map((p) => p.commission || 0));
                const maxSales = Math.max(1, ...pts.map((p) => p.grossSales || 0));
                const stepX = 520 / Math.max(1, pts.length - 1);
                const coords = pts.map((p, idx) => {
                  const x = Math.round(idx * stepX);
                  const commission = Number(p.commission || 0);
                  const grossSales = Number(p.grossSales || 0);
                  return {
                    x,
                    commissionY: Math.round(140 - (commission / maxComm) * 118),
                    salesY: Math.round(140 - (grossSales / maxSales) * 118),
                  };
                });
                const commissionPoints = coords.map((c) => `${c.x},${c.commissionY}`).join(' ');
                const salesPoints = coords.map((c) => `${c.x},${c.salesY}`).join(' ');
                const pathD = `M0 160 L${coords.map((c) => `${c.x} ${c.commissionY}`).join(' L')} L520 160 Z`;
                return (
                  <>
                    <path className="chart-area" d={pathD} fill="url(#analyticsSalesFillDetail)" />
                    <polyline points={salesPoints} fill="none" stroke="#8e9aaa" strokeWidth="2" />
                    <polyline points={commissionPoints} fill="none" stroke="#d8a52d" strokeWidth="2" />
                  </>
                );
              })()}
            </svg>
            <div className="chart-x-labels">
              {(adminStats.weeklyChartPoints || []).map((p) => (
                <button
                  type="button"
                  key={p.label}
                  className="chart-day-button"
                  style={{
                    backgroundColor: dayInfo.label === p.label ? 'var(--accent-gold)' : undefined,
                    color: dayInfo.label === p.label ? '#fff' : undefined,
                    opacity: 1
                  }}
                  onClick={() => openDetailView('salesTrend', { day: p })}
                >
                  {t(p.label) || p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="analytics-detail-kpis">
            <div><span>{t('Selected Period') || 'Selected Period'}</span><strong>{dayInfo.date || t(dayInfo.label) || dayInfo.label}</strong></div>
            <div><span>{t('Gross Sales') || 'Gross Sales'}</span><strong>৳{Number(dayInfo.grossSales ?? 0).toLocaleString()}</strong></div>
            <div><span>{t('Commission') || 'Commission'}</span><strong>৳{Number(dayInfo.commission ?? 0).toLocaleString()}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Invoice') || 'Invoice'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('Commission') || 'Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {filtered.length > 0 ? filtered.slice(0, 10).map((order) => (
                <tr key={order._id || order.id}>
                  <td>{order.invoice_no || order.id}</td>
                  <td>{order.buyerName || order.user_id?.name || 'Customer'}</td>
                  <td>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</td>
                  <td>৳{Number(order.commissionAmount || 0).toLocaleString()}</td>
                  <td><StatusPill status={order.status || 'Pending'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No sales records found for this day') || 'No sales records found for this day'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'revenueProgression') {
      const weekInfo = detailView.bar || {};
      const weekStart = weekInfo.startAt ? new Date(weekInfo.startAt).toLocaleDateString() : '';
      const periodOrders = filterData(filterByDateRange(
        detailOrders.filter((order) => order.financiallyEligible),
        weekInfo
      ));
      return (
        <div className="analytics-detail-content">
          <div className="bar-chart" aria-label="Monthly revenue chart" style={{ marginBottom: '32px', height: '240px' }}>
            {(adminStats.revenueBars || []).map((bar, index) => (
              <button
                type="button"
                className="bar-column button-bar-column"
                key={index}
                style={{
                  opacity: weekInfo.weekLabel === bar.weekLabel ? 1 : 0.6
                }}
                onClick={() => openDetailView('revenueProgression', { bar })}
              >
                <span
                  style={{ height: `${bar.heightPercentage}%`, backgroundColor: weekInfo.weekLabel === bar.weekLabel ? 'var(--accent-gold)' : undefined }}
                  title={`10% Platform Commission: ৳${Number(bar.commission || 0).toLocaleString()}`}
                />
                <small style={{ color: weekInfo.weekLabel === bar.weekLabel ? '#fff' : undefined }}>{t(bar.weekLabel) || bar.weekLabel}</small>
              </button>
            ))}
          </div>
          <div className="analytics-detail-kpis">
            <div><span>{t('Selected Period') || 'Selected Period'}</span><strong>{t(weekInfo.weekLabel) || weekInfo.weekLabel}{weekStart ? ` (${weekStart})` : ''}</strong></div>
            <div><span>{t('Net Commission') || 'Net Commission'}</span><strong>৳{Number(weekInfo.commission ?? 0).toLocaleString()}</strong></div>
            <div><span>{t('Orders') || 'Orders'}</span><strong>{periodOrders.length}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Invoice') || 'Invoice'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('10% Commission') || '10% Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {periodOrders.length > 0 ? periodOrders.slice(0, 12).map((order) => (
                <tr key={order._id || order.id}>
                  <td>{order.invoice_no || order.id}</td>
                  <td>{order.buyerName || order.user_id?.name || 'Customer'}</td>
                  <td>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</td>
                  <td>৳{Number(order.commissionAmount || 0).toLocaleString()}</td>
                  <td><StatusPill status={order.status || 'Pending'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No week revenue transactions available') || 'No week revenue transactions available'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'status') {
      const statusRows = filterData(detailOrders.filter((order) => String(order.status || '').toLowerCase() === String(detailView.status || '').toLowerCase()));
      return (
        <div className="analytics-detail-content">
          <div className="analytics-progress-list" style={{ marginBottom: '32px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {statusBreakdown.length > 0 ? (
              statusBreakdown.map((item) => (
                <button type="button" className="analytics-progress-item analytics-progress-button" key={item.status} onClick={() => openDetailView('status', { status: item.status })} style={{ opacity: detailView.status === item.status ? 1 : 0.6, background: detailView.status === item.status ? 'var(--surface-color-2)' : 'transparent', padding: '12px', borderRadius: '8px' }}>
                  <div className="progress-item-label">
                    <span>{t(item.status) || item.status}</span>
                    <strong>{item.count} {t('Orders') || 'orders'} ({item.percentage}%)</strong>
                  </div>
                  <div className="progress-bar-track">
                    <div className={`progress-bar-fill ${item.status.toLowerCase()}`} style={{ width: `${Math.max(4, item.percentage)}%` }} />
                  </div>
                </button>
              ))
            ) : (
              <p className="overview-empty-state">{t('noOrdersRecordedYet') || 'No orders recorded yet.'}</p>
            )}
          </div>
          <div className="analytics-detail-kpis">
            <div><span>{t('Status') || 'Status'}</span><strong>{t(detailView.status) || detailView.status}</strong></div>
            <div><span>{t('Matching Orders') || 'Matching Orders'}</span><strong>{statusRows.length}</strong></div>
            <div><span>{t('Total Commission') || 'Total Commission'}</span><strong>৳{statusRows.reduce((sum, order) => sum + Number(order.commissionAmount || 0), 0).toLocaleString()}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Invoice') || 'Invoice'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('Commission') || 'Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {statusRows.length > 0 ? statusRows.map((order) => (
                <tr key={order._id || order.id}>
                  <td>{order.invoice_no || order.id}</td>
                  <td>{order.buyerName || order.user_id?.name || 'Customer'}</td>
                  <td>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</td>
                  <td>৳{Number(order.commissionAmount || 0).toLocaleString()}</td>
                  <td><StatusPill status={order.status || 'Pending'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No orders found for this status') || 'No orders found for this status'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'seller') {
      const sellerName = detailView.seller?.name || detailView.seller;
      const sellerId = detailView.seller?.id;
      const rows = filterData(detailSellerOrders.filter((order) => (
        String(order.status || '').toLowerCase() === 'delivered'
        && (sellerId
          ? String(order.sellerId || '') === String(sellerId)
          : String(order.sellerName || '').toLowerCase() === String(sellerName || '').toLowerCase())
      )));
      return (
        <div className="analytics-detail-content">
          <div className="analytics-detail-kpis">
            <div><span>{t('Seller') || 'Seller'}</span><strong>{sellerName}</strong></div>
            <div><span>{t('Completed Orders') || 'Completed Orders'}</span><strong>{rows.length}</strong></div>
            <div><span>{t('Commission') || 'Commission'}</span><strong>৳{rows.reduce((sum, order) => sum + Number(order.commissionAmount || 0), 0).toLocaleString()}</strong></div>
          </div>
          <table className="overview-table">
            <thead><tr><th>{t('Invoice') || 'Invoice'}</th><th>{t('Buyer') || 'Buyer'}</th><th>{t('Gross Sale') || 'Gross Sale'}</th><th>{t('Commission') || 'Commission'}</th><th>{t('Status') || 'Status'}</th></tr></thead>
            <tbody>
              {rows.length > 0 ? rows.map((order) => (
                <tr key={order._id || order.id}>
                  <td>{order.invoice_no || order.id}</td>
                  <td>{order.buyerName || order.user_id?.name || 'Customer'}</td>
                  <td>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</td>
                  <td>৳{Number(order.commissionAmount || 0).toLocaleString()}</td>
                  <td><StatusPill status={order.status || 'Pending'} /></td>
                </tr>
              )) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '16px' }}>{t('No seller order details available') || 'No seller order details available'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'commissionOrder') {
      const order = detailView.order || {};
      return (
        <div className="analytics-detail-content">
          <div className="analytics-detail-kpis">
            <div><span>{t('Invoice') || 'Invoice'}</span><strong>{order.invoice_no || order.id}</strong></div>
            <div><span>{t('Gross Sale') || 'Gross Sale'}</span><strong>৳{Number(order.grossAmount || order.total || 0).toLocaleString()}</strong></div>
            <div><span>{t('10% Commission') || '10% Commission'}</span><strong>৳{Number(order.commissionAmount || 0).toLocaleString()}</strong></div>
          </div>
          <div className="analytics-detail-grid">
            <div className="analytics-detail-card">
              <h4>{t('Buyer') || 'Buyer'}</h4>
              <p>{order.buyerName || order.user_id?.name || 'Customer'}</p>
            </div>
            <div className="analytics-detail-card">
              <h4>{t('Seller') || 'Seller'}</h4>
              <p>{order.sellerName || 'Seller'}</p>
            </div>
            <div className="analytics-detail-card">
              <h4>{t('Product') || 'Product'}</h4>
              <p>{order.productTitle || 'Product Item'}</p>
            </div>
            <div className="analytics-detail-card">
              <h4>{t('Status') || 'Status'}</h4>
              <p><StatusPill status={order.status || 'Pending'} /></p>
            </div>
          </div>
        </div>
      );
    }

    if (detailView.type === 'topSellersList') {
      const filteredSellers = filterData(topSellers);
      return (
        <div className="analytics-detail-content">
          <table className="overview-table">
            <thead>
              <tr>
                <th>{t('Seller Name') || 'Seller Name'}</th>
                <th>{t('Email') || 'Email'}</th>
                <th>{t('Completed Orders') || 'Completed Orders'}</th>
                <th>{t('Gross Sales') || 'Gross Sales'}</th>
                <th>{t('10% Commission') || '10% Commission'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredSellers.length > 0 ? (
                filteredSellers.map((seller) => (
                  <tr key={seller.id || seller.email || seller.name} onClick={() => openDetailView('seller', { seller })} style={{ cursor: 'pointer' }}>
                    <td><strong>{seller.name}</strong></td>
                    <td>{seller.email}</td>
                    <td>{seller.orderCount || 0}</td>
                    <td>৳{Number(seller.grossSales || 0).toLocaleString()}</td>
                    <td style={{ color: 'var(--accent-gold)', fontWeight: '600' }}>
                      ৳{Number(seller.commissionContributed || 0).toLocaleString()}
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '20px' }}>{t('No seller performance data available yet') || 'No seller performance data available yet'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    if (detailView.type === 'recentCommissionOrders') {
      const filteredOrders = filterData(recentCommissionOrders);
      return (
        <div className="analytics-detail-content">
          <table className="overview-table">
            <thead>
              <tr>
                <th>{t('Invoice #') || 'Invoice #'}</th>
                <th>{t('Buyer') || 'Buyer'}</th>
                <th>{t('Seller') || 'Seller'}</th>
                <th>{t('Gross Sale') || 'Gross Sale'}</th>
                <th>{t('10% Commission') || '10% Commission'}</th>
                <th>{t('Status') || 'Status'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length > 0 ? (
                filteredOrders.map((o) => (
                  <tr key={o.id}>
                    <td><strong>{o.invoice_no}</strong></td>
                    <td>{o.buyerName}</td>
                    <td>{o.sellerName}</td>
                    <td>৳{Number(o.grossAmount || 0).toLocaleString()}</td>
                    <td style={{ color: 'var(--accent-gold)', fontWeight: '600' }}>৳{Number(o.commissionAmount || 0).toLocaleString()}</td>
                    <td><StatusPill status={o.status} /></td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={6} style={{ textAlign: 'center', opacity: 0.6, padding: '20px' }}>{t('No recent orders found') || 'No recent orders found'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="analytics-view">
      <div className="content-head analytics-head">
        <div>
          <h2>{t('Jewelry Marketplace Analytics') || 'Jewelry Marketplace Analytics'}</h2>
          <p>{t('Real-time performance metrics, 10% platform commission earnings, sales volume, and account analytics.') || 'Real-time performance metrics, 10% platform commission earnings, sales volume, and account analytics.'}</p>
        </div>
        <button type="button" className="primary-btn" onClick={onRefresh}>
          ↻ {t('Refresh Analytics') || 'Refresh Analytics'}
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="analytics-kpi-grid">
        <div className="analytics-kpi-card gold">
          <div className="kpi-head">
            <span>{t('Platform 10% Commission') || 'Platform 10% Commission'}</span>
            <small className="kpi-badge">10% Fee</small>
          </div>
          <div className="kpi-main-val">৳{Number(revenue.totalCommission || 0).toLocaleString()}</div>
          <div className="kpi-breakdown">
            <span>{t('Today') || 'Today'}: <b>৳{Number(revenue.todaysCommission || 0).toLocaleString()}</b></span>
            <span>{t('Week') || 'Week'}: <b>৳{Number(revenue.thisWeekCommission || 0).toLocaleString()}</b></span>
            <span>{t('Month') || 'Month'}: <b>৳{Number(revenue.thisMonthCommission || 0).toLocaleString()}</b></span>
          </div>
          <button type="button" className="analytics-detail-link" onClick={() => openDetailView('commission')}>{t('View Details') || 'View Details'}</button>
        </div>

        <div className="analytics-kpi-card rose">
          <div className="kpi-head">
            <span>{t('Total Gross Sales (GMV)') || 'Total Gross Sales (GMV)'}</span>
            <small className="kpi-badge">{t('Gross Volume') || 'Gross Volume'}</small>
          </div>
          <div className="kpi-main-val">৳{Number(revenue.totalGrossSales || 0).toLocaleString()}</div>
          <div className="kpi-breakdown">
            <span>{t('Today') || 'Today'}: <b>৳{Number(revenue.todaysGrossSales || 0).toLocaleString()}</b></span>
            <span>{t('Month') || 'Month'}: <b>৳{Number(revenue.thisMonthGrossSales || 0).toLocaleString()}</b></span>
          </div>
          <button type="button" className="analytics-detail-link" onClick={() => openDetailView('sales')}>{t('View Details') || 'View Details'}</button>
        </div>

        <div className="analytics-kpi-card emerald">
          <div className="kpi-head">
            <span>{t('Orders & Average Order Value') || 'Orders & Average Order Value'}</span>
            <small className="kpi-badge">{t('Fulfillment') || 'Fulfillment'}</small>
          </div>
          <div className="kpi-main-val">{revenue.totalOrdersCount || adminStats.dashboardCounts?.completedOrders || 0} {t('Orders') || 'Orders'}</div>
          <div className="kpi-breakdown">
            <span>{t('Average Order Value (AOV)') || 'Average Order Value (AOV)'}: <b>৳{Number(revenue.averageOrderValue || 0).toLocaleString()}</b></span>
          </div>
          <button type="button" className="analytics-detail-link" onClick={() => openDetailView('orders')}>{t('View Details') || 'View Details'}</button>
        </div>

        <div className="analytics-kpi-card slate">
          <div className="kpi-head">
            <span>{t('Marketplace User Accounts') || 'Marketplace User Accounts'}</span>
            <small className="kpi-badge">{t('Directory') || 'Directory'}</small>
          </div>
          <div className="kpi-main-val">{userOv.total || 0} {t('Users') || 'Users'}</div>
          <div className="kpi-breakdown">
            <span>{t('Buyers') || 'Buyers'}: <b>{userOv.buyers || 0} ({userOv.buyerPercentage || 0}%)</b></span>
            <span>{t('Sellers') || 'Sellers'}: <b>{userOv.sellers || 0} ({userOv.sellerPercentage || 0}%)</b></span>
          </div>
          <button type="button" className="analytics-detail-link" onClick={() => openDetailView('users')}>{t('View Details') || 'View Details'}</button>
        </div>
      </div>

      {/* Charts & Status Visualizations Grid */}
      <div className="analytics-charts-grid">
        <article className="overview-panel sales-panel">
          <div className="overview-panel-head">
            <h2>{t('Weekly Sales & 10% Commission Trend (Mon–Sun)') || 'Weekly Sales & 10% Commission Trend (Mon–Sun)'}</h2>
            <button type="button" className="analytics-panel-link" onClick={() => openDetailView('salesTrend', { day: (adminStats.weeklyChartPoints || []).find((point) => point.isToday) || (adminStats.weeklyChartPoints || [])[0] || {} })}>{t('View Details') || 'View Details'}</button>
          </div>
          <div className="line-chart" aria-label="Weekly gross sales and 10% commission trend" style={{ paddingRight: '42px' }}>
            <div className="chart-y-labels">
              {(() => {
                const maxComm = Math.max(10, ...(adminStats.weeklyChartPoints || []).map((p) => Number(p.commission || 0)));
                const fmt = (n) => n >= 1000 ? `৳${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `৳${Math.round(n)}`;
                return [fmt(maxComm), fmt(maxComm * 0.75), fmt(maxComm * 0.5), fmt(maxComm * 0.25), '৳0'].map((lbl, idx) => (
                  <span key={idx}>{lbl}</span>
                ));
              })()}
            </div>
            <div className="chart-y-labels" style={{ left: 'auto', right: '7px', color: '#8e9aaa' }}>
              {(() => {
                const maxSales = Math.max(10, ...(adminStats.weeklyChartPoints || []).map((p) => Number(p.grossSales || 0)));
                const fmt = (n) => n >= 1000 ? `৳${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `৳${Math.round(n)}`;
                return [fmt(maxSales), fmt(maxSales * 0.75), fmt(maxSales * 0.5), fmt(maxSales * 0.25), '৳0'].map((lbl, idx) => (
                  <span key={idx}>{lbl}</span>
                ));
              })()}
            </div>
            <div style={{ position: 'absolute', top: '1px', right: '42px', display: 'flex', gap: '10px', fontSize: '9px' }}>
              <span style={{ color: '#8e9aaa' }}>{t('Gross Sales') || 'Gross Sales'}</span>
              <span style={{ color: 'var(--accent-gold)' }}>{t('10% Commission') || '10% Commission'}</span>
            </div>
            <svg viewBox="0 0 520 160" preserveAspectRatio="none" role="img" aria-label="Weekly gross sales and commission chart">
              <defs>
                <linearGradient id="analyticsSalesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#d8a52d" stopOpacity=".24" />
                  <stop offset="1" stopColor="#d8a52d" stopOpacity="0" />
                </linearGradient>
              </defs>
              {(() => {
                const pts = adminStats.weeklyChartPoints || [];
                if (!pts.length) return null;
                const maxComm = Math.max(10, ...pts.map((p) => Number(p.commission || 0)));
                const maxSales = Math.max(10, ...pts.map((p) => Number(p.grossSales || 0)));
                const stepX = 520 / Math.max(1, pts.length - 1);
                const coords = pts.map((p, idx) => {
                  const x = Math.round(idx * stepX);
                  const commission = Number(p.commission || 0);
                  const grossSales = Number(p.grossSales || 0);
                  return {
                    x,
                    commissionY: Math.round(140 - (commission / maxComm) * 118),
                    salesY: Math.round(140 - (grossSales / maxSales) * 118),
                    commission,
                    grossSales,
                  };
                });
                const commissionPoints = coords.map((c) => `${c.x},${c.commissionY}`).join(' ');
                const salesPoints = coords.map((c) => `${c.x},${c.salesY}`).join(' ');
                const pathD = `M0 160 L${coords.map((c) => `${c.x} ${c.commissionY}`).join(' L')} L520 160 Z`;
                return (
                  <>
                    <path className="chart-area" d={pathD} fill="url(#analyticsSalesFill)" />
                    <polyline points={salesPoints} fill="none" stroke="#8e9aaa" strokeWidth="2" />
                    <polyline points={commissionPoints} fill="none" stroke="#d8a52d" strokeWidth="2.5" />
                    {coords.map((c, i) => (
                      <g key={i}>
                        <circle cx={c.x} cy={c.salesY} r={c.grossSales > 0 ? '3' : '2'} fill="#8e9aaa" />
                        <circle cx={c.x} cy={c.commissionY} r={c.commission > 0 ? '4' : '2'} fill="#d8a52d" />
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
            <div className="chart-x-labels">
              {(adminStats.weeklyChartPoints || []).map((p) => (
                <button
                  type="button"
                  key={p.label}
                  className="chart-day-button"
                  onClick={() => openDetailView('salesTrend', { day: p })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </article>

        <article className="overview-panel revenue-panel">
          <div className="overview-panel-head">
            <h2>{t('Monthly Platform 10% Revenue Progression') || 'Monthly Platform 10% Revenue Progression'}</h2>
            <button type="button" className="analytics-panel-link" disabled={(adminStats.revenueBars || []).length === 0} onClick={() => openDetailView('revenueProgression', { bar: (adminStats.revenueBars || [])[0] })}>{t('View Details') || 'View Details'}</button>
          </div>
          <div style={{ padding: '4px 12px', fontSize: '12px', color: 'var(--accent-gold)' }}>
            {t('Total Comm:') || 'Total Comm:'} <strong>৳{Number(revenue.totalCommission || 0).toLocaleString()}</strong>
            <span style={{ opacity: 0.7, marginLeft: '8px' }}>({t('This Month:') || 'This Month:'} ৳{Number(revenue.thisMonthCommission || 0).toLocaleString()})</span>
          </div>
          <div className="bar-chart" aria-label="Monthly revenue chart">
            {(adminStats.revenueBars || []).map((bar, index) => {
              const commVal = Number(bar.commission || 0);
              return (
                <button
                  type="button"
                  className="bar-column button-bar-column"
                  key={index}
                  onClick={() => openDetailView('revenueProgression', { bar })}
                >
                  <span
                    style={{
                      height: `${Math.max(commVal > 0 ? 10 : 0, Number(bar.heightPercentage || 0))}%`,
                      backgroundColor: commVal > 0 ? 'var(--accent-gold)' : undefined,
                    }}
                    title={`10% Platform Commission: ৳${commVal.toLocaleString()}`}
                  />
                  <small>{t(bar.weekLabel) || bar.weekLabel}</small>
                </button>
              );
            })}
          </div>
        </article>

        <article className="overview-panel status-breakdown-panel">
          <div className="overview-panel-head">
            <h2>{t('Order Status Distribution') || 'Order Status Distribution'}</h2>
            <button type="button" className="analytics-panel-link" disabled={statusBreakdown.length === 0} onClick={() => openDetailView('status', { status: statusBreakdown[0]?.status })}>{t('View Details') || 'View Details'}</button>
          </div>
          <div className="analytics-progress-list">
            {statusBreakdown.length > 0 ? (
              statusBreakdown.map((item) => (
                <button type="button" className="analytics-progress-item analytics-progress-button" key={item.status} onClick={() => openDetailView('status', { status: item.status })}>
                  <div className="progress-item-label">
                    <span>{t(item.status) || item.status}</span>
                    <strong>{item.count} {t('Orders') || 'orders'} ({item.percentage}%)</strong>
                  </div>
                  <div className="progress-bar-track">
                    <div className={`progress-bar-fill ${item.status.toLowerCase()}`} style={{ width: `${Math.max(4, item.percentage)}%` }} />
                  </div>
                </button>
              ))
            ) : (
              <p className="overview-empty-state">{t('noOrdersRecordedYet') || 'No orders recorded yet.'}</p>
            )}
          </div>
        </article>
      </div>

      {detailView && (
        <div className="analytics-detail-overlay" role="dialog" aria-modal="true">
          <div className="analytics-detail-panel">
            <div className="analytics-detail-header">
              <div>
                <p className="analytics-detail-tag">{t('Analytics Detail') || 'Analytics Detail'}</p>
                <h3>{t(detailTitleMap[detailView.type]) || detailTitleMap[detailView.type] || 'Analytics Detail'}</h3>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    placeholder={t('searchDetailsPlaceholder') || "Search details..."}
                    value={detailSearchQuery}
                    onChange={(e) => setDetailSearchQuery(e.target.value)}
                    className="search-input"
                    style={{ padding: '8px 12px 8px 32px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--surface-color-2)', color: 'var(--text-color)', width: '250px' }}
                  />
                  <svg style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                </div>
                <button type="button" className="analytics-back-btn" onClick={() => setDetailView(null)}>{t('backToAnalytics') || 'Back to Analytics'}</button>
              </div>
            </div>
            {detailLoading ? (
              <p className="overview-empty-state">{t('loadingDetailData') || 'Loading detail data...'}</p>
            ) : detailError ? (
              <p className="overview-empty-state overview-empty-state--error">{detailError}</p>
            ) : (
              renderedDetailContent()
            )}
          </div>
        </div>
      )}

      {/* Analytics Tables Grid */}
      <div className="analytics-tables-grid">
        <article className="overview-panel">
          <div className="overview-panel-head">
            <h2>{t('Top Performing Sellers') || 'Top Performing Sellers'}</h2>
            <button type="button" className="analytics-panel-link" onClick={() => openDetailView('topSellersList')}>{t('View Details') || 'View Details'}</button>
          </div>
          <div className="mini-table-wrap">
            <table className="overview-table">
              <thead>
                <tr>
                  <th>{t('Seller Name') || 'Seller Name'}</th>
                  <th>{t('Email') || 'Email'}</th>
                  <th>{t('Completed Orders') || 'Completed Orders'}</th>
                  <th>{t('Gross Sales') || 'Gross Sales'}</th>
                  <th>{t('10% Commission') || '10% Commission'}</th>
                </tr>
              </thead>
              <tbody>
                {topSellers.length > 0 ? (
                  topSellers.map((seller) => (
                    <tr key={seller.id || seller.email || seller.name} onClick={() => openDetailView('seller', { seller })} style={{ cursor: 'pointer' }}>
                      <td><strong>{seller.name}</strong></td>
                      <td>{seller.email}</td>
                      <td>{seller.orderCount || 0}</td>
                      <td>৳{Number(seller.grossSales || 0).toLocaleString()}</td>
                      <td style={{ color: 'var(--accent-gold)', fontWeight: '600' }}>
                        ৳{Number(seller.commissionContributed || 0).toLocaleString()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={5} style={{ textAlign: 'center', opacity: 0.6, padding: '20px' }}>{t('No seller performance data available yet') || 'No seller performance data available yet'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="overview-panel">
          <div className="overview-panel-head">
            <h2>{t('Recent 10% Commission Orders') || 'Recent 10% Commission Orders'}</h2>
            <button type="button" className="analytics-panel-link" onClick={() => openDetailView('recentCommissionOrders')}>{t('View Details') || 'View Details'}</button>
          </div>
          <div className="mini-table-wrap">
            <table className="overview-table">
              <thead>
                <tr>
                  <th>{t('Invoice #') || 'Invoice #'}</th>
                  <th>{t('Buyer') || 'Buyer'}</th>
                  <th>{t('Seller') || 'Seller'}</th>
                  <th>{t('Gross Sale') || 'Gross Sale'}</th>
                  <th>{t('10% Commission') || '10% Commission'}</th>
                  <th>{t('Status') || 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {recentCommissionOrders.length > 0 ? (
                  recentCommissionOrders.map((o) => (
                    <tr key={o.id} onClick={() => openDetailView('commissionOrder', { order: o })} style={{ cursor: 'pointer' }}>
                      <td><strong>{o.invoice_no}</strong></td>
                      <td>{o.buyerName}</td>
                      <td>{o.sellerName}</td>
                      <td>৳{Number(o.grossAmount || 0).toLocaleString()}</td>
                      <td style={{ color: 'var(--accent-gold)', fontWeight: '600' }}>৳{Number(o.commissionAmount || 0).toLocaleString()}</td>
                      <td><StatusPill status={o.status} /></td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={6} style={{ textAlign: 'center', opacity: 0.6, padding: '20px' }}>{t('No recent orders found') || 'No recent orders found'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </div>
  );
}
