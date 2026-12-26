import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import './Auth.css';
import './Home.css';

export default function Register() {
  const { register, verifyRegistration } = useAuth();
  const navigate = useNavigate();
  const { t } = useLocalization();

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
  const [otp, setOtp] = useState('');
  const [verificationId, setVerificationId] = useState(() => localStorage.getItem('resellia_registration_verification_id') || '');
  const [step, setStep] = useState(() => (localStorage.getItem('resellia_registration_verification_id') ? 'otp' : 'details'));
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const resetToDetails = () => {
    localStorage.removeItem('resellia_registration_verification_id');
    setStep('details');
    setVerificationId('');
    setOtp('');
    setMessage('');
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (step === 'otp') {
      if (!verificationId) {
        return setError('Verification session expired. Please register again.');
      }
      if (!/^[0-9]{6}$/.test(otp)) {
        return setError('Please enter the 6-digit OTP sent to your email.');
      }

      setLoading(true);
      try {
        await verifyRegistration(verificationId, otp);
        localStorage.removeItem('resellia_registration_verification_id');
        navigate('/dashboard');
      } catch (err) {
        setError(
          err.response?.data?.errors?.[0]?.msg
          || err.response?.data?.message
          || 'OTP verification failed. Please try again.'
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (form.password !== form.confirmPassword) {
      return setError('Passwords do not match.');
    }
    if (form.password.length < 6) {
      return setError('Password must be at least 6 characters.');
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).{6,}$/;
    if (!passwordRegex.test(form.password)) {
      return setError('Password must contain uppercase, lowercase, number, and special character.');
    }

    if (!/^01\d{9}$/.test(form.phone)) {
      return setError('Phone number must be exactly 11 digits and start with 01.');
    }

    setLoading(true);
    try {
      const response = await register(form.name, form.email, form.phone, form.password);
      setVerificationId(response.verificationId);
      localStorage.setItem('resellia_registration_verification_id', response.verificationId);
      setStep('otp');
      setMessage(response.message || 'Verification code sent to your email address.');
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.msg
        || err.response?.data?.message
        || 'Registration failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <nav className="home-nav">
        <div className="home-nav-left">
          <Link to="/" className="home-logo" style={{ textDecoration: 'none' }}>
            <RegLogoIcon />
            <span>ReSellia</span>
          </Link>
        </div>
        <div className="home-nav-right">
          <button className="btn-home" onClick={() => navigate('/')}>{t('Home')}</button>
          <button className="btn-login" onClick={() => navigate('/login')}>{t('Login')}</button>
          <button className="btn-signup" onClick={() => navigate('/register')}>{t('Sign Up')}</button>
        </div>
      </nav>

      <div className="auth-wrapper login-layout">
        <div className="auth-panel">
          <div className="auth-card">
            <div className="card-logo">
              <RegLogoIcon />
              <span>ReSellia</span>
            </div>

            <h2 className="auth-title">{t('Create Account')}</h2>
            <p className="auth-subtitle">
              {step === 'otp'
                ? t('Enter the OTP sent to your email to finish registration.')
                : t('Join the jewelry resale marketplace today.')}
            </p>

            {error && <div className="auth-error">{error}</div>}
            {message && <div className="auth-error" style={{ background: 'rgba(40,167,69,0.15)', color: '#1f6f3f' }}>{message}</div>}

            <form onSubmit={handleSubmit} className="auth-form">
              {step === 'details' ? (
                <>
                  <div className="form-group">
                    <label htmlFor="name">{t('Full Name')}</label>
                    <div className="input-wrapper">
                      <span className="input-icon"><UserIcon /></span>
                      <input
                        id="name"
                        name="name"
                        type="text"
                        placeholder={t('Enter your full name')}
                        value={form.name}
                        onChange={handleChange}
                        required
                        autoComplete="name"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="email">{t('Email')}</label>
                    <div className="input-wrapper">
                      <span className="input-icon"><EmailIcon /></span>
                      <input
                        id="email"
                        name="email"
                        type="email"
                        placeholder={t('Enter your email')}
                        value={form.email}
                        onChange={handleChange}
                        required
                        autoComplete="email"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="phone">{t('Phone Number')}</label>
                    <div className="input-wrapper">
                      <span className="input-icon"><PhoneIcon /></span>
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        placeholder="01XXXXXXXXX"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 11) })}
                        required
                        pattern="01[0-9]{9}"
                        title={t('Enter an 11-digit phone number starting with 01')}
                        autoComplete="tel"
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="password">{t('Password')}</label>
                    <div className="input-wrapper">
                      <span className="input-icon"><LockIcon /></span>
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder={t('Minimum 6 characters')}
                        value={form.password}
                        onChange={handleChange}
                        required
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="toggle-password"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="confirmPassword">{t('Confirm Password')}</label>
                    <div className="input-wrapper">
                      <span className="input-icon"><LockIcon /></span>
                      <input
                        id="confirmPassword"
                        name="confirmPassword"
                        type={showConfirm ? 'text' : 'password'}
                        placeholder={t('Re-enter your password')}
                        value={form.confirmPassword}
                        onChange={handleChange}
                        required
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="toggle-password"
                        onClick={() => setShowConfirm(!showConfirm)}
                      >
                        {showConfirm ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="form-group">
                  <label htmlFor="otp">{t('OTP')}</label>
                  <div className="input-wrapper">
                    <span className="input-icon"><LockIcon /></span>
                    <input
                      id="otp"
                      name="otp"
                      type="text"
                      inputMode="numeric"
                      placeholder={t('Enter 6-digit OTP')}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      autoComplete="one-time-code"
                    />
                  </div>
                </div>
              )}

              <button type="submit" className="auth-btn" disabled={loading}>
                {loading ? <span className="spinner" /> : step === 'otp' ? t('Verify OTP') : t('Register')}
              </button>
            </form>

            {step === 'otp' && (
              <button
                type="button"
                className="btn-login"
                style={{ width: '100%', marginTop: '12px' }}
                onClick={resetToDetails}
              >
                {t('Edit details and request a new OTP')}
              </button>
            )}

            <p className="auth-switch">
              {t('Already have an account?')}
              <Link to="/login">{t('Sign In')}</Link>
            </p>
          </div>
        </div>
      </div>

      <footer className="home-footer">
        <div className="footer-content">
          <div className="footer-section">
            <h4>{t('About ReSellia')}</h4>
            <p>{t('A marketplace for browsing, listing, and managing pre-loved jewelry products.')}</p>
          </div>
          <div className="footer-section">
            <h4>{t('Quick Links')}</h4>
            <ul>
              <li><Link to="/contact">{t('Contact us')}</Link></li>
              <li><Link to="/terms">{t('Terms')}</Link></li>
              <li><Link to="/privacy">{t('Privacy')}</Link></li>
            </ul>
          </div>
          <div className="footer-section">
            <h4>{t('Contact')}</h4>
            <p>{t('Sylhet, Bangladesh')}</p>
            <p>+880 1700-000000</p>
            <p>support@resellia.com</p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 ReSellia. {t('All rights reserved.')}</span>
        </div>
      </footer>
    </div>
  );
}

function RegLogoIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 30,10 30,22 16,30 2,22 2,10" fill="url(#grad-reg)" />
      <defs>
        <linearGradient id="grad-reg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f2d49a" />
          <stop offset="100%" stopColor="#9a6b2c" />
        </linearGradient>
      </defs>
      <polygon points="16,8 24,13 24,21 16,26 8,21 8,13" fill="rgba(255,255,255,0.25)" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function EmailIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <polyline points="2,4 12,13 22,4" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.78.62 2.63a2 2 0 0 1-.45 2.11L8 9.73a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.85.29 1.73.5 2.63.62A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}
