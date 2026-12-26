const assert = require('assert');
const ReviewReport = require('../models/ReviewReport');
const SellerAppeal = require('../models/SellerAppeal');
const User = require('../models/User');
const Product = require('../models/Product');
const { unblockSellerProducts } = require('../services/sellerBlockService');
const {
  canUnblockAfterReviewDecision,
  isNegativeReview,
  shouldReverseReviewWarning,
} = require('../utils/reviewModeration');

const testWarningCorrectionRules = () => {
  assert.strictEqual(isNegativeReview({ rating: 2, ml_sentiment: 1 }), true);
  assert.strictEqual(isNegativeReview({ rating: 4, ml_sentiment: 0 }), true);
  assert.strictEqual(isNegativeReview({ rating: 3, ml_sentiment: 2 }), false);

  assert.strictEqual(shouldReverseReviewWarning({ ml_sentiment: 0, warningCounted: true }), true);
  assert.strictEqual(shouldReverseReviewWarning({ ml_sentiment: 0, warningCounted: undefined, nlpProcessed: true }), true);
  assert.strictEqual(shouldReverseReviewWarning({ ml_sentiment: 0, warningCounted: false, nlpProcessed: true }), false);
  assert.strictEqual(shouldReverseReviewWarning({ rating: 5, warningCounted: true }), false);

  assert.strictEqual(canUnblockAfterReviewDecision({
    isBlocked: true,
    blockReason: 'Automatic block: Received 3 negative reviews',
  }, 2), true);
  assert.strictEqual(canUnblockAfterReviewDecision({
    isBlocked: true,
    blockReason: 'Manually blocked by Admin',
  }, 2), false);
  assert.strictEqual(canUnblockAfterReviewDecision({
    isBlocked: true,
    blockReason: 'Automatic block: Received 3 negative reviews',
  }, 3), false);
};

const testAppealIndexes = () => {
  const uniqueReportIndex = ReviewReport.schema.indexes().find(([keys, options]) => (
    keys.review_id === 1 && keys.seller_id === 1 && options.unique
  ));
  assert.ok(uniqueReportIndex, 'A review can only be reported once by its seller');

  const pendingAppealIndex = SellerAppeal.schema.indexes().find(([keys, options]) => (
    keys.seller_id === 1 && options.unique && options.partialFilterExpression?.status === 'pending'
  ));
  assert.ok(pendingAppealIndex, 'A seller can have at most one pending appeal');
};

const testUnblockCanPreserveCorrectedWarnings = async () => {
  const originalUserUpdate = User.updateOne;
  const originalUserFindById = User.findById;
  const originalProductUpdate = Product.updateMany;
  const userUpdates = [];
  User.findById = () => ({
    select: () => ({
      lean: async () => ({ warningCount: 2 }),
    }),
  });
  User.updateOne = async (filter, update) => {
    userUpdates.push({ filter, update });
    return { modifiedCount: 1 };
  };
  Product.updateMany = async () => ({ modifiedCount: 0 });

  try {
    await unblockSellerProducts('seller-id', { resetWarningCount: false });
    const preservedWarningUpdate = userUpdates[0].update.$set;
    assert.strictEqual(preservedWarningUpdate.isBlocked, false);
    assert.strictEqual(preservedWarningUpdate.blockReason, '');
    assert.strictEqual(preservedWarningUpdate.accountStatus, 'warned');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(preservedWarningUpdate, 'warningCount'), false);

    await unblockSellerProducts('seller-id');
    assert.strictEqual(userUpdates[1].update.$set.warningCount, 0);
  } finally {
    User.updateOne = originalUserUpdate;
    User.findById = originalUserFindById;
    Product.updateMany = originalProductUpdate;
  }
};

Promise.resolve()
  .then(testWarningCorrectionRules)
  .then(testAppealIndexes)
  .then(testUnblockCanPreserveCorrectedWarnings)
  .then(() => console.log('Review moderation tests passed.'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
