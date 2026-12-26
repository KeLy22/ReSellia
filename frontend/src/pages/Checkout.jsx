import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCommerce } from '../context/CommerceContext';
import { request } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';
import { getProductDisplayFields, PRODUCT_IMAGE_PLACEHOLDER } from '../utils/productMapper';
import bangladeshAddressData from '../../../shared/bangladesh-addresses.json';
import './Checkout.css';

const fmt = (n) => '৳' + Number(n || 0).toLocaleString('en-BD', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const PAYMENT_METHODS = [
  { id: 'Cash on Delivery', label: 'Cash on Delivery', icon: '💵', desc: 'Pay when your order arrives', available: true },
  { id: 'Stripe', label: 'Stripe (Credit / Debit Card)', icon: '💳', desc: 'Pay via Card in Stripe Test Sandbox', available: true, isStripe: true },
  { id: 'bKash', label: 'bKash', icon: '🅱', desc: 'Pay via bKash mobile banking', available: true },
  { id: 'Nagad', label: 'Nagad', icon: '🔴', desc: 'Pay via Nagad mobile banking', available: true },
];

const STEPS = ['Shipping', 'Payment', 'Review'];
const BD_DIVISIONS = bangladeshAddressData.divisions;

export default function Checkout() {
  const { user } = useAuth();
  const { cart, placeOrder, refresh } = useCommerce();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLocalization();

  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [shipping, setShipping] = useState({
    full_name: '', phone: '', address_line_1: '', address_line_2: '',
    city: '', district: '', state: '', postal_area: '', postal_code: '', country: 'Bangladesh',
  });
  const [paymentMethod, setPaymentMethod] = useState('Cash on Delivery');
  const [selectedShippingMethod, setSelectedShippingMethod] = useState(() => (
    location.state?.selectedShippingMethod || localStorage.getItem('resellia_shipping_method') || 'standard'
  ));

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

  const selectedCartItemIds = Array.isArray(location.state?.selectedCartItemIds)
    ? [...new Set(location.state.selectedCartItemIds.map(String))]
    : [];
  const selectedCartItemIdSet = new Set(selectedCartItemIds);
  const items = (cart.items || []).filter((item) => selectedCartItemIdSet.has(String(item._id)));
  const subtotal = items.reduce((sum, item) => {
    const display = getProductDisplayFields(item.product_id || {});
    return sum + (display.effectivePrice || 0) * (item.quantity || 1);
  }, 0);

  // Group items by seller
  const sellerGroups = {};
  items.forEach((item) => {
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
      const d = getProductDisplayFields(item.product_id || {});
      return sum + (d.effectivePrice || 0) * (item.quantity || 1);
    }, 0);

    const sFree = adminSettings.freeShippingEnabled && sSubtotal >= adminSettings.freeShippingThreshold;
    const sShip = sFree ? 0 : chosenRate;
    const sTax = adminSettings.taxEnabled ? Math.round(sSubtotal * (adminSettings.defaultTaxRate / 100)) : 0;

    currentShippingCharge += sShip;
    taxFee += sTax;
  });

  const isFreeShipping = currentShippingCharge === 0;
  const total = subtotal + currentShippingCharge + taxFee;

  const upd = (field) => (e) => {
    setShipping((prev) => ({ ...prev, [field]: e.target.value }));
    setError('');
  };

  const selectedDivision = BD_DIVISIONS.find((division) => division.name === shipping.state);
  const districts = selectedDivision?.districts || [];
  const selectedDistrict = districts.find((district) => district.name === shipping.district);
  const postalPlaces = selectedDistrict?.postalPlaces || [];
  const selectedPostalPlace = postalPlaces.find((place) => place.name === shipping.city);
  const postalAreas = selectedPostalPlace?.areas || [];
  const selectedPostalArea = postalAreas.find(
    (area) => area.name === shipping.postal_area && area.postalCode === shipping.postal_code
  );
  const selectedPostalAreaIndex = selectedPostalArea ? postalAreas.indexOf(selectedPostalArea) : -1;

  const handleDivisionChange = (e) => {
    const division = e.target.value;
    setShipping((prev) => ({
      ...prev,
      state: division,
      district: '',
      city: '',
      postal_area: '',
      postal_code: '',
    }));
    setError('');
  };

  const handleDistrictChange = (e) => {
    setShipping((prev) => ({
      ...prev,
      district: e.target.value,
      city: '',
      postal_area: '',
      postal_code: '',
    }));
    setError('');
  };

  const handlePlaceChange = (e) => {
    const city = e.target.value;
    const place = postalPlaces.find((item) => item.name === city);
    const onlyArea = place?.areas.length === 1 ? place.areas[0] : null;
    setShipping((prev) => ({
      ...prev,
      city,
      postal_area: onlyArea?.name || '',
      postal_code: onlyArea?.postalCode || '',
    }));
    setError('');
  };

  const handlePostalAreaChange = (e) => {
    const selectedArea = e.target.value === '' ? null : postalAreas[Number(e.target.value)];
    setShipping((prev) => ({
      ...prev,
      postal_area: selectedArea?.name || '',
      postal_code: selectedArea?.postalCode || '',
    }));
    setError('');
  };

  const validateShipping = () => {
    const required = ['full_name', 'phone', 'address_line_1'];
    for (const f of required) {
      if (!shipping[f]?.trim()) return `${t('Please fill in:')} ${t(f.replace(/_/g, ' '))}`;
    }
    if (!selectedDivision) return t('Please select a valid Division.');
    if (!selectedDistrict) return t('Please select a District for the selected Division.');
    if (!selectedPostalPlace) return t('Please select an Upazila, Thana, or City for the selected District.');
    if (!selectedPostalArea) return t('Please select an Area / Post Office for the selected Upazila, Thana, or City.');
    if (!/^01[3-9]\d{8}$/.test(shipping.phone.replace(/\s/g, ''))) {
      return t('Enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX)');
    }
    return '';
  };

  const goNext = () => {
    if (step === 0) {
      const err = validateShipping();
      if (err) { setError(err); return; }
    }
    setError('');
    setStep((s) => s + 1);
  };

  const handlePlaceOrder = async () => {
    if (!selectedCartItemIds.length || items.length !== selectedCartItemIds.length) {
      setError(t('Your selected cart items changed. Return to your cart and select products again.'));
      return;
    }

    const addressError = validateShipping();
    if (addressError) {
      setError(addressError);
      setStep(0);
      return;
    }

    // Frontend self-purchase guard (backend also enforces this)
    const ownItems = items.filter((item) => {
      const ownerId = String(item.product_id?.user_id?._id || item.product_id?.user_id || '');
      return user && ownerId && ownerId === String(user.id);
    });
    if (ownItems.length > 0) {
      setError(t('Your cart contains your own listing(s). Please remove them before placing an order.'));
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      let paymentIntentId = null;

      if (paymentMethod === 'Stripe') {
        const intentRes = await request('/api/payments/create-intent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shipping_method: selectedShippingMethod,
            cart_item_ids: selectedCartItemIds,
          }),
        });
        const intentData = await intentRes.json();
        if (!intentRes.ok || !intentData.success || !intentData.data?.paymentIntentId) {
          const error = new Error(intentData.message || 'Could not initialize Stripe payment.');
          error.status = intentRes.status;
          throw error;
        }
        paymentIntentId = intentData.data.paymentIntentId;
      }

      const result = await placeOrder(shipping, paymentMethod, {
        shipping_method: selectedShippingMethod,
        payment_intent_id: paymentIntentId,
        cart_item_ids: selectedCartItemIds,
      });

      if (!result?.success) throw new Error(result?.message || 'Could not place order.');
      navigate(`/order-success/${result.data._id}`, { state: { order: result.data } });
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Something went wrong.');
      if (e.response?.status === 409 || e.status === 409) {
        refresh().catch((refreshError) => {
          console.error('Unable to refresh cart after stock validation:', refreshError);
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    const hasCartItems = (cart.items || []).length > 0;
    return (
      <div className="ck-shell">
        <nav className="ck-nav">
          <Link className="ck-brand" to="/">◆ ReSellia</Link>
        </nav>
        <div className="ck-empty">
          <h2>{t(hasCartItems ? 'No products selected for checkout' : 'Your cart is empty')}</h2>
          <p>{t(hasCartItems ? 'Select products in your cart before checking out.' : 'Add some products before checking out.')}</p>
          {hasCartItems ? (
            <Link
              to="/cart"
              state={{ selectedShippingMethod, selectedCartItemIds }}
              className="ck-btn-gold"
            >
              {t('Back to Cart')}
            </Link>
          ) : (
            <Link to="/buyer/browse" className="ck-btn-gold">{t('Browse Products')}</Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ck-shell">
      {/* Nav */}
      <nav className="ck-nav">
        <Link className="ck-brand" to="/">◆ ReSellia</Link>
        <Link
          to="/cart"
          state={{ selectedShippingMethod, selectedCartItemIds }}
          className="ck-nav-back"
        >
          ← {t('Back to Cart')}
        </Link>
      </nav>

      {/* Progress stepper */}
      <div className="ck-stepper-wrap">
        <div className="ck-stepper">
          {STEPS.map((s, i) => (
            <div key={s} className={`ck-step${i < step ? ' ck-step--done' : i === step ? ' ck-step--active' : ''}`}>
              <div className="ck-step-circle">
                {i < step ? '✓' : i + 1}
              </div>
              <span className="ck-step-label">{t(s)}</span>
              {i < STEPS.length - 1 && <div className="ck-step-line" />}
            </div>
          ))}
        </div>
      </div>

      <div className="ck-body">
        <div className={`ck-layout${step !== 0 ? ' ck-layout--single' : ''}`}>
          {/* Main panel */}
          <div className="ck-panel">
            {/* ── Step 0: Shipping ── */}
            {step === 0 && (
              <div className="ck-card">
                <div className="ck-card-hd">
                  <h2>📦 {t('Shipping Information')}</h2>
                  <p>{t('Where should we deliver your order?')}</p>
                </div>
                <div className="ck-form-grid">
                  <label className="ck-field ck-field--half">
                    <span>{t('Full Name')} *</span>
                    <input value={shipping.full_name} onChange={upd('full_name')} placeholder={t('Rafiq Ahmed')} maxLength={100} />
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('Phone')} *</span>
                    <input value={shipping.phone} onChange={upd('phone')} placeholder="017XXXXXXXX" type="tel" maxLength={20} />
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('Division')} *</span>
                    <select value={shipping.state} onChange={handleDivisionChange}>
                      <option value="">{t('Select Division')}</option>
                      {BD_DIVISIONS.map((division) => <option key={division.name} value={division.name}>{t(division.name)}</option>)}
                    </select>
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('District')} *</span>
                    <select value={shipping.district} onChange={handleDistrictChange} disabled={!selectedDivision}>
                      <option value="">{t('Select District')}</option>
                      {districts.map((district) => <option key={district.name} value={district.name}>{t(district.name)}</option>)}
                    </select>
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('Upazila / Thana / City')} *</span>
                    <select
                      value={shipping.city}
                      onChange={handlePlaceChange}
                      disabled={!selectedDistrict}
                    >
                      <option value="">{t('Select Upazila / Thana / City')}</option>
                      {postalPlaces.map((place) => <option key={place.name} value={place.name}>{t(place.name)}</option>)}
                    </select>
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('Area / Post Office')} *</span>
                    <select
                      value={selectedPostalAreaIndex < 0 ? '' : String(selectedPostalAreaIndex)}
                      onChange={handlePostalAreaChange}
                      disabled={!selectedPostalPlace}
                    >
                      <option value="">{t('Select Area / Post Office')}</option>
                      {postalAreas.map((area, index) => (
                        <option key={`${area.name}-${area.postalCode}-${index}`} value={String(index)}>
                          {t(area.name)} ({area.postalCode})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ck-field">
                    <span>{t('Address Line 1')} *</span>
                    <input value={shipping.address_line_1} onChange={upd('address_line_1')} placeholder={t('House no, Road, Area')} maxLength={250} />
                  </label>
                  <label className="ck-field">
                    <span>{t('Address Line 2')} <small>({t('optional')})</small></span>
                    <input value={shipping.address_line_2} onChange={upd('address_line_2')} placeholder={t('Apartment, Suite, etc.')} maxLength={250} />
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('Postal Code')} *</span>
                    <input value={shipping.postal_code} placeholder="----" readOnly />
                  </label>
                  <label className="ck-field ck-field--half">
                    <span>{t('Country')}</span>
                    <input value={shipping.country} readOnly />
                  </label>
                </div>
                {error && <div className="ck-error">{t(error)}</div>}
                <div className="ck-actions">
                  <button type="button" className="ck-btn-gold" onClick={goNext}>
                    {t('Continue to Payment')} →
                  </button>
                </div>
              </div>
            )}

            {/* ── Step 1: Payment ── */}
            {step === 1 && (
              <div className="ck-card">
                <div className="ck-card-hd">
                  <h2>💳 {t('Payment Method')}</h2>
                  <p>{t("Choose how you'd like to pay")}</p>
                </div>
                <div className="ck-payment-list">
                  {PAYMENT_METHODS.map((pm) => (
                    <div key={pm.id} style={{ marginBottom: '10px' }}>
                      <button
                        type="button"
                        className={`ck-payment-option${paymentMethod === pm.id ? ' ck-payment-option--selected' : ''}`}
                        onClick={() => { setPaymentMethod(pm.id); setError(''); }}
                        style={{ width: '100%', cursor: 'pointer' }}
                      >
                        <span className="ck-pm-icon">{pm.icon}</span>
                        <div className="ck-pm-body">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <strong>{t(pm.label)}</strong>
                            {pm.isStripe && (
                              <span style={{ fontSize: '10px', background: 'rgba(200, 149, 63, 0.2)', color: '#f2d49a', border: '1px solid #c8953f', padding: '1px 6px', borderRadius: '4px', fontWeight: '700' }}>
                                {t('Test Sandbox')}
                              </span>
                            )}
                          </div>
                          <small>{t(pm.desc)}</small>
                        </div>
                        <div className="ck-pm-radio">
                          {paymentMethod === pm.id && <div className="ck-pm-dot" />}
                        </div>
                      </button>

                      {paymentMethod === pm.id && pm.isStripe && (
                        <div style={{ background: 'rgba(200, 149, 63, 0.08)', border: '1px solid #c8953f', borderRadius: '10px', padding: '14px', marginTop: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                            <span style={{ fontSize: '12px', fontWeight: '700', color: '#f2d49a' }}>💳 Stripe Sandbox Test Mode Card</span>
                            <span style={{ fontSize: '10px', background: '#c8953f', color: '#07090d', padding: '2px 6px', borderRadius: '4px', fontWeight: '700' }}>TEST MODE</span>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '8px' }}>
                            <div>
                              <label style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)', display: 'block', marginBottom: '2px' }}>TEST CARD NUMBER</label>
                              <input type="text" readOnly value="4242 •••• •••• 4242" style={{ width: '100%', background: '#07090d', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '6px 8px', borderRadius: '6px', fontSize: '12px', fontFamily: 'monospace' }} />
                            </div>
                            <div>
                              <label style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)', display: 'block', marginBottom: '2px' }}>EXPIRY</label>
                              <input type="text" readOnly value="12 / 34" style={{ width: '100%', background: '#07090d', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '6px 8px', borderRadius: '6px', fontSize: '12px', textAlign: 'center' }} />
                            </div>
                            <div>
                              <label style={{ fontSize: '10px', color: 'rgba(255,255,255,0.7)', display: 'block', marginBottom: '2px' }}>CVC</label>
                              <input type="text" readOnly value="123" style={{ width: '100%', background: '#07090d', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '6px 8px', borderRadius: '6px', fontSize: '12px', textAlign: 'center' }} />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {error && <div className="ck-error">{t(error)}</div>}
                <div className="ck-actions ck-actions--row">
                  <button type="button" className="ck-btn-ghost" onClick={() => { setError(''); setStep(0); }}>
                    ← {t('Back')}
                  </button>
                  <button type="button" className="ck-btn-gold" onClick={goNext}>
                    {t('Review Order')} →
                  </button>
                </div>
              </div>
            )}

            {/* ── Step 2: Review ── */}
            {step === 2 && (
              <div className="ck-card">
                <div className="ck-card-hd">
                  <h2>✅ {t('Review Your Order')}</h2>
                  <p>{t('Make sure everything looks good before placing')}</p>
                </div>

                {/* Shipping summary */}
                <div className="ck-review-block">
                  <div className="ck-review-block-hd">
                    <span>📦 {t('Shipping to')}</span>
                    <button type="button" className="ck-edit-btn" onClick={() => setStep(0)}>{t('Edit')}</button>
                  </div>
                  <div className="ck-review-addr">
                    <strong>{shipping.full_name}</strong>
                    <span>{shipping.phone}</span>
                    <span>{shipping.address_line_1}{shipping.address_line_2 ? `, ${shipping.address_line_2}` : ''}</span>
                    <span>{[shipping.city, shipping.postal_area, shipping.district, shipping.state, shipping.postal_code].filter(Boolean).join(', ')}, {shipping.country}</span>
                  </div>
                </div>

                {/* Payment summary */}
                <div className="ck-review-block">
                  <div className="ck-review-block-hd">
                    <span>💳 {t('Payment')}</span>
                    <button type="button" className="ck-edit-btn" onClick={() => setStep(1)}>{t('Edit')}</button>
                  </div>
                  <div className="ck-review-payment" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div>
                      {PAYMENT_METHODS.find((pm) => pm.id === paymentMethod)?.icon} {paymentMethod}
                      {paymentMethod === 'Stripe' && <span style={{ marginLeft: '8px', fontSize: '11px', background: '#c8953f', color: '#07090d', padding: '1px 6px', borderRadius: '4px', fontWeight: '700' }}>Test Mode</span>}
                    </div>
                    {paymentMethod === 'Stripe' && (
                      <small style={{ color: '#f2d49a', fontSize: '11px' }}>
                        Verified via Stripe Sandbox Webhook (Test Card: 4242 •••• •••• 4242)
                      </small>
                    )}
                  </div>
                </div>

                {/* Items */}
                <div className="ck-review-block">
                  <div className="ck-review-block-hd"><span>🛍 {t('Items')} ({items.length})</span></div>
                  <div className="ck-review-items">
                    {items.map((item) => {
                      const d = getProductDisplayFields(item.product_id || {});
                      const qty = item.quantity || 1;
                      return (
                        <div key={item._id} className="ck-review-item">
                          <img
                            src={d.coverImage}
                            alt={d.title}
                            onError={(e) => { e.currentTarget.src = PRODUCT_IMAGE_PLACEHOLDER; }}
                          />
                          <div className="ck-review-item-info">
                            <span className="ck-review-item-name">{d.title}</span>
                              <span className="ck-review-item-meta">{fmt(d.effectivePrice)}</span>
                          </div>
                          <strong className="ck-review-item-total">{fmt((d.effectivePrice || 0) * qty)}</strong>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {error && <div className="ck-error">{t(error)}</div>}
                <div className="ck-actions ck-actions--row">
                  <button type="button" className="ck-btn-ghost" onClick={() => { setError(''); setStep(1); }}>
                    ← {t('Back')}
                  </button>
                  <button
                    type="button"
                    className="ck-btn-place"
                    disabled={submitting}
                    onClick={handlePlaceOrder}
                  >
                    {submitting ? (
                      <span className="ck-spinner">{t('Placing Order…')}</span>
                    ) : (
                      <>🎉 {t('Place Order')}</>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Order Summary (ONLY on Step 0: Shipping step) */}
          {step === 0 && (
            <aside className="ck-summary">
              <h3 className="ck-summary-title">{t('Order Summary')}</h3>
              <div className="ck-summary-items">
                {items.slice(0, 3).map((item) => {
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
                        <span className="ck-summary-item-price">{fmt((d.effectivePrice || 0) * qty)}</span>
                      </div>
                    </div>
                  );
                })}
                {items.length > 3 && (
                  <p className="ck-summary-more">+{items.length - 3} {t('more item')}{items.length - 3 !== 1 ? t('s') : ''}</p>
                )}
              </div>
              {/* Shipping Method Selection */}
              <div className="ck-shipping-selector" style={{ margin: '14px 0', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px', color: 'rgba(255,255,255,0.85)' }}>
                  {t('Shipping Method')}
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
                      <span>📦 {t('Standard Shipping')}</span>
                    </div>
                    <strong style={{ color: isFreeShipping ? '#10b981' : '#c8953f' }}>
                      {isFreeShipping ? t('FREE') : fmt(adminSettings.domesticRate * (sellerCount || 1))}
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
                      <span>⚡ {t('Express Delivery')}</span>
                    </div>
                    <strong style={{ color: isFreeShipping ? '#10b981' : '#c8953f' }}>
                      {isFreeShipping ? t('FREE') : fmt(adminSettings.expressRate * (sellerCount || 1))}
                    </strong>
                  </label>
                </div>
              </div>

              <div className="ck-summary-rows">
                <div className="ck-summary-row">
                  <span>{t('Subtotal')}</span>
                  <span>{fmt(subtotal)}</span>
                </div>
                <div className="ck-summary-row">
                  <span>{t('Shipping')} ({sellerCount > 1 ? `${sellerCount} ${t('seller shipments')}` : (selectedShippingMethod === 'express' ? t('Express') : t('Standard'))})</span>
                  <span style={{ color: isFreeShipping ? '#10b981' : 'inherit' }}>
                    {isFreeShipping ? `${t('FREE')} (৳0)` : fmt(currentShippingCharge)}
                  </span>
                </div>
                {adminSettings.taxEnabled && taxFee > 0 && (
                  <div className="ck-summary-row">
                    <span>{t('Tax')} ({adminSettings.defaultTaxRate}%)</span>
                    <span>{fmt(taxFee)}</span>
                  </div>
                )}
                <div className="ck-summary-row ck-summary-row--total">
                  <strong>{t('Total')}</strong>
                  <strong className="ck-total">{fmt(total)}</strong>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
