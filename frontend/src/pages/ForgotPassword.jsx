import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useLocalization } from '../context/LocalizationContext';
import './Auth.css';

export default function ForgotPassword() {
  const { t } = useLocalization();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const response = await api.post('/api/auth/forgot-password', { email });
      setMessage(response.data.message || 'If an account exists, a reset link has been sent.');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to send reset link. Check the backend SMTP settings.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper login-layout">
      <div className="auth-panel">
        <div className="auth-card">
          <h2 className="auth-title">{t('Forgot Password')}</h2>
          <p className="auth-subtitle">{t('We will email you a link to create a new password.')}</p>

          {error && <div className="auth-error">{error}</div>}
          {message && <div className="auth-error" style={{ background: 'rgba(40,167,69,0.15)', color: '#1f6f3f' }}>{message}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label htmlFor="email">{t('Email')}</label>
              <div className="input-wrapper">
                <span className="input-icon"><EmailIcon /></span>
                <input
                  id="email"
                  type="email"
                  placeholder={t('Enter your email')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <button type="submit" className="auth-btn" disabled={loading}>
              {loading ? <span className="spinner" /> : t('Send Reset Link')}
            </button>
          </form>

          <p className="auth-switch">
            {t('Remembered your password?')} <Link to="/login">{t('Sign In')}</Link>
          </p>
        </div>

        <p className="auth-copyright">© 2026 ReSellia. {t('All rights reserved.')}</p>
      </div>
    </div>
  );
}

function LogoIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 30,10 30,22 16,30 2,22 2,10" fill="url(#grad3)" />
      <defs>
        <linearGradient id="grad3" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f2d49a" />
          <stop offset="100%" stopColor="#9a6b2c" />
        </linearGradient>
      </defs>
      <polygon points="16,8 24,13 24,21 16,26 8,21 8,13" fill="rgba(255,255,255,0.25)" />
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