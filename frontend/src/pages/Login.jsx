import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { API_BASE_URL } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import './Auth.css';
import './Home.css';

export default function Login() {
  const { login, verifyLoginOtp, resendLoginOtp, setUserData } = useAuth();
  const navigate = useNavigate();
  const { t } = useLocalization();

  const [form, setForm] = useState({ email: '', password: '' });
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [isOtpChallenge, setIsOtpChallenge] = useState(false);
  const [challengeToken, setChallengeToken] = useState('');

  // Check for OAuth token or 2FA challenge token in URL on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const challengeFromUrl = params.get('challengeToken');
    const appealToken = params.get('appealToken');
    const token = params.get('token');

    if (appealToken) {
      sessionStorage.setItem('resellia_seller_appeal_token', appealToken);
      window.history.replaceState({}, '', '/login');
      navigate('/seller-appeal');
      return;
    }

    if (challengeFromUrl) {
      sessionStorage.setItem('resellia_2fa_challenge_token', challengeFromUrl);
      setChallengeToken(challengeFromUrl);
      setIsOtpChallenge(true);
      window.history.replaceState({}, '', '/login');
      return;
    }

    const savedChallengeToken = sessionStorage.getItem('resellia_2fa_challenge_token');
    if (savedChallengeToken) {
      setChallengeToken(savedChallengeToken);
      setIsOtpChallenge(true);
      return;
    }

    if (token) {
      sessionStorage.removeItem('resellia_seller_appeal_token');
      localStorage.setItem('resellia_token', token);
      api.get('/api/auth/me')
        .then(res => {
          const userData = res.data.user;
          localStorage.setItem('resellia_user', JSON.stringify(userData));
          if (setUserData) {
            setUserData(userData, token);
          }
          navigate('/dashboard');
        })
        .catch(err => {
          console.error('Failed to fetch user:', err);
          localStorage.removeItem('resellia_token');
          navigate('/login');
        });
      window.history.replaceState({}, '', '/login');
    }
  }, [navigate, setUserData]);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const result = await login(form.email, form.password);
      if (result?.requiresOtp || result?.requiresPin) {
        const nextChallengeToken = result.challengeToken || '';
        if (nextChallengeToken) {
          sessionStorage.setItem('resellia_2fa_challenge_token', nextChallengeToken);
          setChallengeToken(nextChallengeToken);
        }
        setIsOtpChallenge(true);
        setError('');
        setSuccessMsg(result.message || 'Verification code sent to your email address.');
        return;
      }

      if (result?.appealOnly && result.appealToken) {
        sessionStorage.setItem('resellia_seller_appeal_token', result.appealToken);
        navigate('/seller-appeal');
        return;
      }

      sessionStorage.removeItem('resellia_seller_appeal_token');
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!challengeToken) {
      setError('Your verification session expired. Please log in again.');
      setIsOtpChallenge(false);
      sessionStorage.removeItem('resellia_2fa_challenge_token');
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }

    setLoading(true);
    try {
      const result = await verifyLoginOtp(challengeToken, otp);
      sessionStorage.removeItem('resellia_2fa_challenge_token');
      setChallengeToken('');
      setOtp('');
      setIsOtpChallenge(false);
      if (result?.appealOnly && result.appealToken) {
        sessionStorage.setItem('resellia_seller_appeal_token', result.appealToken);
        navigate('/seller-appeal');
        return;
      }
      sessionStorage.removeItem('resellia_seller_appeal_token');
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (!challengeToken || resendLoading) return;
    setError('');
    setSuccessMsg('');
    setResendLoading(true);
    try {
      const res = await resendLoginOtp(challengeToken);
      setSuccessMsg(res?.message || 'A new verification code was sent to your email.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resend verification code. Please try again.');
    } finally {
      setResendLoading(false);
    }
  };

  const handleBackToLogin = () => {
    sessionStorage.removeItem('resellia_2fa_challenge_token');
    setChallengeToken('');
    setOtp('');
    setIsOtpChallenge(false);
    setError('');
    setSuccessMsg('');
  };

  const handleSocialLogin = (provider) => {
    window.location.href = `${API_BASE_URL}/api/auth/${provider}`;
  };

  return (
    <div className="auth-page">
      {/* ── Navbar ── */}
      <nav className="home-nav">
        <div className="home-nav-left">
          <Link to="/" className="home-logo" style={{ textDecoration: 'none' }}>
            <AuthLogoIcon />
            <span>ReSellia</span>
          </Link>
        </div>
        <div className="home-nav-right">
          <button className="btn-home" onClick={() => navigate('/')}>{t('Home')}</button>
          <button className="btn-login" onClick={() => navigate('/login')}>{t('Login')}</button>
          <button className="btn-signup" onClick={() => navigate('/register')}>{t('Sign Up')}</button>
        </div>
      </nav>

      {/* ── Auth Content ── */}
      <div className="auth-wrapper login-layout">
        <div className="auth-panel">
          <div className="auth-card">
            <h2 className="auth-title">{isOtpChallenge ? t('Two-Factor Verification') : t('Welcome Back')}</h2>
            <p className="auth-subtitle">
              {isOtpChallenge
                ? t('Enter the 6-digit code sent to your registered email address')
                : t('Login to continue to your account')}
            </p>

            {error && <div className="auth-error">{error}</div>}
            {successMsg && <div className="auth-success" style={{ color: '#2e7d32', backgroundColor: '#e8f5e9', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px', textAlign: 'center' }}>{successMsg}</div>}

            {isOtpChallenge ? (
              <form onSubmit={handleVerifyOtp} className="auth-form">
                <div className="form-group">
                  <label htmlFor="otp">{t('Verification Code')}</label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <EmailIcon />
                    </span>
                    <input
                      id="otp"
                      name="otp"
                      type="text"
                      inputMode="numeric"
                      maxLength="6"
                      placeholder={t('Enter 6-digit OTP code')}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      autoComplete="one-time-code"
                      autoFocus
                    />
                  </div>
                </div>

                <div className="auth-form-meta">
                  <button
                    type="button"
                    className="forgot-link"
                    onClick={handleResendCode}
                    disabled={resendLoading}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                  >
                    {resendLoading ? t('Sending...') : t("Didn't receive code? Resend")}
                  </button>
                  <button
                    type="button"
                    className="forgot-link"
                    onClick={handleBackToLogin}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                  >
                    {t('Back to login')}
                  </button>
                </div>

                <button type="submit" className="auth-btn" disabled={loading}>
                  {loading ? <span className="spinner" /> : t('Verify & Login')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="auth-form">
                <div className="form-group">
                  <label htmlFor="email">{t('Email')}</label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <EmailIcon />
                    </span>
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
                  <label htmlFor="password">{t('Password')}</label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <LockIcon />
                    </span>
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={t('Enter your password')}
                      value={form.password}
                      onChange={handleChange}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="toggle-password"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label="Toggle password"
                    >
                      {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                    </button>
                  </div>
                </div>

                <div className="auth-form-meta">
                  <label className="remember-row" htmlFor="rememberMe">
                    <input id="rememberMe" type="checkbox" name="rememberMe" />
                    <span>{t('Remember me')}</span>
                  </label>
                  <Link to="/forgot-password" className="forgot-link">
                    {t('Forgot Password?')}
                  </Link>
                </div>

                <button type="submit" className="auth-btn" disabled={loading}>
                  {loading ? <span className="spinner" /> : t('Login')}
                </button>
              </form>
            )}

            {!isOtpChallenge && (
              <>
                <div className="auth-divider">
                  <span>{t('Or continue with')}</span>
                </div>

                <div className="social-login-buttons">
                  <button type="button" className="social-btn google-btn" onClick={() => handleSocialLogin('google')} title="Sign in with Google">
                    <GoogleIcon />
                  </button>
                  <button type="button" className="social-btn facebook-btn" onClick={() => handleSocialLogin('facebook')} title="Sign in with Facebook">
                    <FacebookIcon />
                  </button>
                  <button type="button" className="social-btn github-btn" onClick={() => handleSocialLogin('github')} title="Sign in with GitHub">
                    <GithubIcon />
                  </button>
                </div>
              </>
            )}

            <p className="auth-switch">
              {t("Don't have an account?")}{' '}
              <Link to="/register">{t('Register')}</Link>
            </p>
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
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

/* ─── Inline SVG Icons ─── */
function AuthLogoIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 30,10 30,22 16,30 2,22 2,10" fill="url(#grad-login)" />
      <defs>
        <linearGradient id="grad-login" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f2d49a" />
          <stop offset="100%" stopColor="#9a6b2c" />
        </linearGradient>
      </defs>
      <polygon points="16,8 24,13 24,21 16,26 8,21 8,13" fill="rgba(255,255,255,0.25)" />
    </svg>
  );
}
function ShieldIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}
function LockBadgeIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}
function StarIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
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
function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" fill="#fff" stroke="currentColor" strokeWidth="0.5"/>
      <path d="M18.1825 11.2577C18.1825 10.4919 18.1145 9.74667 17.9645 9.02337H12V13.3394H15.4832C15.3315 14.4402 14.7231 15.3881 13.7969 16.0134V18.4596H15.8968C17.5193 17.0181 18.1825 14.9199 18.1825 11.2577Z" fill="#4285F4"/>
      <path d="M12 20.9956C15.1698 20.9956 17.8156 20.0836 19.5871 18.4596L17.4872 16.0134C16.5504 16.6954 15.3035 17.1273 14 17.1273C11.3926 17.1273 9.19625 15.4059 8.40547 13.0736H6.2296V15.5859C7.95326 18.7558 9.89249 20.9956 12 20.9956Z" fill="#34A853"/>
      <path d="M8.40547 13.0736C8.20156 12.3924 8.08347 11.6736 8.08347 10.9956C8.08347 10.3175 8.20156 9.59878 8.40547 8.91758V6.40535H6.2296C5.50253 7.86252 5.09961 9.51841 5.09961 11.4915C5.09961 13.4644 5.50253 15.1203 6.2296 16.5775L8.40547 13.0736Z" fill="#FBBC04"/>
      <path d="M12 6.86885C13.5309 6.86885 14.9205 7.38399 15.9869 8.40024L17.6564 6.73087C15.8149 5.12391 13.3706 4 12 4C9.89249 4 7.95326 6.23975 6.2296 9.40968L8.40547 11.9219C9.19625 9.58944 11.3926 6.86885 12 6.86885Z" fill="#EA4335"/>
    </svg>
  );
}
function FacebookIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" fill="#fff" stroke="currentColor" strokeWidth="0.5"/>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm3.7 10h-2.6v8.4h-3.5v-8.4H8v-3h1.6v-2c0-1.3.3-3.3 3.3-3.3h2.6v3h-1.9c-.3 0-.5.15-.5.5v1.8h2.4l-.4 3z" fill="#1877F2"/>
    </svg>
  );
}
function GithubIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" fill="#fff" stroke="currentColor" strokeWidth="0.5"/>
      <path d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.868-.013-1.703-2.782.603-3.369-1.343-3.369-1.343-.454-1.156-1.11-1.463-1.11-1.463-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.547 2.914 1.181.092-.916.349-1.546.636-1.903-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.137 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z" fill="#000"/>
    </svg>
  );
}
