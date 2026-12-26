const User = require('../models/User');
const { shouldReverseReviewWarning } = require('../utils/reviewModeration');

const correctSellerWarningForRemovedReview = async (sellerId, review) => {
  if (!shouldReverseReviewWarning(review)) return { adjusted: false, warningCount: null };

  const seller = await User.findOneAndUpdate(
    { _id: sellerId, warningCount: { $gt: 0 } },
    { $inc: { warningCount: -1 } },
    { new: true }
  ).select('warningCount isBlocked status').lean();
  if (!seller) return { adjusted: false, warningCount: null };

  if (!seller.isBlocked && seller.status !== 'Blocked') {
    await User.updateOne(
      { _id: sellerId },
      { $set: { accountStatus: seller.warningCount > 0 ? 'warned' : 'active' } }
    );
  }

  return { adjusted: true, warningCount: Number(seller.warningCount) || 0 };
};

module.exports = { correctSellerWarningForRemovedReview };
