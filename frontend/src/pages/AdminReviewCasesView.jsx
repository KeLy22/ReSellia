import { useEffect, useState } from 'react';
import { request } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';

const cardStyle = {
  background: '#11151d',
  border: '1px solid #282a32',
  borderRadius: '12px',
  padding: '20px',
  marginTop: '14px',
  color: '#e5e7eb',
};

const buttonStyle = (variant = 'gold') => ({
  border: '1px solid',
  borderColor: variant === 'danger' ? '#8f4141' : '#7b5d2c',
  background: variant === 'danger' ? '#3a2022' : '#392d1b',
  color: variant === 'danger' ? '#fca5a5' : '#f2c66d',
  borderRadius: '7px',
  padding: '8px 13px',
  fontWeight: 700,
  cursor: 'pointer',
});

const reasonLabelKeys = {
  false_information: ['falseInformation', 'False or misleading information'],
  abusive_language: ['abusiveLanguage', 'Abusive or threatening language'],
  irrelevant_content: ['irrelevantReviewContent', 'Irrelevant content'],
  conflict_of_interest: ['conflictOfInterest', 'Conflict of interest'],
  incorrect_decision: ['incorrectDecision', 'Incorrect blocking decision'],
  review_dispute: ['reviewDispute', 'Disputed review-related block'],
  account_misunderstanding: ['accountMisunderstanding', 'Account misunderstanding'],
  other: ['other', 'Other'],
};

const getReasonLabel = (reason, t) => {
  const [key, fallback] = reasonLabelKeys[reason] || ['other', 'Other'];
  return t(key) || fallback;
};

