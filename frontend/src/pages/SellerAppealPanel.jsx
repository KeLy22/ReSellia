import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { request } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';

const fieldStyle = {
  width: '100%',
  boxSizing: 'border-box',
  border: '1px solid #3b3428',
  borderRadius: '8px',
  background: '#11151d',
  color: '#f8fafc',
  padding: '11px 12px',
};

export default function SellerAppealPanel({ standalone = false }) {
  const { t } = useLocalization();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [appeals, setAppeals] = useState([]);
  const [seller, setSeller] = useState(null);
  const [reason, setReason] = useState('incorrect_decision');
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const getToken = () => (
    sessionStorage.getItem('resellia_seller_appeal_token')
    || localStorage.getItem('resellia_token')
  );

  const loadAppeals = async () => {
    const token = getToken();
    if (!token) {
      setError(t('appealLoginRequired') || 'Log in with the blocked seller account to submit or view an appeal.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await request('/api/review-cases/seller-appeals/mine', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      if (response.status === 403 && !sessionStorage.getItem('resellia_seller_appeal_token')) {
        logout();
        navigate('/login');
        return;
      }
      if (!response.ok) throw new Error(payload.message || 'Unable to load seller appeals.');
      setAppeals(payload.data?.appeals || []);
      setSeller(payload.data?.seller || null);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load seller appeals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAppeals();
  }, []);

  const submitAppeal = async (event) => {
    event.preventDefault();
    if (explanation.trim().length < 20) {
      setError(t('appealExplanationMin') || 'Please provide at least 20 characters of explanation.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const token = getToken();
      const response = await request('/api/review-cases/seller-appeals', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, explanation }),
      });
      const payload = await response.json();
      if (response.status === 403 && !sessionStorage.getItem('resellia_seller_appeal_token')) {
        logout();
        navigate('/login');
        return;
      }
      if (!response.ok) throw new Error(payload.message || 'Unable to submit the appeal.');
      setExplanation('');
      setNotice(payload.message || 'Your appeal was submitted for admin review.');
      await loadAppeals();
    } catch (submitError) {
      setError(submitError.message || 'Unable to submit the appeal.');
    } finally {
      setSaving(false);
    }
  };

  const pendingAppealExists = appeals.some((appeal) => appeal.status === 'pending');
  const cardStyle = {
    background: '#11151d',
    border: '1px solid #282a32',
    borderRadius: '12px',
    padding: '18px',
    marginTop: '14px',
  };

  return (
    <section style={{
      maxWidth: standalone ? '780px' : '100%',
      margin: standalone ? '6vh auto' : 0,
      padding: standalone ? '28px' : '0',
      color: '#f8fafc',
      background: standalone ? '#0d1118' : 'transparent',
      border: standalone ? '1px solid #29251e' : 'none',
      borderRadius: '16px',
    }}>
      <header style={{ marginBottom: '20px' }}>
        <h2 style={{ color: '#e5c158', margin: '0 0 8px' }}>{t('sellerAppeals') || 'Seller Appeals'}</h2>
        <p style={{ color: '#a7b0bf', margin: 0 }}>
          {t('sellerAppealDescription') || 'Explain why you believe your seller account block should be reviewed. An admin makes the final decision.'}
        </p>
      </header>

      {error && <p role="alert" style={{ color: '#fca5a5' }}>{error}</p>}
      {notice && <p role="status" style={{ color: '#86efac' }}>{notice}</p>}
      {loading ? (
        <p>{t('loading') || 'Loading...'}</p>
      ) : (
        <>
          {seller?.isBlocked ? (
            <div style={cardStyle}>
              <strong>{t('currentBlock') || 'Current account block'}</strong>
              <p style={{ color: '#cbd5e1', marginBottom: 0 }}>
                {seller.blockReason || (t('noBlockReasonProvided') || 'No block reason was provided.')}
                {seller.blockedAt ? ` · ${new Date(seller.blockedAt).toLocaleString()}` : ''}
              </p>
            </div>
          ) : standalone && appeals.some((appeal) => appeal.status === 'approved') ? (
            <p style={{ color: '#86efac' }}>
              {t('appealApprovedLoginAgain') || 'Your appeal was approved. Please log in again to access your seller account.'}
            </p>
          ) : null}

          {seller?.isBlocked && !pendingAppealExists && (
            <form onSubmit={submitAppeal} style={{ ...cardStyle, display: 'grid', gap: '14px' }}>
              <label>
                <span style={{ display: 'block', marginBottom: '7px' }}>{t('appealReason') || 'Appeal reason'}</span>
                <select value={reason} onChange={(event) => setReason(event.target.value)} style={fieldStyle}>
                  <option value="incorrect_decision">{t('incorrectDecision') || 'Incorrect blocking decision'}</option>
                  <option value="review_dispute">{t('reviewDispute') || 'Disputed review-related block'}</option>
                  <option value="account_misunderstanding">{t('accountMisunderstanding') || 'Account misunderstanding'}</option>
                  <option value="other">{t('other') || 'Other'}</option>
                </select>
              </label>
              <label>
                <span style={{ display: 'block', marginBottom: '7px' }}>{t('appealExplanation') || 'Your explanation'}</span>
                <textarea
                  required
                  minLength={20}
                  maxLength={2000}
                  rows={5}
                  value={explanation}
                  onChange={(event) => setExplanation(event.target.value)}
                  placeholder={t('appealExplanationPlaceholder') || 'Explain the circumstances and include relevant details.'}
                  style={{ ...fieldStyle, resize: 'vertical' }}
                />
                <small style={{ color: '#94a3b8' }}>{explanation.length}/2000</small>
              </label>
              <button
                type="submit"
                disabled={saving}
                style={{ justifySelf: 'start', border: 0, borderRadius: '8px', padding: '11px 18px', background: '#c8953f', color: '#15120d', fontWeight: 700, cursor: 'pointer' }}
              >
                {saving ? (t('submitting') || 'Submitting...') : (t('submitAppeal') || 'Submit Appeal')}
              </button>
            </form>
          )}

          {pendingAppealExists && (
            <p style={{ color: '#fbbf24' }}>
              {t('pendingAppealMessage') || 'Your appeal is awaiting admin review. You can submit another appeal after this one is decided.'}
            </p>
          )}

          <div style={{ marginTop: '24px' }}>
            <h3>{t('appealHistory') || 'Appeal History'}</h3>
            {appeals.length === 0 ? (
              <p style={{ color: '#94a3b8' }}>{t('noAppealsYet') || 'You have not submitted an appeal.'}</p>
            ) : appeals.map((appeal) => (
              <article key={appeal._id} style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <strong>{t(`appealStatus_${appeal.status}`) || appeal.status}</strong>
                  <span style={{ color: '#94a3b8' }}>{new Date(appeal.createdAt).toLocaleString()}</span>
                </div>
                <p style={{ color: '#cbd5e1' }}>{appeal.explanation}</p>
                {appeal.admin_decision && (
                  <p style={{ borderTop: '1px solid #292a31', paddingTop: '12px', marginBottom: 0 }}>
                    <strong>{t('adminDecision') || 'Admin decision'}: </strong>{appeal.admin_decision}
                  </p>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
