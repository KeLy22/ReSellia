import { useState, useEffect } from 'react';
import { request } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';
import '../components/LanguageCurrencySettings.css';

/* ── Icons ─────────────────────────────────────────────────────────────────── */
const EditIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

const SaveIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);

const StoreIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />
  </svg>
);
const MailIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
    <polyline points="22,6 12,13 2,6" />
  </svg>
);
const PhoneIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.77 1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 8.91a16 16 0 0 0 6 6l.91-.91a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
  </svg>
);
const MapPinIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
  </svg>
);
const CurrencyIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
  </svg>
);
const ClockIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
);

const TruckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="3" width="15" height="13" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
    <circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
  </svg>
);
const BoxIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);
const LightningIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </svg>
);
const GiftIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 12 20 22 4 22 4 12" />
    <rect x="2" y="7" width="20" height="5" />
    <line x1="12" y1="22" x2="12" y2="7" />
    <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
    <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
  </svg>
);
const TagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
    <line x1="7" y1="7" x2="7.01" y2="7" />
  </svg>
);

const ReceiptIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);
const PercentIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="19" y1="5" x2="5" y2="19" /><circle cx="6.5" cy="6.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" />
  </svg>
);
const LayersIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" />
  </svg>
);

const GlobeIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" />
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
  </svg>
);
const TranslateIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 8l6 6" /><path d="M4 14l6-6 2-3" /><path d="M2 5h12" /><path d="M7 2h1" /><path d="M22 22l-5-10-5 10" /><path d="M14 18h6" />
  </svg>
);
const CoinsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="6" /><path d="M18.09 10.37A6 6 0 1 1 10.34 18" /><path d="M7 6h1v4" /><path d="M16.71 13.88l.7.71-2.82 2.82" />
  </svg>
);
const BanknoteIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" />
  </svg>
);
const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const ShieldIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);
const PlusIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