export default function AdminReviewCasesView() {
  const { t } = useLocalization();
  const [tab, setTab] = useState('reports');
  const [reports, setReports] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [decisions, setDecisions] = useState({});
  const [pendingApproval, setPendingApproval] = useState(null);

  const loadCases = async () => {
    setLoading(true);
    setError('');
    try {
      const [reportResponse, appealResponse] = await Promise.all([
        request('/api/review-cases/review-reports'),
        request('/api/review-cases/seller-appeals'),
      ]);
      const [reportPayload, appealPayload] = await Promise.all([
        reportResponse.json(),
        appealResponse.json(),
      ]);
      if (!reportResponse.ok) throw new Error(reportPayload.message || 'Unable to load review reports.');
      if (!appealResponse.ok) throw new Error(appealPayload.message || 'Unable to load seller appeals.');
      setReports(reportPayload.data || []);
      setAppeals(appealPayload.data || []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load reports and appeals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCases();
    const refreshInterval = window.setInterval(loadCases, 30000);
    return () => window.clearInterval(refreshInterval);
  }, []);

  useEffect(() => {
    if (!pendingApproval) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setPendingApproval(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [pendingApproval]);

  const setDecisionField = (id, field, value) => {
    setDecisions((current) => ({
      ...current,
      [id]: { ...(current[id] || {}), [field]: value },
    }));
  };

  const decideReviewReport = async (report, decision) => {
    const current = decisions[report._id] || {};
    setSavingId(report._id);
    setError('');
    setNotice('');
    try {
      const response = await request(`/api/review-cases/review-reports/${report._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          decision_note: current.note || '',
          warnBuyer: decision === 'approve' && Boolean(current.warnBuyer),
          unblockSeller: decision === 'approve' && Boolean(current.unblockSeller),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Unable to apply the review report decision.');
      setNotice(payload.message || 'Review report decision saved.');
      await loadCases();
    } catch (decisionError) {
      setError(decisionError.message || 'Unable to apply the review report decision.');
    } finally {
      setSavingId('');
    }
  };

  const decideAppeal = async (appeal, decision) => {
    const current = decisions[appeal._id] || {};
    setSavingId(appeal._id);
    setError('');
    setNotice('');
    try {
      const response = await request(`/api/review-cases/seller-appeals/${appeal._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, decision_note: current.note || '' }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || 'Unable to apply the seller appeal decision.');
      setNotice(payload.message || 'Seller appeal decision saved.');
      await loadCases();
    } catch (decisionError) {
      setError(decisionError.message || 'Unable to apply the seller appeal decision.');
    } finally {
      setSavingId('');
    }
  };

  const confirmReviewApproval = () => {
    if (!pendingApproval) return;
    const report = pendingApproval;
    setPendingApproval(null);
    decideReviewReport(report, 'approve');
  };

  const renderDecisionNote = (id) => (
    <label style={{ display: 'block', marginTop: '14px' }}>
      <span style={{ display: 'block', marginBottom: '6px', color: '#cbd5e1' }}>{t('adminDecisionNote') || 'Admin decision note (optional)'}</span>
      <textarea
        maxLength={1000}
        rows={2}
        value={decisions[id]?.note || ''}
        onChange={(event) => setDecisionField(id, 'note', event.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', padding: '9px', borderRadius: '7px', background: '#0c1017', color: '#e5e7eb', border: '1px solid #343844', resize: 'vertical' }}
      />
    </label>
  );

  return (
    <section style={{ color: '#e5e7eb', maxWidth: '1200px' }}>
      <header style={{ marginBottom: '18px' }}>
        <h2 style={{ color: '#e5c158', margin: '0 0 7px' }}>{t('reviewReports') || 'Review Reports & Seller Appeals'}</h2>
        <p style={{ color: '#9ca3af', margin: 0 }}>
          {t('reviewCasesDescription') || 'Review the submitted evidence and make the final decision. Reports do not remove reviews unless approved by an admin.'}
        </p>
      </header>

      <div style={{ display: 'flex', gap: '10px', margin: '18px 0' }}>
        <button type="button" onClick={() => setTab('reports')} style={buttonStyle(tab === 'reports' ? 'gold' : 'muted')}>
          {t('reviewReports') || 'Review Reports'} ({reports.filter((report) => report.status === 'pending').length})
        </button>
        <button type="button" onClick={() => setTab('appeals')} style={buttonStyle(tab === 'appeals' ? 'gold' : 'muted')}>
          {t('sellerAppeals') || 'Seller Appeals'} ({appeals.filter((appeal) => appeal.status === 'pending').length})
        </button>
        <button type="button" onClick={loadCases} style={{ ...buttonStyle('muted'), marginLeft: 'auto' }}>
          {t('refresh') || 'Refresh'}
        </button>
      </div>

      {error && <p role="alert" style={{ color: '#fca5a5' }}>{error}</p>}
      {notice && <p role="status" style={{ color: '#86efac' }}>{notice}</p>}
      {loading ? <p>{t('loading') || 'Loading...'}</p> : tab === 'reports' ? (
        reports.length ? reports.map((report) => {
          const review = report.review_id || {};
          const buyer = report.buyer_id || review.user_id || {};
          const seller = report.seller_id || review.product_id?.user_id || {};
          const product = review.product_id || {};
          const order = report.order_id || {};
          const pending = report.status === 'pending';
          const reversedWarning = review.warningCounted === true
            || (review.warningCounted == null && review.nlpProcessed === true);
          const expectedWarningCount = Math.max(0, Number(seller.warningCount || 0) - (reversedWarning ? 1 : 0));
          const canUnblock = seller.isBlocked
            && String(seller.blockReason || '').startsWith('Automatic block:')
            && expectedWarningCount < 3;

          return (
            <article key={report._id} style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <strong style={{ color: '#e5c158' }}>{t(`caseStatus_${report.status}`) || report.status}</strong>
                <span style={{ color: '#9ca3af' }}>{new Date(report.createdAt).toLocaleString()}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginTop: '14px' }}>
                <div>
                  <h3 style={{ margin: '0 0 7px' }}>{t('reportedReview') || 'Reported review'}</h3>
                  <p style={{ margin: '4px 0' }}>{product.title || 'Product'} · {Number(review.rating || 0)} / 5 ★</p>
                  <p style={{ margin: '4px 0', color: '#cbd5e1' }}>{review.comment || (t('noComment') || 'No comment')}</p>
                  <small style={{ color: '#9ca3af' }}>{t('reviewReason') || 'Report reason'}: {getReasonLabel(report.reason, t)}</small>
                </div>
                <div>
                  <h3 style={{ margin: '0 0 7px' }}>{t('buyer') || 'Buyer'}</h3>
                  <p style={{ margin: '4px 0' }}>{buyer.name || 'Unknown'} · {buyer.email || 'No email'}</p>
                  <small>{t('buyerReviewWarnings') || 'Review abuse warnings'}: {buyer.reviewAbuseWarningCount || 0}</small>
                </div>
                <div>
                  <h3 style={{ margin: '0 0 7px' }}>{t('seller') || 'Seller'}</h3>
                  <p style={{ margin: '4px 0' }}>{seller.name || 'Unknown'} · {seller.email || 'No email'}</p>
                  <small>{t('sellerWarningCount') || 'Seller warning count'}: {seller.warningCount || 0} · {seller.isBlocked ? (t('blocked') || 'Blocked') : (t('active') || 'Active')}</small>
                  {seller.blockReason && <small style={{ display: 'block', color: '#fca5a5', marginTop: '4px' }}>{seller.blockReason}</small>}
                </div>
                <div>
                  <h3 style={{ margin: '0 0 7px' }}>{t('relatedOrder') || 'Related order'}</h3>
                  <p style={{ margin: '4px 0' }}>{order.invoice_no || (t('orderUnavailable') || 'Order information unavailable')}</p>
                  {order.order_status_id?.title && <small>{order.order_status_id.title}</small>}
                  {order.purchase_datetime && <small style={{ display: 'block' }}>{new Date(order.purchase_datetime).toLocaleDateString()}</small>}
                </div>
              </div>
              <div style={{ marginTop: '12px', padding: '12px', background: '#0c1017', borderRadius: '8px', whiteSpace: 'pre-wrap' }}>
                <strong>{t('sellerExplanation') || 'Seller explanation'}: </strong>{report.explanation}
              </div>
              {report.admin_decision && <p><strong>{t('adminDecision') || 'Admin decision'}: </strong>{report.admin_decision}</p>}
              {pending && (
                <>
                  {renderDecisionNote(report._id)}
                  <div style={{ display: 'grid', gap: '8px', marginTop: '12px' }}>
                    <label>
                      <input
                        type="checkbox"
                        checked={Boolean(decisions[report._id]?.warnBuyer)}
                        onChange={(event) => setDecisionField(report._id, 'warnBuyer', event.target.checked)}
                      />{' '}
                      {t('warnBuyerForAbuse') || 'Issue a buyer warning only if the report confirms review abuse'}
                    </label>
                    {canUnblock && (
                      <label>
                        <input
                          type="checkbox"
                          checked={Boolean(decisions[report._id]?.unblockSeller)}
                          onChange={(event) => setDecisionField(report._id, 'unblockSeller', event.target.checked)}
                        />{' '}
                        {t('unblockAutomaticallyBlockedSeller') || 'Unblock this automatically blocked seller after correcting the warning'}
                      </label>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '9px', marginTop: '14px', flexWrap: 'wrap' }}>
                    <button type="button" disabled={savingId === report._id} onClick={() => setPendingApproval(report)} style={buttonStyle()}>
                      {savingId === report._id ? '…' : (t('approveAndRemoveReview') || 'Approve & Remove Review')}
                    </button>
                    <button type="button" disabled={savingId === report._id} onClick={() => decideReviewReport(report, 'reject')} style={buttonStyle('danger')}>
                      {t('rejectReportKeepReview') || 'Reject Report · Keep Review'}
                    </button>
                  </div>
                </>
              )}
            </article>
          );
        }) : <p>{t('noReviewReports') || 'No review reports have been submitted.'}</p>
      ) : (
        appeals.length ? appeals.map((appeal) => {
          const seller = appeal.seller_id || {};
          const pending = appeal.status === 'pending';
          return (
            <article key={appeal._id} style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <strong style={{ color: '#e5c158' }}>{t(`caseStatus_${appeal.status}`) || appeal.status}</strong>
                <span style={{ color: '#9ca3af' }}>{new Date(appeal.createdAt).toLocaleString()}</span>
              </div>
              <h3 style={{ marginBottom: '6px' }}>{seller.name || 'Unknown seller'} · {seller.email || 'No email'}</h3>
              <p style={{ margin: '5px 0' }}>
                {t('appealReason') || 'Appeal reason'}: {getReasonLabel(appeal.reason, t)}
              </p>
              <p style={{ whiteSpace: 'pre-wrap', color: '#cbd5e1' }}>{appeal.explanation}</p>
              <p style={{ color: '#fca5a5' }}>
                <strong>{t('blockReason') || 'Block reason'}: </strong>{appeal.block_reason || seller.blockReason || (t('noBlockReasonProvided') || 'Not provided')}
              </p>
              <p style={{ color: '#9ca3af' }}>
                {t('sellerWarningCount') || 'Seller warning count'}: {seller.warningCount || 0}
                {appeal.blocked_at ? ` · ${new Date(appeal.blocked_at).toLocaleString()}` : ''}
              </p>
              {appeal.admin_decision && <p><strong>{t('adminDecision') || 'Admin decision'}: </strong>{appeal.admin_decision}</p>}
              {pending && (
                <>
                  {renderDecisionNote(appeal._id)}
                  <div style={{ display: 'flex', gap: '9px', marginTop: '14px', flexWrap: 'wrap' }}>
                    <button type="button" disabled={savingId === appeal._id} onClick={() => decideAppeal(appeal, 'approve')} style={buttonStyle()}>
                      {t('approveAppealUnblock') || 'Approve Appeal & Unblock'}
                    </button>
                    <button type="button" disabled={savingId === appeal._id} onClick={() => decideAppeal(appeal, 'reject')} style={buttonStyle('danger')}>
                      {t('rejectAppealKeepBlocked') || 'Reject Appeal · Keep Block'}
                    </button>
                  </div>
                </>
              )}
            </article>
          );
        }) : <p>{t('noSellerAppeals') || 'No seller appeals have been submitted.'}</p>
      )}

      {pendingApproval && (
        <div
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingApproval(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            background: 'rgba(0, 0, 0, 0.72)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-review-confirmation-title"
            style={{
              width: '100%',
              maxWidth: '440px',
              padding: '24px',
              color: '#e5e7eb',
              background: '#11151d',
              border: '1px solid #8b6b32',
              borderRadius: '14px',
              boxShadow: '0 20px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            <h3 id="approve-review-confirmation-title" style={{ margin: '0 0 12px', color: '#e5c158' }}>
              {t('confirmAction') || 'Confirm action'}
            </h3>
            <p style={{ margin: '0 0 22px', color: '#cbd5e1', lineHeight: 1.6 }}>
              {t('confirmRemoveReportedReview') || 'Approve this report and remove the review?'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setPendingApproval(null)}
                style={{ ...buttonStyle('muted'), background: '#20242d', borderColor: '#424955', color: '#d1d5db' }}
              >
                {t('cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={confirmReviewApproval}
                disabled={savingId === pendingApproval._id}
                style={buttonStyle()}
              >
                {t('ok') || 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
