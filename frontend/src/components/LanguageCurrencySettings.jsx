import React, { useState, useEffect } from 'react';
import { useLocalization } from '../context/LocalizationContext';
import { LocalizationTab } from './MarketplaceSettingsTabs';
import './LanguageCurrencySettings.css';

const GlobeIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"></circle>
    <line x1="2" y1="12" x2="22" y2="12"></line>
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
  </svg>
);

const TranslateIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 8l6 6"></path>
    <path d="M4 14l6-6 2-3"></path>
    <path d="M2 5h12"></path>
    <path d="M7 2h1"></path>
    <path d="M22 22l-5-10-5 10"></path>
    <path d="M14 18h6"></path>
  </svg>
);

const CoinsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="6"></circle>
    <path d="M18.09 10.37A6 6 0 1 1 10.34 18"></path>
    <path d="M7 6h1v4"></path>
    <path d="M16.71 13.88l.7.71-2.82 2.82"></path>
  </svg>
);

const BanknoteIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="20" height="12" rx="2"></rect>
    <circle cx="12" cy="12" r="2"></circle>
    <path d="M6 12h.01M18 12h.01"></path>
  </svg>
);

const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  </svg>
);

const ChevronIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 16, height: 16, opacity: 0.5 }}>
    <polyline points="6 9 12 15 18 9"></polyline>
  </svg>
);

const LocationIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
    <circle cx="12" cy="10" r="3"></circle>
  </svg>
);

const getCurrencyForCountry = (country) => {
  const map = {
    'Bangladesh': 'BDT (৳)',
    'United States': 'USD ($)',
    'United Kingdom': 'GBP (£)',
    'Canada': 'CAD (C$)',
    'Australia': 'AUD (A$)',
    'India': 'INR (₹)',
    'Pakistan': 'PKR (₨)',
    'United Arab Emirates': 'AED (د.إ)',
    'Saudi Arabia': 'SAR (﷼)',
    'Germany': 'EUR (€)',
    'France': 'EUR (€)',
    'Spain': 'EUR (€)',
    'Japan': 'JPY (¥)',
    'China': 'CNY (¥)'
  };
  return map[country] || 'USD ($)';
};

const LanguageCurrencySettings = ({ isUserMode }) => {
  const { language, setLanguage, adminSupportedLangs, loadAdminLocalization } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notification, setNotification] = useState(null);

  const availableLanguages = [
    { code: 'en', name: 'English', label: 'English' },
    { code: 'bn', name: 'বাংলা', label: 'বাংলা (Bengali)' },
  ].filter(item => (adminSupportedLangs || ['en', 'bn']).includes(item.code));

  const [userLanguage, setUserLanguage] = useState(language);

  useEffect(() => {
    if (loadAdminLocalization) loadAdminLocalization();
  }, []);

  useEffect(() => {
    setUserLanguage(language);
  }, [language]);

  const showNotification = (message, type) => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleSaveLocalization = () => {
    setLoading(true);
    setTimeout(() => {
      setLanguage(userLanguage);
      setLoading(false);
      setSaved(true);
      showNotification('Language settings updated successfully', 'success');
      setTimeout(() => setSaved(false), 2000);
    }, 400);
  };

  if (isUserMode) {
    return (
      <div className="lc-settings-container user-mode-simple">
        {notification && (
          <div className={`notification-toast ${notification.type}`}>
            {notification.message}
          </div>
        )}
        <div className="lc-header" style={{ paddingBottom: '16px' }}>
          <div className="lc-header-text">
            <h2>Localization Settings</h2>
          </div>
        </div>

        <div className="lc-user-form">
          <div className="lc-user-field">
            <label className="lc-user-label">
              <span className="lc-user-icon">🌐</span> Language
            </label>
            <div className="lc-user-select-wrap">
              <select
                className="lc-user-select"
                value={userLanguage}
                onChange={(e) => setUserLanguage(e.target.value)}
              >
                {availableLanguages.map(item => (
                  <option key={item.code} value={item.name}>{item.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="lc-user-field" style={{ marginTop: '24px' }}>
            <label className="lc-user-label">
              <span className="lc-user-icon">📍</span> Country / Region
            </label>
            <div className="lc-user-select-wrap">
              <select
                className="lc-user-select"
                value="Bangladesh"
                disabled
              >
                <option value="Bangladesh">Bangladesh 🇧🇩</option>
              </select>
            </div>
            <p className="lc-user-currency-note">
              Currency: BDT (৳) — Automatically set for Bangladesh marketplace.
            </p>
          </div>
        </div>

        <div className="lc-footer" style={{ borderTop: 'none', padding: '0 24px 24px 24px' }}>
          <button className={`lc-btn ${saved ? 'lc-btn-success' : 'lc-btn-primary'}`} onClick={handleSaveLocalization} disabled={loading || saved}>
            {loading ? 'Saving...' : (saved ? 'Saved!' : 'Save Changes')}
          </button>
        </div>
      </div>
    );
  }

  // Admin Mode Return
  return <LocalizationTab />;
};

export default LanguageCurrencySettings;
