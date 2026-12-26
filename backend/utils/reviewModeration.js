const isNegativeReview = (review) => Number(review?.rating) <= 2 || Number(review?.ml_sentiment) === 0;

const shouldReverseReviewWarning = (review) => (
  isNegativeReview(review)
  && (review.warningCounted === true || (review.warningCounted == null && review.nlpProcessed === true))
);

const canUnblockAfterReviewDecision = (seller, warningCount) => (
  Boolean(seller?.isBlocked)
  && String(seller.blockReason || '').startsWith('Automatic block:')
  && warningCount < 3
);

module.exports = {
  canUnblockAfterReviewDecision,
  isNegativeReview,
  shouldReverseReviewWarning,
};
