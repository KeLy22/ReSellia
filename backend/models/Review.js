const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      trim: true,
      default: '',
    },
    subRatings: {
      quality: { type: Number, min: 1, max: 5 },
      value: { type: Number, min: 1, max: 5 },
      shipping: { type: Number, min: 1, max: 5 },
      seller: { type: Number, min: 1, max: 5 },
    },
    ml_sentiment: {
      type: Number,
      enum: [0, 1, 2],
    },
    sentiment_version: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Tracks whether NLP warning processing has already run for this review
    // Prevents duplicate warning counts when a buyer updates their review
    nlpProcessed: {
      type: Boolean,
      default: false,
    },
    warningCounted: {
      type: Boolean,
      default: undefined,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Review || mongoose.model('Review', reviewSchema);
