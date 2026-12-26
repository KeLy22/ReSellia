import React, { useState, useMemo } from 'react';
import './AdminReviewsView.css';
import { getAssetUrl } from '../api/client';
import { useLocalization } from '../context/LocalizationContext';

const formatRelativeTime = (value) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Recently';

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (elapsedSeconds < 60) return 'Just now';
  if (elapsedSeconds < 3600) return `${Math.floor(elapsedSeconds / 60)} min ago`;
  if (elapsedSeconds < 86400) return `${Math.floor(elapsedSeconds / 3600)} hr ago`;
  if (elapsedSeconds < 604800) return `${Math.floor(elapsedSeconds / 86400)} day${elapsedSeconds < 172800 ? '' : 's'} ago`;
  return new Date(timestamp).toLocaleDateString('en-BD', { day: 'numeric', month: 'short' });
};

export default function AdminReviewsView({ reviews, onDelete }) {
  const { t } = useLocalization();
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('All Dates');
  const [ratingFilter, setRatingFilter] = useState('All Ratings');
  const [sentimentFilter, setSentimentFilter] = useState('All Sentiments');

  const filteredReviews = useMemo(() => {
    if (!reviews) return [];
    return reviews.filter(r => {
      const ratingVal = r.rating || 5;

      if (ratingFilter !== 'All Ratings') {
        if (ratingFilter === '5 Stars') {
          if (Math.round(ratingVal) !== 5) return false;
        } else if (ratingFilter === '4 Stars') {
          if (Math.round(ratingVal) !== 4) return false;
        } else if (ratingFilter === '3 Stars') {
          if (Math.round(ratingVal) !== 3) return false;
        } else if (ratingFilter === '2 Stars') {
          if (Math.round(ratingVal) !== 2) return false;
        } else if (ratingFilter === '1 Star') {
          if (Math.round(ratingVal) !== 1) return false;
        }
      }

      if (sentimentFilter !== 'All Sentiments') {
        if (sentimentFilter === 'Positive Sentiment') {
          if (r.ml_sentiment !== 1 && !(r.ml_sentiment == null && ratingVal >= 4)) return false;
        } else if (sentimentFilter === 'Negative Sentiment') {
          if (r.ml_sentiment !== 0 && !(r.ml_sentiment == null && ratingVal <= 2)) return false;
        } else if (sentimentFilter === 'Neutral Sentiment') {
          if (r.ml_sentiment !== 2 && !(r.ml_sentiment == null && ratingVal === 3)) return false;
        }
      }

      if (dateFilter !== 'All Dates') {
        const reviewDate = new Date(r.createdAt);
        const today = new Date();
        if (dateFilter === 'Today') {
          if (reviewDate.toDateString() !== today.toDateString()) return false;
        } else if (dateFilter === 'This Week') {
          const oneWeekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
          if (reviewDate < oneWeekAgo) return false;
        } else if (dateFilter === 'This Month') {
          if (reviewDate.getMonth() !== today.getMonth() || reviewDate.getFullYear() !== today.getFullYear()) return false;
        }
      }

      if (search.trim() !== '') {
        const query = search.toLowerCase();
        const textToSearch = [
          r._id,
          r.productTitle,
          r.buyerName,
          r.sellerName,
          r.comment
        ].join(' ').toLowerCase();
        
        if (!textToSearch.includes(query)) return false;
      }
      return true;
    });
  }, [reviews, search, ratingFilter, sentimentFilter, dateFilter]);

  const stats = useMemo(() => {
    const allReviews = Array.isArray(reviews) ? reviews : [];
    if (allReviews.length === 0) {
      return { avg: '0.0', total: 0, positive: 0, neutral: 0, low: 0, posPct: '0.00', neuPct: '0.00', lowPct: '0.00' };
    }
    let sum = 0;
    let positive = 0;
    let neutral = 0;
    let low = 0;
    
    allReviews.forEach(r => {
      const ratingVal = r.rating || 5;
      sum += ratingVal;
      if (r.ml_sentiment === 1) {
        positive++;
      } else if (r.ml_sentiment === 2) {
        neutral++;
      } else if (r.ml_sentiment === 0) {
        low++;
      } else {
        if (ratingVal >= 4) {
          positive++;
        } else if (ratingVal === 3) {
          neutral++;
        } else {
          low++;
        }
      }
    });

    const total = allReviews.length;
    return {
      avg: (sum / total).toFixed(1),
      total,
      positive,
      neutral,
      low,
      posPct: ((positive / total) * 100).toFixed(2),
      neuPct: ((neutral / total) * 100).toFixed(2),
      lowPct: ((low / total) * 100).toFixed(2)
    };
  }, [reviews]);

  return (
    <div className="admin-reviews-view">
      <div className="ar-header">
        <div>
          <h2>{t('customerReviews') || 'Customer Reviews'}</h2>
          <p>{t('monitorCustomerReviews') || 'Monitor customer reviews, star ratings, and buyer feedback.'}</p>
        </div>
      </div>

      <div className="ar-stats-grid">
        <div className="ar-stat-card">
          <div className="ar-stat-icon gold">★</div>
          <div className="ar-stat-info">
            <span className="ar-stat-label">{t('averageRating') || 'Average Rating'}</span>
            <h3 className="ar-stat-value">{stats.avg} <span style={{fontSize: '14px', color: '#64748b'}}>/ 5</span></h3>
            <span className="ar-stat-sub">{t('basedOn') || 'Based on'} {stats.total} {t('reviews') || 'reviews'}</span>
          </div>
        </div>
        <div className="ar-stat-card">
          <div className="ar-stat-icon yellow">🗨</div>
          <div className="ar-stat-info">
            <span className="ar-stat-label">{t('totalReviews') || 'Total Reviews'}</span>
            <h3 className="ar-stat-value">{stats.total}</h3>
            <span className="ar-stat-sub">{t('allTimeReviews') || 'All time reviews'}</span>
          </div>
        </div>
        <div className="ar-stat-card">
          <div className="ar-stat-icon green">☺</div>
          <div className="ar-stat-info">
            <span className="ar-stat-label">{t('positiveReviews') || 'Positive Reviews'}</span>
            <h3 className="ar-stat-value">{stats.positive}</h3>
            <span className="ar-stat-sub">{stats.posPct}% {t('ofTotal') || 'of total'}</span>
          </div>
        </div>
        <div className="ar-stat-card">
          <div className="ar-stat-icon orange">😐</div>
          <div className="ar-stat-info">
            <span className="ar-stat-label">{t('neutralReviews') || 'Neutral Reviews'}</span>
            <h3 className="ar-stat-value">{stats.neutral}</h3>
            <span className="ar-stat-sub">{stats.neuPct}% {t('ofTotal') || 'of total'}</span>
          </div>
        </div>
        <div className="ar-stat-card">
          <div className="ar-stat-icon red">☹</div>
          <div className="ar-stat-info">
            <span className="ar-stat-label">{t('negativeReviews') || 'Negative Reviews'}</span>
            <h3 className="ar-stat-value">{stats.low}</h3>
            <span className="ar-stat-sub">{stats.lowPct}% {t('ofTotal') || 'of total'}</span>
          </div>
        </div>
      </div>

      <div className="ar-filter-bar">
        <div className="ar-search-wrap">
          <span className="ar-search-icon">🔍</span>
          <input type="text" placeholder={t('searchByProductBuyerReview') || 'Search by product, buyer or review...'} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="ar-select" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}>
          <option value="All Dates">{t('allDates') || 'All Dates'}</option>
          <option value="Today">{t('today') || 'Today'}</option>
          <option value="This Week">{t('thisWeek') || 'This Week'}</option>
          <option value="This Month">{t('thisMonth') || 'This Month'}</option>
        </select>
        <select className="ar-select" value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)}>
          <option value="All Ratings">{t('allRatings') || 'All Ratings'}</option>
          <option value="5 Stars">{t('5 Stars') || '5 Stars'}</option>
          <option value="4 Stars">{t('4 Stars') || '4 Stars'}</option>
          <option value="3 Stars">{t('3 Stars') || '3 Stars'}</option>
          <option value="2 Stars">{t('2 Stars') || '2 Stars'}</option>
          <option value="1 Star">{t('1 Star') || '1 Star'}</option>
        </select>
        <select className="ar-select" value={sentimentFilter} onChange={(e) => setSentimentFilter(e.target.value)}>
          <option value="All Sentiments">{t('allSentiments') || 'All Sentiments'}</option>
          <option value="Positive Sentiment">{t('positiveSentiment') || 'Positive Sentiment'}</option>
          <option value="Negative Sentiment">{t('negativeSentiment') || 'Negative Sentiment'}</option>
          <option value="Neutral Sentiment">{t('neutralSentiment') || 'Neutral Sentiment'}</option>
        </select>
      </div>

      <div className="ar-table-container">
        <table className="ar-table">
          <thead>
            <tr>
              <th>{t('reviewId') || 'Review ID'}</th>
              <th>{t('product') || 'Product'}</th>
              <th>{t('buyer') || 'Buyer'}</th>
              <th>{t('seller') || 'Seller'}</th>
              <th>{t('rating') || 'Rating'}</th>
              <th>{t('categoryRatings') || 'Category Ratings'}</th>
              <th>{t('comment') || 'Comment'}</th>
              <th>ML Sentiment</th>
              <th>{t('date') || 'Date'}</th>
              <th>{t('action') || 'Action'}</th>
            </tr>
          </thead>
          <tbody>
            {filteredReviews.length > 0 ? (
              filteredReviews.map(r => (
                <tr key={r._id}>
                  <td>
                    <div className="ar-id-col">
                      <span className="ar-id-main">#REV-{r._id.substring(0,5).toUpperCase()}</span>
                      <span className="ar-id-sub">{r._id.substring(5, 13)}</span>
                    </div>
                  </td>
                  <td>
                    <div className="ar-product-col">
                      <img src={getAssetUrl(r.productImage)} alt="product" className="ar-product-img" />
                      <span className="ar-product-name">{r.productTitle || 'Unknown Product'}</span>
                    </div>
                  </td>
                  <td>
                    <div className="ar-buyer-col">
                      {r.buyerName ? (
                        <>
                          <span>{r.buyerName.split(' ')[0]}</span>
                          <span>{r.buyerName.split(' ').slice(1).join(' ')}</span>
                        </>
                      ) : 'Customer'}
                    </div>
                  </td>
                  <td>
                    <div className="ar-seller-col">
                      {r.sellerName ? (
                        <>
                          <span>{r.sellerName.split(' ')[0]}</span>
                          <span>{r.sellerName.split(' ').slice(1).join(' ')}</span>
                        </>
                      ) : <span style={{ opacity: 0.4 }}>Unknown</span>}
                    </div>
                  </td>
                  <td>
                    <div className="ar-rating-col">
                      <span className="ar-stars">{'★'.repeat(r.rating || 5)}{'☆'.repeat(5 - (r.rating || 5))}</span>
                      <span className="ar-rating-val">{(r.rating || 5).toFixed(1)}</span>
                    </div>
                  </td>
                  <td>
                    <div className="ar-cat-ratings">
                      <div className="ar-cat-box">
                        <span className="ar-cat-icon">💎</span>
                        <span className="ar-cat-val">{r.subRatings?.quality || 5}<span className="ar-cat-star">★</span></span>
                      </div>
                      <div className="ar-cat-box">
                        <span className="ar-cat-icon">💰</span>
                        <span className="ar-cat-val">{r.subRatings?.value || 5}<span className="ar-cat-star">★</span></span>
                      </div>
                      <div className="ar-cat-box">
                        <span className="ar-cat-icon">🚚</span>
                        <span className="ar-cat-val">{r.subRatings?.shipping || 5}<span className="ar-cat-star">★</span></span>
                      </div>
                      <div className="ar-cat-box">
                        <span className="ar-cat-icon">🎧</span>
                        <span className="ar-cat-val">{r.subRatings?.seller || 5}<span className="ar-cat-star">★</span></span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="ar-comment-col">{r.comment || 'N/A'}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 'bold' }}>
                      {r.ml_sentiment === 1 ? (
                        <span style={{ color: '#10b981', fontWeight: 600 }}>🟢 Positive</span>
                      ) : r.ml_sentiment === 0 ? (
                        <span style={{ color: '#ef4444', fontWeight: 600 }}>🔴 Negative</span>
                      ) : r.ml_sentiment === 2 ? (
                        <span style={{ color: '#f59e0b', fontWeight: 600 }}>🟡 Neutral</span>
                      ) : (
                        <span style={{ color: '#9ca3af' }}>⚪ N/A</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <span className="ar-date-col">{formatRelativeTime(r.createdAt)}</span>
                  </td>
                  <td>
                    <button className="ar-action-btn" onClick={() => onDelete(r._id)}>{t('delete') || 'Delete'}</button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', opacity: 0.5, padding: '32px' }}>{t('noReviewsMatchFilters') || 'No reviews match your filters.'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
