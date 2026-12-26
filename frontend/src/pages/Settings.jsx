import { useState, useEffect } from 'react';
import { request } from '../api/client';
import LanguageCurrencySettings from '../components/LanguageCurrencySettings';
import { GeneralTab, ShippingTab, TaxTab, LocalizationTab, SellerConditionsTab } from '../components/MarketplaceSettingsTabs';
import { useLocalization } from '../context/LocalizationContext';
import './Settings.css';

// Icons
const SettingsIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 12.5C11.3807 12.5 12.5 11.3807 12.5 10C12.5 8.61929 11.3807 7.5 10 7.5C8.61929 7.5 7.5 8.61929 7.5 10C7.5 11.3807 8.61929 12.5 10 12.5Z" fill="currentColor" />
    <path d="M9.5 2H10.5V4H9.5V2ZM9.5 16H10.5V18H9.5V16Z" fill="currentColor" />
    <path d="M2 9.5V10.5H4V9.5H2ZM16 9.5V10.5H18V9.5H16Z" fill="currentColor" />
    <path d="M4.22 4.22L4.93 4.93L6.34 3.52L5.63 2.81L4.22 4.22ZM13.66 13.66L14.37 14.37L15.78 12.96L15.07 12.25L13.66 13.66Z" fill="currentColor" />
    <path d="M15.78 4.22L14.37 2.81L13.66 3.52L15.07 4.93L15.78 4.22ZM6.34 13.66L4.93 15.07L5.63 15.78L7.05 14.37L6.34 13.66Z" fill="currentColor" />
  </svg>
);

const SaveIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M13 4L6 11L3 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const EditIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 14H14M3.5 10.5L11 3L13 5L5.5 12.5H3.5V10.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ChevronRightIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M6 3L11 8L6 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function Settings() {
  const { t } = useLocalization();
  const [notification, setNotification] = useState({ message: '', type: '' });
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('general');
  const [errors, setErrors] = useState({});

  // General Settings
  const [generalSettings, setGeneralSettings] = useState({
    websiteName: 'ReSellia Marketplace',
    websiteEmail: 'support@resellia.com',
    websitePhone: '+880 1700-000000',
    websiteAddress: 'Taltola Sylhet, Bangladesh',
    currency: 'BDT',
    timezone: 'Asia/Dhaka',
  });

  const [editingGeneral, setEditingGeneral] = useState(false);

  // Security Settings
  const [securitySettings, setSecuritySettings] = useState({
    twoFactorEnabled: false,
    sessionTimeout: '30',
    loginNotifications: true,
    suspiciousActivityAlerts: true,
  });

  // Notification Preferences
  const [notificationSettings, setNotificationSettings] = useState({
    emailNotifications: true,
    orderNotifications: true,
    sellerUpdates: true,
    securityAlerts: true,
    weeklyReport: false,
    monthlyReport: true,
  });

  // Payment Settings
  const [paymentSettings, setPaymentSettings] = useState({
    gateway: 'stripe',
    apiKey: '',
    webhookUrl: 'https://resellia.com/webhooks/payment',
    testMode: true,
  });

  const [editingPayment, setEditingPayment] = useState(false);

  // Shipping Settings
  const [shippingSettings, setShippingSettings] = useState({
    defaultCarrier: 'Pathao Courier',
    domesticRate: '15',
    internationalRate: '45.99',
    freeShippingThreshold: '100',
  });

  const [editingShipping, setEditingShipping] = useState(false);

  // Tax Settings
  const [taxSettings, setTaxSettings] = useState({
    taxEnabled: true,
    defaultTaxRate: '8.5',
    taxType: 'sales_tax',
    compoundTax: false,
  });

  const [editingTax, setEditingTax] = useState(false);

  // Language & Currency Settings
  const [localizationSettings, setLocalizationSettings] = useState({
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'bn', 'es', 'fr', 'de'],
    primaryCurrency: 'BDT',
    supportedCurrencies: ['USD', 'BDT', 'EUR', 'GBP', 'CAD'],
    dateFormat: 'MM/DD/YYYY',
  });

  const [editingLocalization, setEditingLocalization] = useState(false);

  // Seller Conditions & Commission Rate Settings
  const [platformCommissionRate, setPlatformCommissionRate] = useState(10);
  const [sellerConditions, setSellerConditions] = useState([
    'Provide valid government-issued identification.',
    'Agree to platform transaction fees (10% commission on each sale).',
    'Upload high-quality, authentic product images matching the items.',
    'Ensure listing descriptions accurately state material, weight, purity, and condition.'
  ]);
  const [editingConditions, setEditingConditions] = useState(false);
  const [newConditionText, setNewConditionText] = useState('');

  const showNotification = (message, type) => {
    setNotification({ message, type });
    setTimeout(() => setNotification({ message: '', type: '' }), 3000);
  };

  // Fetch settings from API on component mount
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const token = localStorage.getItem('resellia_token');
        if (!token) {
          console.log('No token found, using default settings');
          return;
        }

        const response = await request('/api/auth/settings', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
        });

        if (response.ok) {
          const data = await response.json();
          if (data.success && data.data) {
            const settings = data.data;
            // Update all settings with API data
            setGeneralSettings({
              websiteName: settings.websiteName || 'ReSellia Marketplace',
              websiteEmail: settings.websiteEmail || 'support@resellia.com',
              websitePhone: settings.websitePhone || '+880 1700-000000',
              websiteAddress: settings.websiteAddress || 'Taltola Sylhet, Bangladesh',
              currency: settings.currency || 'BDT',
              timezone: settings.timezone || 'Asia/Dhaka',
            });
            setSecuritySettings({
              twoFactorEnabled: settings.twoFactorEnabled || false,
              sessionTimeout: (settings.sessionTimeout || 30).toString(),
              loginNotifications: settings.loginNotifications !== false,
              suspiciousActivityAlerts: settings.suspiciousActivityAlerts !== false,
            });
            setNotificationSettings({
              emailNotifications: settings.emailNotifications !== false,
              orderNotifications: settings.orderNotifications !== false,
              sellerUpdates: settings.sellerUpdates !== false,
              securityAlerts: settings.securityAlerts !== false,
              weeklyReport: settings.weeklyReport || false,
              monthlyReport: settings.monthlyReport !== false,
            });
            setPaymentSettings({
              gateway: settings.paymentGateway || 'stripe',
              apiKey: settings.paymentApiKey || '',
              webhookUrl: settings.webhookUrl || 'https://resellia.com/webhooks/payment',
              testMode: settings.testMode !== false,
            });
            setShippingSettings({
              defaultCarrier: settings.defaultCarrier || 'Pathao Courier',
              domesticRate: (settings.domesticRate || 15).toString(),
              internationalRate: (settings.internationalRate || 45.99).toString(),
              freeShippingThreshold: (settings.freeShippingThreshold || 100).toString(),
            });
            setTaxSettings({
              taxEnabled: settings.taxEnabled !== false,
              defaultTaxRate: (settings.defaultTaxRate || 8.5).toString(),
              taxType: settings.taxType || 'sales_tax',
              compoundTax: settings.compoundTax || false,
            });
            setLocalizationSettings({
              defaultLanguage: settings.defaultLanguage || 'en',
              supportedLanguages: settings.supportedLanguages || ['en', 'bn', 'es', 'fr', 'de'],
              primaryCurrency: settings.primaryCurrency || 'BDT',
              supportedCurrencies: settings.supportedCurrencies || ['USD', 'EUR', 'GBP', 'CAD', 'BDT'],
              dateFormat: settings.dateFormat || 'MM/DD/YYYY',
            });
            if (settings.sellerConditions && settings.sellerConditions.length > 0) {
              setSellerConditions(settings.sellerConditions);
            }
          }
        }
      } catch (err) {
        console.error('Failed to fetch settings:', err);
      }
    };

    fetchSettings();
  }, []);

  const handleSaveConditions = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          sellerConditions,
        }),
      });

      if (!response.ok) {
        showNotification('Failed to save seller conditions', 'error');
        setLoading(false);
        return;
      }

      setEditingConditions(false);
      showNotification('Seller conditions saved successfully!', 'success');
    } catch (err) {
      console.error('Save conditions error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAddCondition = (e) => {
    e.preventDefault();
    if (newConditionText.trim()) {
      setSellerConditions([...sellerConditions, newConditionText.trim()]);
      setNewConditionText('');
    }
  };

  const handleDeleteCondition = (index) => {
    setSellerConditions(sellerConditions.filter((_, i) => i !== index));
  };

  const handleSaveGeneral = async () => {
    setLoading(true);
    try {
      // Validate inputs
      if (!generalSettings.websiteName.trim()) {
        setErrors({ websiteName: 'Website name is required' });
        setLoading(false);
        return;
      }

      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          websiteName: generalSettings.websiteName,
          websiteEmail: generalSettings.websiteEmail,
          websitePhone: generalSettings.websitePhone,
          websiteAddress: generalSettings.websiteAddress,
          currency: generalSettings.currency,
          timezone: generalSettings.timezone,
        }),
      });

      if (!response.ok) {
        showNotification('Failed to save settings', 'error');
        setLoading(false);
        return;
      }

      setEditingGeneral(false);
      showNotification('General settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save settings error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSecurity = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const parsedSessionTimeout = parseInt(securitySettings.sessionTimeout, 10);
      if (!Number.isInteger(parsedSessionTimeout) || parsedSessionTimeout < 5 || parsedSessionTimeout > 120) {
        showNotification('Session timeout must be a whole number between 5 and 120.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          twoFactorEnabled: securitySettings.twoFactorEnabled,
          sessionTimeout: parsedSessionTimeout,
          loginNotifications: securitySettings.loginNotifications,
          suspiciousActivityAlerts: securitySettings.suspiciousActivityAlerts,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        showNotification(data.message || 'Failed to save security settings', 'error');
        setLoading(false);
        return;
      }

      setSecuritySettings((prev) => ({
        ...prev,
        sessionTimeout: String(parsedSessionTimeout),
      }));
      showNotification('Security settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save security settings error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSavePayment = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          paymentGateway: paymentSettings.gateway,
          paymentApiKey: paymentSettings.apiKey,
          testMode: paymentSettings.testMode,
          webhookUrl: paymentSettings.webhookUrl,
        }),
      });

      if (!response.ok) {
        showNotification('Failed to save settings', 'error');
        setLoading(false);
        return;
      }

      setEditingPayment(false);
      showNotification('Payment settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save settings error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveShipping = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          defaultCarrier: shippingSettings.defaultCarrier,
          domesticRate: parseFloat(shippingSettings.domesticRate),
          internationalRate: parseFloat(shippingSettings.internationalRate),
          freeShippingThreshold: parseFloat(shippingSettings.freeShippingThreshold),
        }),
      });

      if (!response.ok) {
        showNotification('Failed to save settings', 'error');
        setLoading(false);
        return;
      }

      setEditingShipping(false);
      showNotification('Shipping settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save settings error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTax = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          taxEnabled: taxSettings.taxEnabled,
          defaultTaxRate: parseFloat(taxSettings.defaultTaxRate),
          taxType: taxSettings.taxType,
          compoundTax: taxSettings.compoundTax,
        }),
      });

      if (!response.ok) {
        showNotification('Failed to save settings', 'error');
        setLoading(false);
        return;
      }

      setEditingTax(false);
      showNotification('Tax settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save settings error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLocalization = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        setLoading(false);
        return;
      }

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          defaultLanguage: localizationSettings.defaultLanguage,
          supportedLanguages: localizationSettings.supportedLanguages,
          primaryCurrency: localizationSettings.primaryCurrency,
          supportedCurrencies: localizationSettings.supportedCurrencies,
          dateFormat: localizationSettings.dateFormat,
        }),
      });

      if (!response.ok) {
        showNotification('Failed to save settings', 'error');
        setLoading(false);
        return;
      }

      setEditingLocalization(false);
      showNotification('Localization settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save settings error:', err);
      showNotification('Network error: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleNotificationToggle = async (key) => {
    const updatedSettings = {
      ...notificationSettings,
      [key]: !notificationSettings[key],
    };
    setNotificationSettings(updatedSettings);

    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        return;
      }

      const apiPayload = {
        emailNotifications: updatedSettings.emailNotifications,
        orderNotifications: updatedSettings.orderNotifications,
        sellerUpdates: updatedSettings.sellerUpdates,
        buyerUpdates: updatedSettings.buyerUpdates,
        securityAlerts: updatedSettings.securityAlerts,
        weeklyReport: updatedSettings.weeklyReport,
        monthlyReport: updatedSettings.monthlyReport,
      };

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(apiPayload),
      });

      if (response.ok) {
        showNotification('Notification preferences updated!', 'success');
      } else {
        showNotification('Failed to update preferences', 'error');
      }
    } catch (err) {
      console.error('Update notification error:', err);
      showNotification('Network error: ' + err.message, 'error');
    }
  };

  const handleSecurityToggle = async (key) => {
    const updatedSettings = {
      ...securitySettings,
      [key]: !securitySettings[key],
    };
    setSecuritySettings(updatedSettings);

    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) {
        showNotification('Session expired. Please login again.', 'error');
        return;
      }

      const apiPayload = {
        twoFactorEnabled: updatedSettings.twoFactorEnabled,
        sessionTimeout: parseInt(updatedSettings.sessionTimeout),
        loginNotifications: updatedSettings.loginNotifications,
        suspiciousActivityAlerts: updatedSettings.suspiciousActivityAlerts,
      };

      const response = await request('/api/auth/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(apiPayload),
      });

      if (response.ok) {
        showNotification('Security settings updated!', 'success');
      } else {
        showNotification('Failed to update settings', 'error');
      }
    } catch (err) {
      console.error('Update security error:', err);
      showNotification('Network error: ' + err.message, 'error');
    }
  };

  return (
    <div className="settings-container">
      {notification.message && (
        <div className={`notification notification-${notification.type}`}>
          {notification.message}
        </div>
      )}

      {/* Settings Header */}
      <div className="settings-header">
        <div>
          <h1>{t('marketplaceSettings') || 'Marketplace Settings'}</h1>
          <p>{t('managePlatformConfig') || 'Manage your platform configuration and preferences'}</p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="settings-tabs">
        <button
          className={`settings-tab ${activeTab === 'general' ? 'active' : ''}`}
          onClick={() => setActiveTab('general')}
        >
          {t('General') || 'General'}
        </button>


        <button
          className={`settings-tab ${activeTab === 'shipping' ? 'active' : ''}`}
          onClick={() => setActiveTab('shipping')}
        >
          {t('Shipping') || 'Shipping'}
        </button>
        <button
          className={`settings-tab ${activeTab === 'tax' ? 'active' : ''}`}
          onClick={() => setActiveTab('tax')}
        >
          {t('Tax') || 'Tax'}
        </button>
        <button
          className={`settings-tab ${activeTab === 'localization' ? 'active' : ''}`}
          onClick={() => setActiveTab('localization')}
        >
          {t('Localization') || 'Localization'}
        </button>
        <button
          className={`settings-tab ${activeTab === 'sellerConditions' ? 'active' : ''}`}
          onClick={() => setActiveTab('sellerConditions')}
        >
          {t('sellerConditions') || 'Seller Conditions'}
        </button>
      </div>

      {/* Tab Content */}
      <div className="settings-content">
        {/* General Settings */}
        {activeTab === 'general' && <GeneralTab />}

        {/* Security Settings */}
        {activeTab === 'security' && (
          <section className="settings-card">
            <div className="settings-card-header">
              <h2>Security Settings</h2>
            </div>

            <div className="security-settings">
              <div className="security-item">
                <div className="security-info">
                  <h3>Two-Factor Authentication</h3>
                  <p>Add an extra layer of security to your account</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="2fa"
                    checked={securitySettings.twoFactorEnabled}
                    onChange={() => handleSecurityToggle('twoFactorEnabled')}
                  />
                  <label htmlFor="2fa"></label>
                </div>
              </div>

              <div className="security-item">
                <div className="security-info">
                  <h3>Login Notifications</h3>
                  <p>Get notified when your account is accessed</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="login-notif"
                    checked={securitySettings.loginNotifications}
                    onChange={() => handleSecurityToggle('loginNotifications')}
                  />
                  <label htmlFor="login-notif"></label>
                </div>
              </div>

              <div className="security-item">
                <div className="security-info">
                  <h3>Suspicious Activity Alerts</h3>
                  <p>Alert me of unusual account activity</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="activity-alerts"
                    checked={securitySettings.suspiciousActivityAlerts}
                    onChange={() => handleSecurityToggle('suspiciousActivityAlerts')}
                  />
                  <label htmlFor="activity-alerts"></label>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="session-timeout">Session Timeout (minutes)</label>
                <input
                  id="session-timeout"
                  type="number"
                  value={securitySettings.sessionTimeout}
                  onChange={(e) => setSecuritySettings({ ...securitySettings, sessionTimeout: e.target.value })}
                  min="5"
                  max="120"
                />
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveSecurity}
                  disabled={loading}
                >
                  {loading ? 'Saving...' : 'Save Security Settings'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Notification Preferences */}
        {activeTab === 'notifications' && (
          <section className="settings-card">
            <div className="settings-card-header">
              <h2>Notification Preferences</h2>
            </div>

            <div className="notification-preferences">
              <div className="notification-item">
                <div className="notification-info">
                  <h3>Email Notifications</h3>
                  <p>Receive email notifications for important events</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="email-notif"
                    checked={notificationSettings.emailNotifications}
                    onChange={() => handleNotificationToggle('emailNotifications')}
                  />
                  <label htmlFor="email-notif"></label>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-info">
                  <h3>Order Notifications</h3>
                  <p>Get alerts for new orders and order updates</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="order-notif"
                    checked={notificationSettings.orderNotifications}
                    onChange={() => handleNotificationToggle('orderNotifications')}
                  />
                  <label htmlFor="order-notif"></label>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-info">
                  <h3>Seller Updates</h3>
                  <p>Receive updates about seller activities</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="seller-updates"
                    checked={notificationSettings.sellerUpdates}
                    onChange={() => handleNotificationToggle('sellerUpdates')}
                  />
                  <label htmlFor="seller-updates"></label>
                </div>
              </div>


              <div className="notification-item">
                <div className="notification-info">
                  <h3>Buyer Updates</h3>
                  <p>Receive updates about buyer activities</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="buyer-updates"
                    checked={notificationSettings.buyerUpdates}
                    onChange={() => handleNotificationToggle('buyerUpdates')}
                  />
                  <label htmlFor="buyer-updates"></label>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-info">
                  <h3>Security Alerts</h3>
                  <p>Always receive security-related notifications</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="security-alerts"
                    checked={notificationSettings.securityAlerts}
                    onChange={() => handleNotificationToggle('securityAlerts')}
                  />
                  <label htmlFor="security-alerts"></label>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-info">
                  <h3>Weekly Report</h3>
                  <p>Receive a summary of weekly activities</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="weekly-report"
                    checked={notificationSettings.weeklyReport}
                    onChange={() => handleNotificationToggle('weeklyReport')}
                  />
                  <label htmlFor="weekly-report"></label>
                </div>
              </div>

              <div className="notification-item">
                <div className="notification-info">
                  <h3>Monthly Report</h3>
                  <p>Receive a summary of monthly activities</p>
                </div>
                <div className="toggle-switch">
                  <input
                    type="checkbox"
                    id="monthly-report"
                    checked={notificationSettings.monthlyReport}
                    onChange={() => handleNotificationToggle('monthlyReport')}
                  />
                  <label htmlFor="monthly-report"></label>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Payment Gateway Settings */}
        {activeTab === 'payment' && (
          <section className="settings-card">
            <div className="settings-card-header">
              <h2>Payment Gateway Settings</h2>
              {!editingPayment && (
                <button className="settings-action-btn" onClick={() => setEditingPayment(true)}>
                  <EditIcon /> Edit
                </button>
              )}
            </div>

            {editingPayment ? (
              <form className="settings-form">
                <div className="form-group">
                  <label htmlFor="gateway">Payment Gateway</label>
                  <select
                    id="gateway"
                    value={paymentSettings.gateway}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, gateway: e.target.value })}
                  >
                    <option>stripe</option>
                    <option>paypal</option>
                    <option>square</option>
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="api-key">API Key</label>
                  <input
                    id="api-key"
                    type="password"
                    value={paymentSettings.apiKey}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, apiKey: e.target.value })}
                    placeholder="Enter your API key"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="webhook-url">Webhook URL</label>
                  <input
                    id="webhook-url"
                    type="url"
                    value={paymentSettings.webhookUrl}
                    onChange={(e) => setPaymentSettings({ ...paymentSettings, webhookUrl: e.target.value })}
                    placeholder="https://example.com/webhooks"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="test-mode">
                    <input
                      id="test-mode"
                      type="checkbox"
                      checked={paymentSettings.testMode}
                      onChange={(e) => setPaymentSettings({ ...paymentSettings, testMode: e.target.checked })}
                    />
                    Enable Test Mode
                  </label>
                </div>

                <div className="form-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSavePayment}
                    disabled={loading}
                  >
                    {loading ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setEditingPayment(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="settings-display">
                <div className="settings-item">
                  <span className="settings-label">Payment Gateway</span>
                  <span className="settings-value">{paymentSettings.gateway}</span>
                </div>
                <div className="settings-item">
                  <span className="settings-label">Test Mode</span>
                  <span className={`settings-value ${paymentSettings.testMode ? 'status-active' : ''}`}>
                    {paymentSettings.testMode ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="settings-item">
                  <span className="settings-label">Webhook URL</span>
                  <span className="settings-value">{paymentSettings.webhookUrl}</span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Shipping Settings */}
        {activeTab === 'shipping' && <ShippingTab />}

        {/* Tax Settings */}
        {activeTab === 'tax' && <TaxTab />}

        {/* Localization Settings */}
        {activeTab === 'localization' && <LocalizationTab />}

        {/* Seller Conditions Settings */}
        {activeTab === 'sellerConditions' && <SellerConditionsTab />}
      </div>
    </div>
  );
}
