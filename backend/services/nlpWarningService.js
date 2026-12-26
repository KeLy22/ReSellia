/**
 * nlpWarningService.js
 *
 * Processes NLP sentiment results after a review is saved.
 * - Only acts on negative reviews (ml_sentiment === 0)
 * - Uses nlpProcessed flag to prevent duplicate warnings on review edits
 * - Increments seller warningCount atomically
 * - Issues in-app notifications for Warning 1, 2, and 3
 * - Auto-blocks seller and hides all their products at Warning 3
 */

const User = require('../models/User');
const Product = require('../models/Product');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const sellerBlockService = require('./sellerBlockService');

const SENTIMENT_VERSION = 2;

const WARNING_MESSAGES = {
  1: {
    title: '⚠️ Warning 1 of 3: Negative Review Received',
    message:
      'A buyer has left a negative review on one of your products. This is warning 1 of 3. ' +
      'Please ensure product quality and accurate descriptions to avoid further warnings.',
  },
  2: {
    title: '⚠️ Warning 2 of 3: Second Negative Review',
    message:
      'You have received a second negative review. This is warning 2 of 3 and your final warning before your account ' +
      'is automatically blocked. Please review your product listings and resolve any quality issues immediately.',
  },
  3: {
    title: '🚫 Warning 3 of 3 — Account Blocked',
    message:
      'You have received 3 negative reviews. Your seller account has been automatically blocked and ' +
      'all your products have been hidden from the marketplace. Please contact support to appeal.',
  },
};

/**
 * Main entry point. Call this after a review document is saved.
 * It is designed to be fire-and-forget (non-blocking).
 *
 * @param {Object} review   - The saved Mongoose Review document
 * @param {string} productId - The product's _id (string or ObjectId)
 */
async function processReview(review, productId) {
  try {
    // Only process negative NLP sentiment
    if (Number(review.ml_sentiment) !== 0) return;

    // Skip if already processed (prevents double-counting on edits)
    if (review.nlpProcessed) return;

    const claimedReview = await Review.updateOne(
      { _id: review._id, nlpProcessed: { $ne: true } },
      { $set: { nlpProcessed: true, warningCounted: false } }
    );
    if (!claimedReview.matchedCount) return;

    // Look up the product to find the seller
    const product = await Product.findById(productId).select('user_id title cover_image').lean();
    if (!product || !product.user_id) {
      console.warn('[NLP Warning] Product not found or has no user_id:', productId);
      return;
    }

    const sellerId = product.user_id;

    // Atomically increment warningCount and return updated doc
    const updatedSeller = await User.findOneAndUpdate(
      {
        _id: sellerId,
        $or: [
          { warningCount: { $lt: 3 } },
          { warningCount: { $exists: false } },
        ],
      },
      { $inc: { warningCount: 1 } },
      { new: true, select: 'warningCount isBlocked accountStatus name email' }
    );

    if (!updatedSeller) {
      console.warn('[NLP Warning] Seller not found:', sellerId);
      return;
    }

    const count = updatedSeller.warningCount;
    console.log(`[NLP Warning] Seller "${updatedSeller.name}" — Warning ${count} issued`);

    // The warning is persisted before block processing so a block failure cannot suppress it.
    const warningInfo = WARNING_MESSAGES[count];
    try {
      await Notification.create({
        recipient_id: sellerId,
        recipient_role: 'seller',
        type: 'system_alert',
        warning_type: 'seller_review',
        warning_details: {
          warning_number: count,
          warning_limit: 3,
          reason: count === 3
            ? 'This is the third negative review. Your seller account has been automatically blocked.'
            : `A buyer submitted a negative review. This is warning ${count} of 3.`,
          review_id: review._id,
          product_id: product._id,
          buyer_id: review.user_id,
          product_title: product.title || 'Product',
          product_image: product.cover_image || '',
          review_rating: Number(review.rating),
          review_comment: review.comment || '',
          review_date: review.createdAt || new Date(),
        },
        title: warningInfo.title,
        message: warningInfo.message,
        link: '',
      });
      console.log(`[NLP Warning] Notification sent to seller "${updatedSeller.name}" (Warning ${count})`);
    } catch (notificationError) {
      console.error('[NLP Warning] Failed to create seller warning notification:', notificationError.message);
    }

    await Review.updateOne({ _id: review._id }, { $set: { warningCounted: true } });

    if (count < 3) {
      await User.updateOne(
        { _id: sellerId, isBlocked: { $ne: true } },
        { $set: { accountStatus: 'warned' } }
      );
    }

    // Preserve the existing automatic block threshold of three negative reviews.
    if (count === 3) {
      await sellerBlockService.handleSellerBlock(sellerId, 'Automatic block: Received 3 negative reviews');
    }
  } catch (err) {
    // Log but never throw — this must never crash the review endpoint
    console.error('[NLP Warning Service Error]', err.message);
  }
}

/**
 * Predict sentiment by calling the running ML service on http://127.0.0.1:5001/predict.
 * Falls back to rating-based sentiment if ML call fails or text is empty.
 *
 * @param {string} comment - The review comment text
 * @param {number} rating - The star rating (1-5)
 * @returns {Promise<number>} - 1 for Positive, 0 for Negative, 2 for Neutral
 */
async function predictSentiment(comment, rating) {
  if (comment && String(comment).trim()) {
    try {
      const mlRes = await fetch('http://127.0.0.1:5001/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: String(comment).trim(), rating })
      });
      if (mlRes.ok) {
        const mlData = await mlRes.json();
        if (mlData && mlData.sentiment !== undefined && mlData.sentiment !== null) {
          const sentiment = Number(mlData.sentiment);
          if ([0, 1, 2].includes(sentiment)) return sentiment;
        }
      }
    } catch (mlErr) {
      console.error('[NLP Warning] ML Service predict error:', mlErr.message);
    }
  }
  // Fallback based on star rating (4-5 = positive, 3 = neutral, 1-2 = negative)
  const r = Number(rating);
  if (!Number.isFinite(r)) return 2;
  return r >= 4 ? 1 : (r <= 2 ? 0 : 2);
}

/**
 * Ensures that a review document has a current positive, negative, or neutral sentiment.
 * Reclassifies older sentiment versions and persists the result.
 *
 * @param {Object} review - The review object/document
 * @returns {Promise<number>} - The resolved ml_sentiment (0, 1, or 2)
 */
async function ensureReviewSentiment(review) {
  if (
    Number(review.sentiment_version) === SENTIMENT_VERSION
    && [0, 1, 2].includes(Number(review.ml_sentiment))
  ) {
    return Number(review.ml_sentiment);
  }
  const commentText = review.comment || review.text || '';
  const sentiment = await predictSentiment(commentText, review.rating);
  review.ml_sentiment = sentiment;
  review.sentiment_version = SENTIMENT_VERSION;

  if (review._id) {
    try {
      await Review.updateOne(
        { _id: review._id },
        { $set: { ml_sentiment: sentiment, sentiment_version: SENTIMENT_VERSION } }
      );
    } catch (e) {
      console.error('[NLP Warning] Failed to backfill ml_sentiment for review:', review._id, e.message);
    }
  }
  return sentiment;
}

module.exports = { processReview, predictSentiment, ensureReviewSentiment, SENTIMENT_VERSION };

