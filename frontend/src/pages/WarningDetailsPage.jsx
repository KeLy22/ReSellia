import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getAssetUrl, request } from '../api/client';

const cardStyle = {
  background: '#11151d',
  border: '1px solid #302a20',
  borderRadius: '14px',
  padding: '20px',
  marginTop: '16px',
};

const reportReasonLabels = {
  false_information: 'False information',
  abusive_language: 'Abusive language',
  irrelevant_content: 'Irrelevant content',
  conflict_of_interest: 'Conflict of interest',
  other: 'Other',
};

export default function WarningDetailsPage() {
  const { notificationId } = useParams();
  const navigate = useNavigate();
  const [notification, setNotification] = useState(null);
  const [report, setReport] = useState(null);
  const [reason, setReason] = useState('false_information');
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const getToken = () => (
    sessionStorage.getItem('resellia_seller_appeal_token')
    || localStorage.getItem('resellia_token')
  );

  const loadWarning = async () => {
    const token = getToken();
    if (!token) {
      setError('Please sign in to view this warning.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const response = await request(`/api/notifications/${notificationId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Unable to load warning details.');
      setNotification(payload.data?.notification || null);
      setReport(payload.data?.report || null);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load warning details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWarning();
  }, [notificationId]);

  const submitReport = async (event) => {
    event.preventDefault();
    if (explanation.trim().length < 20) {
      setError('Please explain why you believe the review is unfair (at least 20 characters).');
      return;
    }

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const response = await request('/api/review-cases/review-reports', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${getToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          review_id: notification.warning_details.review_id,
          reason,
          explanation,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Unable to submit the review report.');
      setExplanation('');
      setNotice(payload.message || 'Your report was submitted for admin review.');
      await loadWarning();
    } catch (submitError) {
      setError(submitError.message || 'Unable to submit the review report.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSellerWarning = notification?.warning_type === 'seller_review';
  const details = notification?.warning_details || {};
  const reportExists = Boolean(report);

  return (
    <main style={{ minHeight: '100vh', background: '#090c11', padding: '36px 18px', color: '#f8fafc' }}>
      <section style={{ maxWidth: '820px', margin: '0 auto' }}>
        <button
          type="button"
          onClick={() => navigate(isSellerWarning
            ? (sessionStorage.getItem('resellia_seller_appeal_token') ? '/seller-appeal' : '/seller')
            : '/buyer')}
          style={{ border: 0, background: 'transparent', color: '#d9b45b', cursor: 'pointer', padding: 0 }}
        >
          ← Back to {isSellerWarning ? 'Seller Dashboard' : 'Buyer Dashboard'}
        </button>

        <h1 style={{ color: '#e5c158', margin: '22px 0 6px' }}>Warning Details</h1>
        <p style={{ color: '#a7b0bf', marginTop: 0 }}>Review the warning and its supporting information.</p>

        {loading ? <p>Loading warning...</p> : null}
        {error && <p role="alert" style={{ color: '#fca5a5' }}>{error}</p>}
        {notice && <p role="status" style={{ color: '#86efac' }}>{notice}</p>}

        {!loading && notification && (
          <>
            <article style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <h2 style={{ color: '#f1c75b', margin: 0 }}>
                  {isSellerWarning && details.warning_number
                    ? `Warning ${details.warning_number} of ${details.warning_limit || 3}`
                    : notification.title}
                </h2>
                <time style={{ color: '#9ca3af' }}>
                  {notification.createdAt ? new Date(notification.createdAt).toLocaleString() : 'Date unavailable'}
                </time>
              </div>
              <p style={{ color: '#d1d5db', lineHeight: 1.6 }}>{notification.message}</p>
              {isSellerWarning && details.warning_number === 3 && (
                <p style={{ color: '#fca5a5', marginBottom: 0 }}>
                  This third warning automatically blocked the seller account.
                </p>
              )}
            </article>

            <article style={cardStyle}>
              <h3 style={{ marginTop: 0 }}>Related Product</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                {details.product_image && (
                  <img
                    src={getAssetUrl(details.product_image)}
                    alt={details.product_title || 'Product'}
                    style={{ width: '92px', height: '92px', objectFit: 'cover', borderRadius: '10px', border: '1px solid #39332a' }}
                  />
                )}
                <strong>{details.product_title || 'Product details unavailable'}</strong>
              </div>
            </article>

            <article style={cardStyle}>
              <h3 style={{ marginTop: 0 }}>Related Review</h3>
              {details.buyer_name && <p style={{ color: '#a7b0bf' }}>Buyer: {details.buyer_name}</p>}
              {details.review_rating && (
                <p style={{ color: '#f1c75b' }}>
                  Rating: {details.review_rating} / 5 {'★'.repeat(details.review_rating)}
                </p>
              )}
              <blockquote style={{ margin: 0, paddingLeft: '14px', borderLeft: '2px solid #c8953f', color: '#d1d5db', lineHeight: 1.6 }}>
                {details.review_comment || 'No written review comment.'}
              </blockquote>
              {details.review_date && (
                <small style={{ display: 'block', color: '#9ca3af', marginTop: '12px' }}>
                  Review date: {new Date(details.review_date).toLocaleString()}
                </small>
              )}
            </article>

            <article style={cardStyle}>
              <h3 style={{ marginTop: 0 }}>Warning Reason</h3>
              <p style={{ color: '#d1d5db', lineHeight: 1.6 }}>
                {isSellerWarning
                  ? details.reason
                  : `${reportReasonLabels[details.report_reason_category] || 'Review policy violation'}${details.report_reason ? `: ${details.report_reason}` : ''}`}
              </p>
              {!isSellerWarning && (
                <>
                  <h3>Admin Decision</h3>
                  <p style={{ color: '#d1d5db', lineHeight: 1.6 }}>
                    {details.admin_decision || 'Admin confirmed the report and issued this warning.'}
                  </p>
                </>
              )}
              {report && (
                <p style={{ color: report.status === 'pending' ? '#fbbf24' : '#86efac' }}>
                  Your review report is {report.status}.
                  {report.admin_decision ? ` Admin decision: ${report.admin_decision}` : ''}
                </p>
              )}
            </article>

            {isSellerWarning && details.review_id && !reportExists && (
              <form onSubmit={submitReport} style={{ ...cardStyle, display: 'grid', gap: '14px' }}>
                <h3 style={{ margin: 0 }}>Dispute This Review</h3>
                <p style={{ color: '#a7b0bf', margin: 0 }}>
                  Reporting does not remove the review. An admin will investigate and make the final decision.
                </p>
                <label>
                  <span style={{ display: 'block', marginBottom: '7px' }}>Reason</span>
                  <select
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    style={{ width: '100%', padding: '11px', borderRadius: '8px', background: '#0b1018', color: '#f8fafc', border: '1px solid #3b3428' }}
                  >
                    <option value="false_information">False information</option>
                    <option value="abusive_language">Abusive language</option>
                    <option value="irrelevant_content">Irrelevant content</option>
                    <option value="conflict_of_interest">Conflict of interest</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label>
                  <span style={{ display: 'block', marginBottom: '7px' }}>Explanation</span>
                  <textarea
                    required
                    minLength={20}
                    maxLength={2000}
                    rows={5}
                    value={explanation}
                    onChange={(event) => setExplanation(event.target.value)}
                    placeholder="Explain why you believe this review is unfair or violates review rules."
                    style={{ width: '100%', boxSizing: 'border-box', padding: '11px', borderRadius: '8px', background: '#0b1018', color: '#f8fafc', border: '1px solid #3b3428', resize: 'vertical' }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ justifySelf: 'start', border: 0, borderRadius: '8px', padding: '11px 18px', background: '#c8953f', color: '#15120d', fontWeight: 700, cursor: 'pointer' }}
                >
                  {submitting ? 'Submitting...' : 'Submit Review Report'}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
