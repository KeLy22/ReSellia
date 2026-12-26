const assert = require('assert');
const Notification = require('../models/Notification');
const Product = require('../models/Product');
const Review = require('../models/Review');
const User = require('../models/User');
const sellerBlockService = require('../services/sellerBlockService');
const nlpWarningService = require('../services/nlpWarningService');

const testWarningNotifications = async () => {
  const originalProductFindById = Product.findById;
  const originalUserFindOneAndUpdate = User.findOneAndUpdate;
  const originalUserUpdateOne = User.updateOne;
  const originalReviewUpdateOne = Review.updateOne;
  const originalNotificationCreate = Notification.create;
  const originalHandleSellerBlock = sellerBlockService.handleSellerBlock;
  const originalConsoleError = console.error;
  const notifications = [];
  let warningCount = 1;

  Product.findById = () => ({
    select: () => ({
      lean: async () => ({
        _id: 'product-id',
        user_id: 'seller-id',
        title: 'Gold necklace',
        cover_image: '/uploads/necklace.jpg',
      }),
    }),
  });
  User.findOneAndUpdate = async () => ({
    warningCount,
    name: 'Seller',
  });
  User.updateOne = async () => ({ modifiedCount: 1 });
  Review.updateOne = async () => ({ matchedCount: 1 });
  Notification.create = async (notification) => {
    notifications.push(notification);
    return notification;
  };
  console.error = () => {};

  try {
    await nlpWarningService.processReview(
      {
        _id: 'review-negative',
        user_id: 'buyer-id',
        rating: 1,
        comment: 'Very poor quality.',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        ml_sentiment: 0,
        nlpProcessed: false,
      },
      'product-id'
    );
    assert.strictEqual(notifications.length, 1);
    assert.strictEqual(String(notifications[0].recipient_id), 'seller-id');
    assert.strictEqual(notifications[0].recipient_role, 'seller');
    assert.strictEqual(notifications[0].type, 'system_alert');
    assert.strictEqual(notifications[0].warning_type, 'seller_review');
    assert.strictEqual(notifications[0].warning_details.warning_number, 1);
    assert.strictEqual(notifications[0].warning_details.warning_limit, 3);
    assert.strictEqual(notifications[0].warning_details.review_comment, 'Very poor quality.');
    assert.strictEqual(notifications[0].warning_details.product_title, 'Gold necklace');

    notifications.length = 0;
    await nlpWarningService.processReview(
      { _id: 'review-positive', ml_sentiment: 1, nlpProcessed: false },
      'product-id'
    );
    await nlpWarningService.processReview(
      { _id: 'review-neutral', ml_sentiment: 2, nlpProcessed: false },
      'product-id'
    );
    assert.strictEqual(notifications.length, 0);

    warningCount = 3;
    sellerBlockService.handleSellerBlock = async () => {
      throw new Error('simulated block-processing failure');
    };
    await nlpWarningService.processReview(
      { _id: 'review-final-warning', ml_sentiment: 0, nlpProcessed: false },
      'product-id'
    );
    assert.strictEqual(notifications.length, 1, 'The final warning is created before block processing.');
    assert.strictEqual(notifications[0].warning_details.warning_number, 3);
    assert.strictEqual(notifications[0].title, '🚫 Warning 3 of 3 — Account Blocked');
  } finally {
    Product.findById = originalProductFindById;
    User.findOneAndUpdate = originalUserFindOneAndUpdate;
    User.updateOne = originalUserUpdateOne;
    Review.updateOne = originalReviewUpdateOne;
    Notification.create = originalNotificationCreate;
    sellerBlockService.handleSellerBlock = originalHandleSellerBlock;
    console.error = originalConsoleError;
  }
};

const testLegacySentimentRefresh = async () => {
  const originalFetch = global.fetch;
  const originalReviewUpdateOne = Review.updateOne;
  let sentBody;
  let persistedUpdate;
  global.fetch = async (url, options) => {
    sentBody = JSON.parse(options.body);
    return { ok: true, json: async () => ({ sentiment: 0 }) };
  };
  Review.updateOne = async (filter, update) => {
    persistedUpdate = update.$set;
    return { matchedCount: 1 };
  };

  try {
    const review = {
      _id: 'legacy-review',
      comment: 'very badd product...',
      rating: 5,
      ml_sentiment: 1,
      sentiment_version: 1,
    };
    const sentiment = await nlpWarningService.ensureReviewSentiment(review);
    assert.strictEqual(sentiment, 0);
    assert.deepStrictEqual(sentBody, { text: 'very badd product...', rating: 5 });
    assert.strictEqual(review.ml_sentiment, 0);
    assert.strictEqual(review.sentiment_version, nlpWarningService.SENTIMENT_VERSION);
    assert.strictEqual(persistedUpdate.ml_sentiment, 0);
    assert.strictEqual(persistedUpdate.sentiment_version, nlpWarningService.SENTIMENT_VERSION);
  } finally {
    global.fetch = originalFetch;
    Review.updateOne = originalReviewUpdateOne;
  }
};

const testWarningNotificationSchema = async () => {
  const mongoose = require('mongoose');
  const notification = new Notification({
    recipient_id: new mongoose.Types.ObjectId(),
    recipient_role: 'buyer',
    type: 'system_alert',
    warning_type: 'buyer_review',
    warning_details: {
      reason: 'Admin confirmed a review policy violation.',
      review_id: new mongoose.Types.ObjectId(),
      product_id: new mongoose.Types.ObjectId(),
      buyer_id: new mongoose.Types.ObjectId(),
      product_title: 'Gold necklace',
      review_rating: 1,
      review_comment: 'Review text',
      admin_decision: 'Approved.',
    },
    title: 'Review policy warning',
    message: 'An admin reviewed this report.',
  });
  await notification.validate();
  assert.strictEqual(notification.warning_type, 'buyer_review');
};

testWarningNotifications()
  .then(testLegacySentimentRefresh)
  .then(testWarningNotificationSchema)
  .then(() => console.log('NLP warning notification tests passed.'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