/* ── Unified Shared Header Component ────────────────────────────────────────── */
function TabHeader({ icon, title, subtitle, editing, loading, onEdit, onSave, onCancel }) {
  const { t } = useLocalization();
  return (
    <div className="lc-header" style={{ marginBottom: 20 }}>
      <div className="lc-header-left">
        <div className="lc-header-icon" style={{ borderColor: 'rgba(200, 149, 63, 0.4)', color: '#c8953f', background: 'rgba(200, 149, 63, 0.1)' }}>
          {icon}
        </div>
        <div className="lc-header-text">
          <h2>{t(title) || title}</h2>
          <p>{t(subtitle) || subtitle}</p>
        </div>
      </div>
      <div className="lc-header-right" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {!editing ? (
          <button type="button" className="lc-btn-edit-gold" onClick={onEdit}>
            <EditIcon />
            <span>{t('edit') || t('Edit') || 'Edit'}</span>
          </button>
        ) : (
          <>
            <button type="button" className="lc-btn-save-gold" onClick={onSave} disabled={loading}>
              <SaveIcon />
              <span>{loading ? (t('saving') || 'Saving...') : (t('saveChanges') || 'Save Changes')}</span>
            </button>
            <button type="button" className="lc-btn-cancel-ghost" onClick={onCancel} disabled={loading}>
              <span>{t('cancel') || 'Cancel'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Shared helper: CurrencyInput ───────────────────────────────────────────── */
function CurrencyInput({ value, onChange, placeholder = '0.00', min = '0', step = 'any' }) {
  return (
    <div className="lc-currency-input-wrap">
      <span className="lc-currency-prefix">৳</span>
      <input
        type="number"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        step={step}
        min={min}
        className="lc-currency-input"
      />
      <span className="lc-currency-suffix">BDT</span>
    </div>
  );
}

/* ── Shared helper: FauxSelect ───────────────────────────────────────────────── */
function FauxSelect({ value, onChange, children }) {
  return (
    <div className="lc-faux-select" style={{ padding: 0, overflow: 'visible' }}>
      <select
        value={value}
        onChange={onChange}
        style={{ width: '100%', background: 'transparent', border: 'none', color: 'inherit', fontSize: 13, padding: '8px 12px', cursor: 'pointer', outline: 'none', appearance: 'auto' }}
      >
        {children}
      </select>
    </div>
  );
}

/* ── Shared helper: FauxInput ───────────────────────────────────────────────── */
function FauxInput({ value, onChange, type = 'text', placeholder, min, max, step }) {
  return (
    <div className="lc-faux-select" style={{ padding: 0 }}>
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        min={min} max={max} step={step}
        style={{ width: '100%', background: 'transparent', border: 'none', color: 'inherit', fontSize: 13, padding: '8px 12px', outline: 'none', fontFamily: 'inherit' }}
      />
    </div>
  );
}

/* ── Shared helper: FauxTextarea ─────────────────────────────────────────────── */
function FauxTextarea({ value, onChange, placeholder, rows = 3 }) {
  return (
    <div className="lc-faux-select" style={{ padding: 0, height: 'auto' }}>
      <textarea
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        rows={rows}
        style={{ width: '100%', background: 'transparent', border: 'none', color: 'inherit', fontSize: 13, padding: '8px 12px', outline: 'none', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }}
      />
    </div>
  );
}

/* ── Shared helper: ToggleRow ────────────────────────────────────────────────── */
function ToggleRow({ id, icon, label, description, checked, editing, onChange }) {
  const { t } = useLocalization();
  return (
    <div className="lc-list-item" style={{ alignItems: 'center' }}>
      <div className="lc-item-left">
        {icon && (
          <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
            {icon}
          </div>
        )}
        <div className="lc-item-text">
          <h3 style={{ margin: '0 0 4px' }}>{t(label) || label}</h3>
          <p style={{ margin: 0 }}>{t(description) || description}</p>
        </div>
      </div>
      <div className="lc-item-right" style={{ justifyContent: 'flex-end' }}>
        <label htmlFor={id} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: editing ? 'pointer' : 'default' }}>
          <div style={{
            position: 'relative', width: 48, height: 26, borderRadius: 13,
            background: checked ? '#c8953f' : '#3e424f', transition: 'background 0.2s', cursor: editing ? 'pointer' : 'default'
          }}>
            <input
              type="checkbox"
              id={id}
              checked={checked}
              disabled={!editing}
              onChange={editing ? onChange : undefined}
              style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }}
            />
            <div style={{
              position: 'absolute', top: 3, left: checked ? 25 : 3, width: 20, height: 20,
              borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
            }} />
          </div>
          <span style={{ fontSize: 13, fontWeight: 600, color: checked ? '#22c55e' : '#a0a4b0' }}>
            {checked ? (t('on') || 'ON') : (t('off') || 'OFF')}
          </span>
        </label>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   GENERAL SETTINGS TAB
════════════════════════════════════════════════════════════════════════════ */
export function GeneralTab() {
  const { t } = useLocalization();
  const CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'JPY'];
  const TIMEZONES = [
    'Asia/Dhaka', 'UTC', 'America/New_York', 'America/Chicago',
    'America/Denver', 'America/Los_Angeles', 'Europe/London',
    'Europe/Paris', 'Asia/Kolkata', 'Asia/Karachi', 'Asia/Dubai',
  ];

  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState(null);
  const [saved, setSaved] = useState({
    websiteName: 'ReSellia Marketplace',
    websiteEmail: 'support@resellia.com',
    websitePhone: '+880 1700-000000',
    websiteAddress: 'Taltola Sylhet, Bangladesh',
    currency: 'BDT',
    timezone: 'Asia/Dhaka',
  });
  const [draft, setDraft] = useState({ ...saved });

  const showNote = (msg, type = 'success') => { setNote({ msg, type }); setTimeout(() => setNote(null), 3500); };

  useEffect(() => {
    const token = localStorage.getItem('resellia_token');
    if (!token) return;
    request('/api/auth/settings', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (!data.success || !data.data) return;
        const s = data.data;
        const loaded = {
          websiteName: s.websiteName || 'ReSellia Marketplace',
          websiteEmail: s.websiteEmail || 'support@resellia.com',
          websitePhone: s.websitePhone || '+880 1700-000000',
          websiteAddress: s.websiteAddress || 'Taltola Sylhet, Bangladesh',
          currency: s.currency || 'BDT',
          timezone: s.timezone || 'Asia/Dhaka',
        };
        setSaved(loaded); setDraft(loaded);
      }).catch(() => { });
  }, []);

  const handleEdit = () => { setDraft({ ...saved }); setEditing(true); };
  const handleCancel = () => { setDraft({ ...saved }); setEditing(false); };

  const handleSave = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) { showNote('Session expired.', 'error'); return; }
      const res = await request('/api/auth/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(draft),
      });
      if (!res.ok) { showNote('Failed to save general settings', 'error'); return; }
      setSaved({ ...draft }); setEditing(false);
      showNote('General settings saved successfully!', 'success');
    } catch (err) { showNote('Network error: ' + err.message, 'error'); }
    finally { setLoading(false); }
  };

  const set = (key) => (e) => setDraft(p => ({ ...p, [key]: e.target.value }));

  const rows = [
    { icon: <StoreIcon />, label: 'Website Name', desc: 'The display name of your marketplace.', key: 'websiteName', type: 'text' },
    { icon: <MailIcon />, label: 'Contact Email', desc: 'Primary email shown to users and sellers.', key: 'websiteEmail', type: 'email' },
    { icon: <PhoneIcon />, label: 'Contact Phone', desc: 'Support phone number for the platform.', key: 'websitePhone', type: 'tel' },
    { icon: <MapPinIcon />, label: 'Business Address', desc: 'Physical address of the marketplace owner.', key: 'websiteAddress', type: 'textarea' },
    { icon: <CurrencyIcon />, label: 'Default Currency', desc: 'Base currency used across the platform.', key: 'currency', type: 'select', options: CURRENCIES },
    { icon: <ClockIcon />, label: 'Timezone', desc: 'Server timezone for orders and reports.', key: 'timezone', type: 'select', options: TIMEZONES },
  ];

  return (
    <div className="lc-settings-container">
      {note && <div className={`notification-toast ${note.type}`}>{note.msg}</div>}
      <TabHeader
        icon={<StoreIcon />}
        title={editing ? "Edit General Settings" : "General Settings"}
        subtitle={editing ? "Update your marketplace identity and contact details." : "Manage your marketplace name, contact info, currency, and timezone."}
        editing={editing}
        loading={loading}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={handleCancel}
      />
      <div className="lc-list" style={{ borderRadius: 14, overflow: 'hidden' }}>
        {rows.map(row => (
          <div key={row.key} className="lc-list-item">
            <div className="lc-item-left">
              <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
                {row.icon}
              </div>
              <div className="lc-item-text">
                <h3>{t(row.label) || row.label}</h3>
                <p>{t(row.desc) || row.desc}</p>
              </div>
            </div>
            <div className="lc-item-right">
              {editing ? (
                row.type === 'select' ? (
                  <FauxSelect value={draft[row.key]} onChange={set(row.key)}>
                    {row.options.map(o => <option key={o} value={o} style={{ background: '#1a1b23' }}>{o}</option>)}
                  </FauxSelect>
                ) : row.type === 'textarea' ? (
                  <FauxTextarea value={draft[row.key]} onChange={set(row.key)} placeholder={t(row.label) || row.label} />
                ) : (
                  <FauxInput type={row.type} value={draft[row.key]} onChange={set(row.key)} placeholder={t(row.label) || row.label} />
                )
              ) : (
                <div className="lc-value-text">{saved[row.key]}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   SHIPPING SETTINGS TAB
════════════════════════════════════════════════════════════════════════════ */
export function ShippingTab() {
  const { t } = useLocalization();
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState(null);

  const [saved, setSaved] = useState({
    domesticRate: '60.00',
    expressRate: '120.00',
    freeShippingEnabled: true,
    freeShippingThreshold: '5000.00',
  });
  const [draft, setDraft] = useState({ ...saved });

  const showNote = (msg, type = 'success') => { setNote({ msg, type }); setTimeout(() => setNote(null), 3500); };

  useEffect(() => {
    const token = localStorage.getItem('resellia_token');
    if (!token) return;
    request('/api/auth/settings', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (!data.success || !data.data) return;
        const s = data.data;
        const dRate = s.domesticRate !== undefined ? Number(s.domesticRate.$numberDecimal || s.domesticRate) : 60;
        const eRate = s.expressRate !== undefined ? Number(s.expressRate.$numberDecimal || s.expressRate) : (s.internationalRate !== undefined ? Number(s.internationalRate.$numberDecimal || s.internationalRate) : 120);
        const fsThreshold = s.freeShippingThreshold !== undefined ? Number(s.freeShippingThreshold.$numberDecimal || s.freeShippingThreshold) : 5000;
        const fsEnabled = s.freeShippingEnabled !== undefined ? Boolean(s.freeShippingEnabled) : true;

        const loaded = {
          domesticRate: dRate.toFixed(2),
          expressRate: eRate.toFixed(2),
          freeShippingEnabled: fsEnabled,
          freeShippingThreshold: fsThreshold.toFixed(2),
        };
        setSaved(loaded); setDraft(loaded);
      }).catch(() => { });
  }, []);

  const handleEdit = () => { setDraft({ ...saved }); setEditing(true); };
  const handleCancel = () => { setDraft({ ...saved }); setEditing(false); };

  const handleSave = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) { showNote('Session expired.', 'error'); return; }
      const res = await request('/api/auth/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          domesticRate: parseFloat(draft.domesticRate) || 0,
          expressRate: parseFloat(draft.expressRate) || 0,
          internationalRate: parseFloat(draft.expressRate) || 0,
          freeShippingThreshold: parseFloat(draft.freeShippingThreshold) || 0,
          freeShippingEnabled: draft.freeShippingEnabled,
        }),
      });
      if (!res.ok) { showNote('Failed to save shipping settings', 'error'); return; }
      setSaved({ ...draft }); setEditing(false);
      showNote('Shipping settings saved successfully!', 'success');
    } catch (err) { showNote('Network error: ' + err.message, 'error'); }
    finally { setLoading(false); }
  };

  const setField = (key) => (e) => setDraft(p => ({ ...p, [key]: e.target.value }));

  return (
    <div className="lc-settings-container">
      {note && <div className={`notification-toast ${note.type}`}>{note.msg}</div>}

      <TabHeader
        icon={<TruckIcon />}
        title={editing ? "Edit Shipping Settings" : "Shipping Settings"}
        subtitle={editing ? "Update your domestic shipping rates and free shipping policy." : "Configure your domestic shipping rates and free shipping policy."}
        editing={editing}
        loading={loading}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={handleCancel}
      />

      <div className="lc-list" style={{ borderRadius: 14, overflow: 'hidden' }}>
        {/* Standard Shipping Rate */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <BoxIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Standard Shipping Rate') || 'Standard Shipping Rate'}</h3>
              <p>{t('Base charge for standard delivery within Bangladesh.') || 'Base charge for standard delivery within Bangladesh.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <CurrencyInput
                value={draft.domesticRate}
                onChange={setField('domesticRate')}
              />
            ) : (
              <div className="lc-value-text">৳ {saved.domesticRate} BDT</div>
            )}
          </div>
        </div>

        {/* Express Shipping Rate */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <LightningIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Express Shipping Rate') || 'Express Shipping Rate'}</h3>
              <p>{t('Base charge for express delivery within Bangladesh.') || 'Base charge for express delivery within Bangladesh.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <CurrencyInput
                value={draft.expressRate}
                onChange={setField('expressRate')}
              />
            ) : (
              <div className="lc-value-text">৳ {saved.expressRate} BDT</div>
            )}
          </div>
        </div>

        {/* Free Shipping Policy */}
        <ToggleRow
          id="admin-free-shipping-toggle"
          icon={<GiftIcon />}
          label="Free Shipping Policy"
          description="Enable or disable free shipping for buyers."
          checked={editing ? draft.freeShippingEnabled : saved.freeShippingEnabled}
          editing={editing}
          onChange={editing ? () => setDraft(p => ({ ...p, freeShippingEnabled: !p.freeShippingEnabled })) : undefined}
        />

        {/* Free Shipping Threshold */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <TagIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Free Shipping Threshold') || 'Free Shipping Threshold'}</h3>
              <p>{t('Orders above this amount qualify for free shipping.') || 'Orders above this amount qualify for free shipping.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <CurrencyInput
                value={draft.freeShippingThreshold}
                onChange={setField('freeShippingThreshold')}
              />
            ) : (
              <div className="lc-value-text">৳ {saved.freeShippingThreshold} BDT</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   TAX SETTINGS TAB
════════════════════════════════════════════════════════════════════════════ */
export function TaxTab() {
  const { t } = useLocalization();
  const TAX_TYPES = [
    { value: 'sales_tax', label: 'Sales Tax' },
    { value: 'vat', label: 'VAT (Value Added Tax)' },
    { value: 'gst', label: 'GST (Goods & Services Tax)' },
  ];

  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState(null);
  const [saved, setSaved] = useState({ taxEnabled: true, defaultTaxRate: '8.5', taxType: 'sales_tax', compoundTax: false });
  const [draft, setDraft] = useState({ ...saved });

  const showNote = (msg, type = 'success') => { setNote({ msg, type }); setTimeout(() => setNote(null), 3500); };

  useEffect(() => {
    const token = localStorage.getItem('resellia_token');
    if (!token) return;
    request('/api/auth/settings', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (!data.success || !data.data) return;
        const s = data.data;
        const loaded = {
          taxEnabled: s.taxEnabled !== false,
          defaultTaxRate: (parseFloat(s.defaultTaxRate) || 8.5).toString(),
          taxType: s.taxType || 'sales_tax',
          compoundTax: s.compoundTax || false,
        };
        setSaved(loaded); setDraft(loaded);
      }).catch(() => { });
  }, []);

  const handleEdit = () => { setDraft({ ...saved }); setEditing(true); };
  const handleCancel = () => { setDraft({ ...saved }); setEditing(false); };

  const handleSave = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) { showNote('Session expired.', 'error'); return; }
      const res = await request('/api/auth/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          taxEnabled: draft.taxEnabled,
          defaultTaxRate: parseFloat(draft.defaultTaxRate) || 0,
          taxType: draft.taxType,
          compoundTax: draft.compoundTax,
        }),
      });
      if (!res.ok) { showNote('Failed to save tax settings', 'error'); return; }
      setSaved({ ...draft }); setEditing(false);
      showNote('Tax settings saved successfully!', 'success');
    } catch (err) { showNote('Network error: ' + err.message, 'error'); }
    finally { setLoading(false); }
  };

  const taxTypeName = TAX_TYPES.find(t => t.value === saved.taxType)?.label || saved.taxType;

  return (
    <div className="lc-settings-container">
      {note && <div className={`notification-toast ${note.type}`}>{note.msg}</div>}

      <TabHeader
        icon={<ReceiptIcon />}
        title={editing ? "Edit Tax Settings" : "Tax Settings"}
        subtitle={editing ? "Update tax rate, type, and calculation preferences." : "Configure tax rates and types applied to marketplace transactions."}
        editing={editing}
        loading={loading}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={handleCancel}
      />

      <div className="lc-list" style={{ borderRadius: 14, overflow: 'hidden' }}>
        {/* Tax Enabled toggle */}
        <ToggleRow
          id="tax-enabled"
          icon={<ReceiptIcon />}
          label="Tax Calculation"
          description="Enable or disable tax collection on all orders."
          checked={editing ? draft.taxEnabled : saved.taxEnabled}
          editing={editing}
          onChange={editing ? () => setDraft(p => ({ ...p, taxEnabled: !p.taxEnabled })) : undefined}
        />

        {/* Tax Rate */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <PercentIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Default Tax Rate') || 'Default Tax Rate'}</h3>
              <p>{t('Percentage applied to taxable items at checkout.') || 'Percentage applied to taxable items at checkout.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <FauxInput type="number" value={draft.defaultTaxRate}
                onChange={e => setDraft(p => ({ ...p, defaultTaxRate: e.target.value }))}
                placeholder="8.5" step="any" min="0" max="100" />
            ) : <div className="lc-value-text">{saved.defaultTaxRate}%</div>}
          </div>
        </div>

        {/* Tax Type */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <ReceiptIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Tax Type') || 'Tax Type'}</h3>
              <p>{t('The tax collection model used by your jurisdiction.') || 'The tax collection model used by your jurisdiction.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <FauxSelect value={draft.taxType} onChange={e => setDraft(p => ({ ...p, taxType: e.target.value }))}>
                {TAX_TYPES.map(t => <option key={t.value} value={t.value} style={{ background: '#1a1b23' }}>{t.label}</option>)}
              </FauxSelect>
            ) : <div className="lc-value-text">{taxTypeName}</div>}
          </div>
        </div>

        {/* Compound Tax toggle */}
        <ToggleRow
          id="compound-tax"
          icon={<LayersIcon />}
          label="Compound Tax"
          description="Apply tax on top of other taxes (e.g. provincial + federal)."
          checked={editing ? draft.compoundTax : saved.compoundTax}
          editing={editing}
          onChange={editing ? () => setDraft(p => ({ ...p, compoundTax: !p.compoundTax })) : undefined}
        />
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   LOCALIZATION SETTINGS TAB
════════════════════════════════════════════════════════════════════════════ */
export function LocalizationTab() {
  const { t } = useLocalization();
  const LANGUAGES = [
    { code: 'en', label: '🇺🇸 English (en)' },
    { code: 'bn', label: '🇧🇩 বাংলা (bn)' },
  ];

  const CURRENCIES = [
    { code: 'BDT', label: '🇧🇩 BDT (৳)' },
  ];

  const DATE_FORMATS = ['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'DD-MM-YYYY', 'YYYY/MM/DD'];

  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState(null);

  const [saved, setSaved] = useState({
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'bn'],
    primaryCurrency: 'BDT',
    supportedCurrencies: ['BDT'],
    dateFormat: 'MM/DD/YYYY',
  });
  const [draft, setDraft] = useState({ ...saved });

  const showNote = (msg, type = 'success') => { setNote({ msg, type }); setTimeout(() => setNote(null), 3500); };

  useEffect(() => {
    const token = localStorage.getItem('resellia_token');
    if (!token) return;
    request('/api/auth/settings', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (!data.success || !data.data) return;
        const s = data.data;
        const loaded = {
          defaultLanguage: s.defaultLanguage || 'en',
          supportedLanguages: Array.isArray(s.supportedLanguages) && s.supportedLanguages.length > 0 ? s.supportedLanguages : ['en', 'bn'],
          primaryCurrency: 'BDT',
          supportedCurrencies: ['BDT'],
          dateFormat: s.dateFormat || 'MM/DD/YYYY',
        };
        setSaved(loaded); setDraft(loaded);
      }).catch(() => { });
  }, []);

  const handleEdit = () => { setDraft({ ...saved }); setEditing(true); };
  const handleCancel = () => { setDraft({ ...saved }); setEditing(false); };

  const handleSave = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) { showNote('Session expired.', 'error'); return; }
      const res = await request('/api/auth/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(draft),
      });
      if (!res.ok) { showNote('Failed to save localization settings', 'error'); return; }
      setSaved({ ...draft }); setEditing(false);
      window.dispatchEvent(new CustomEvent('resellia_settings_updated', { detail: draft }));
      showNote('Localization settings saved successfully!', 'success');
    } catch (err) { showNote('Network error: ' + err.message, 'error'); }
    finally { setLoading(false); }
  };

  const toggleLanguage = (code) =>
    setDraft(prev => ({
      ...prev,
      supportedLanguages: prev.supportedLanguages.includes(code)
        ? prev.supportedLanguages.filter(l => l !== code)
        : [...prev.supportedLanguages, code]
    }));

  const toggleCurrency = (code) =>
    setDraft(prev => ({
      ...prev,
      supportedCurrencies: prev.supportedCurrencies.includes(code)
        ? prev.supportedCurrencies.filter(c => c !== code)
        : [...prev.supportedCurrencies, code]
    }));

  return (
    <div className="lc-settings-container">
      {note && <div className={`notification-toast ${note.type}`}>{note.msg}</div>}

      <TabHeader
        icon={<GlobeIcon />}
        title={editing ? t('Edit Localization Settings') : t('localizationSettings')}
        subtitle={editing ? t('updateLangCurrencyFormat') : t('manageDefaultLang')}
        editing={editing}
        loading={loading}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={handleCancel}
      />

      <div className="lc-list" style={{ borderRadius: 14, overflow: 'hidden' }}>
        {/* Default Language */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <TranslateIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Default Language') || 'Default Language'}</h3>
              <p>{t('Select the primary language for the platform.') || 'Select the primary language for the platform.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <FauxSelect value={draft.defaultLanguage} onChange={e => setDraft(p => ({ ...p, defaultLanguage: e.target.value }))}>
                {LANGUAGES.map(l => <option key={l.code} value={l.code} style={{ background: '#1a1b23' }}>{l.label}</option>)}
              </FauxSelect>
            ) : (
              <div className="lc-value-text">{LANGUAGES.find(l => l.code === saved.defaultLanguage)?.label || saved.defaultLanguage}</div>
            )}
          </div>
        </div>

        {/* Supported Languages */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <GlobeIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Supported Languages') || 'Supported Languages'}</h3>
              <p>{t('Choose the languages available on the platform.') || 'Choose the languages available on the platform.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <div className="lc-faux-select multi" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <div className="lc-tags">
                  {LANGUAGES.map(l => (
                    <span
                      key={l.code}
                      className="lc-tag"
                      onClick={() => toggleLanguage(l.code)}
                      style={{ cursor: 'pointer', opacity: draft.supportedLanguages.includes(l.code) ? 1 : 0.4, userSelect: 'none' }}
                    >
                      {l.label}{draft.supportedLanguages.includes(l.code) && <i style={{ marginLeft: 4 }}>×</i>}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="lc-value-text">{saved.supportedLanguages.map(code => LANGUAGES.find(l => l.code === code)?.label || code).join(', ')}</div>
            )}
          </div>
        </div>

        {/* Primary Currency */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <CoinsIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Primary Currency') || 'Primary Currency'}</h3>
              <p>{t('Select the default currency for the platform.') || 'Select the default currency for the platform.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <FauxSelect value={draft.primaryCurrency} onChange={e => setDraft(p => ({ ...p, primaryCurrency: e.target.value }))}>
                {CURRENCIES.map(c => <option key={c.code} value={c.code} style={{ background: '#1a1b23' }}>{c.label}</option>)}
              </FauxSelect>
            ) : (
              <div className="lc-value-text">{CURRENCIES.find(c => c.code === saved.primaryCurrency)?.label || saved.primaryCurrency}</div>
            )}
          </div>
        </div>

        {/* Supported Currencies */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <BanknoteIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Supported Currencies') || 'Supported Currencies'}</h3>
              <p>{t('Choose the currencies supported on the platform.') || 'Choose the currencies supported on the platform.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <div className="lc-faux-select multi" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <div className="lc-tags">
                  {CURRENCIES.map(c => (
                    <span
                      key={c.code}
                      className="lc-tag"
                      onClick={() => toggleCurrency(c.code)}
                      style={{ cursor: 'pointer', opacity: draft.supportedCurrencies.includes(c.code) ? 1 : 0.4, userSelect: 'none' }}
                    >
                      {c.label}{draft.supportedCurrencies.includes(c.code) && <i style={{ marginLeft: 4 }}>×</i>}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="lc-value-text">{saved.supportedCurrencies.join(', ')}</div>
            )}
          </div>
        </div>

        {/* Date Format */}
        <div className="lc-list-item">
          <div className="lc-item-left">
            <div className="lc-item-icon" style={{ background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
              <CalendarIcon />
            </div>
            <div className="lc-item-text">
              <h3>{t('Date Format') || 'Date Format'}</h3>
              <p>{t('Select the date format for the platform.') || 'Select the date format for the platform.'}</p>
            </div>
          </div>
          <div className="lc-item-right">
            {editing ? (
              <FauxSelect value={draft.dateFormat} onChange={e => setDraft(p => ({ ...p, dateFormat: e.target.value }))}>
                {DATE_FORMATS.map(f => <option key={f} value={f} style={{ background: '#1a1b23' }}>{f}</option>)}
              </FauxSelect>
            ) : (
              <div className="lc-value-text">{saved.dateFormat}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   SELLER CONDITIONS TAB
════════════════════════════════════════════════════════════════════════════ */
export function SellerConditionsTab() {
  const { t } = useLocalization();
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState(null);
  const [commissionRate, setCommissionRate] = useState(10);
  const [draftCommissionRate, setDraftCommissionRate] = useState(10);
  const [conditions, setConditions] = useState([
    'Provide valid government-issued identification.',
    'Agree to platform transaction fees (10% commission on each sale).',
    'Upload high-quality, authentic product images matching the items.',
    'Ensure listing descriptions accurately state material, weight, purity, and condition.',
  ]);
  const [draft, setDraft] = useState([...conditions]);
  const [newText, setNewText] = useState('');

  const showNote = (msg, type = 'success') => { setNote({ msg, type }); setTimeout(() => setNote(null), 3500); };

  useEffect(() => {
    const token = localStorage.getItem('resellia_token');
    if (!token) return;
    request('/api/auth/settings', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (!data.success || !data.data) return;
        if (Array.isArray(data.data.sellerConditions) && data.data.sellerConditions.length > 0) {
          setConditions(data.data.sellerConditions);
          setDraft([...data.data.sellerConditions]);
        }
        if (data.data.platformCommissionRate !== undefined && data.data.platformCommissionRate !== null) {
          const val = Number(data.data.platformCommissionRate.$numberDecimal || data.data.platformCommissionRate);
          if (Number.isFinite(val)) {
            setCommissionRate(val);
            setDraftCommissionRate(val);
          }
        }
      }).catch(() => { });
  }, []);

  const handleEdit = () => { setDraft([...conditions]); setDraftCommissionRate(commissionRate); setEditing(true); };
  const handleCancel = () => { setDraft([...conditions]); setDraftCommissionRate(commissionRate); setEditing(false); setNewText(''); };

  const addCondition = (e) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setDraft(p => [...p, newText.trim()]);
    setNewText('');
  };

  const deleteCondition = (i) => setDraft(p => p.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('resellia_token');
      if (!token) { showNote('Session expired.', 'error'); return; }
      const res = await request('/api/auth/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sellerConditions: draft, platformCommissionRate: Number(draftCommissionRate) }),
      });
      if (!res.ok) { showNote('Failed to save seller conditions', 'error'); return; }
      setConditions([...draft]); setCommissionRate(Number(draftCommissionRate)); setEditing(false); setNewText('');
      showNote('Seller conditions & platform commission rate saved successfully!', 'success');
    } catch (err) { showNote('Network error: ' + err.message, 'error'); }
    finally { setLoading(false); }
  };

  return (
    <div className="lc-settings-container">
      {note && <div className={`notification-toast ${note.type}`}>{note.msg}</div>}

      <TabHeader
        icon={<ShieldIcon />}
        title={editing ? "Edit Seller Conditions & Commission Rate" : "Seller Conditions & Commission Rate"}
        subtitle={editing ? "Manage platform commission percentage and rules sellers must agree to." : "Platform commission rate and rules that sellers must meet and agree to before listing products."}
        editing={editing}
        loading={loading}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={handleCancel}
      />

      {/* Dynamic Platform Commission Rate Card */}
      <div className="lc-card" style={{ marginBottom: 20, padding: 18, background: 'rgba(255, 255, 255, 0.03)', borderRadius: 12, border: '1px solid rgba(255, 255, 255, 0.08)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ margin: '0 0 4px 0', fontSize: 14, fontWeight: 600, color: 'inherit' }}>Platform Commission Rate (%)</h3>
            <p style={{ margin: 0, fontSize: 12, opacity: 0.7 }}>Set the global platform commission percentage applied to seller product sales across orders, earnings, and analytics.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {editing ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(0,0,0,0.2)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(200, 149, 63, 0.4)' }}>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={draftCommissionRate}
                  onChange={(e) => setDraftCommissionRate(e.target.value)}
                  style={{ width: 70, background: 'transparent', border: 'none', color: '#c8953f', fontWeight: 700, fontSize: 16, outline: 'none', textAlign: 'right' }}
                />
                <span style={{ fontWeight: 700, color: '#c8953f' }}>%</span>
              </div>
            ) : (
              <span style={{ fontSize: 16, fontWeight: 700, color: '#c8953f', background: 'rgba(200, 149, 63, 0.12)', padding: '6px 14px', borderRadius: 8, border: '1px solid rgba(200, 149, 63, 0.3)' }}>
                {commissionRate}%
              </span>
            )}
          </div>
        </div>
      </div>

      {editing && (
        <form onSubmit={addCondition} style={{ display: 'flex', gap: 10, padding: '0 0 16px 0' }}>
          <div className="lc-faux-select" style={{ flex: 1, padding: 0 }}>
            <input
              type="text"
              value={newText}
              onChange={e => setNewText(e.target.value)}
              placeholder={t('typeNewSellerCondition') || "Type a new seller condition and press Add…"}
              style={{ flex: 1, width: '100%', background: 'transparent', border: 'none', color: 'inherit', fontSize: 13, padding: '10px 14px', outline: 'none', fontFamily: 'inherit' }}
            />
          </div>
          <button type="submit" className="lc-btn-edit-gold" style={{ height: 44 }}>
            <PlusIcon /> <span style={{ marginLeft: 4 }}>{t('Add') || 'Add'}</span>
          </button>
        </form>
      )}

      <div className="lc-list" style={{ borderRadius: 14, overflow: 'hidden' }}>
        {(editing ? draft : conditions).length === 0 ? (
          <div className="lc-item-text" style={{ padding: '32px 24px', textAlign: 'center' }}>
            <p style={{ fontSize: 14 }}>{t('noSellerConditionsDefined') || 'No seller conditions defined yet. Click Edit to add some.'}</p>
          </div>
        ) : (
          (editing ? draft : conditions).map((cond, i) => (
            <div key={i} className="lc-list-item" style={{ alignItems: 'flex-start', gap: 16 }}>
              <div className="lc-item-left" style={{ alignItems: 'flex-start', paddingTop: 2 }}>
                <div className="lc-item-icon" style={{ flexShrink: 0, fontSize: 13, fontWeight: 700, width: 40, height: 40, background: 'rgba(200, 149, 63, 0.12)', color: '#c8953f', borderColor: 'rgba(200, 149, 63, 0.3)' }}>
                  <span style={{ margin: 'auto', fontSize: 15, fontWeight: 700 }}>{i + 1}</span>
                </div>
                <div className="lc-item-text">
                  <p style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: 'inherit' }}>{cond}</p>
                </div>
              </div>
              {editing && (
                <button
                  type="button"
                  onClick={() => deleteCondition(i)}
                  className="lc-btn-ghost"
                  style={{ color: '#ef4444', padding: '6px 10px', fontSize: 14, flexShrink: 0 }}
                  title="Remove condition"
                >✕</button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
