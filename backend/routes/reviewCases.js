const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const Notification = require('../models/Notification');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const Product = require('../models/Product');
const Review = require('../models/Review');
const ReviewReport = require('../models/ReviewReport');
const Role = require('../models/Role');
const SellerAppeal = require('../models/SellerAppeal');
const User = require('../models/User');
const { unblockSellerProducts } = require('../services/sellerBlockService');
const { correctSellerWarningForRemovedReview } = require('../services/reviewModerationService');
const {
  canUnblockAfterReviewDecision,
  isNegativeReview,
  shouldReverseReviewWarning,
} = require('../utils/reviewModeration');

const router = express.Router();
const reviewReportReasons = new Set([
  'false_information',
  'abusive_language',
  'irrelevant_content',
  'conflict_of_interest',
  'other',
]);
const sellerAppealReasons = new Set([
  'incorrect_decision',
  'review_dispute',
  'account_misunderstanding',
  'other',
]);

const adminOnly = async (req, res, next) => {
  try {
    const adminRole = await Role.findOne({ prefix: 'admin' }).select('_id').lean();
    const user = await User.findById(req.user.id).select('role_id role roles').populate('role_id', 'prefix').lean();
    const hasAdminRole = user?.role_id?.prefix === 'admin'
      || user?.role === 'admin'
      || user?.roles?.includes('admin');
    const linkedAdminRole = adminRole
      && String(user?.role_id?._id || user?.role_id) === String(adminRole._id);
    if (!user || (!hasAdminRole && !linkedAdminRole)) {
      return res.status(403).json({ success: false, message: 'Admin access is required.' });
    }
    req.adminId = user._id;
    return next();
  } catch (error) {
    console.error('Review case authorization failed:', error);
    return res.status(500).json({ success: false, message: 'Unable to verify admin access.' });
  }
};

const getSeller = async (userId) => User.findById(userId)
  .select('name email role_id isBlocked status accountStatus blockedAt blockReason warningCount')
  .populate('role_id', 'prefix')
  .lean();

const isSeller = (user) => user?.role_id?.prefix === 'seller';
const isBlocked = (seller) => Boolean(
  seller && (seller.isBlocked || seller.status === 'Blocked' || seller.accountStatus === 'blocked')
);

const getReviewReportDetails = (query) => query
  .sort({ createdAt: -1 })
  .populate({
    path: 'review_id',
    populate: [
      { path: 'user_id', select: 'name email' },
      {
        path: 'product_id',
        select: 'title cover_image user_id',
        populate: { path: 'user_id', select: 'name email' },
      },
    ],
  })
  .populate('seller_id', 'name email warningCount isBlocked status blockReason')
  .populate('buyer_id', 'name email reviewAbuseWarningCount')
  .populate({
    path: 'order_id',
    select: 'invoice_no purchase_datetime total order_status_id',
    populate: { path: 'order_status_id', select: 'title' },
  })
  .lean();

router.post('/review-reports', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const seller = await getSeller(req.user.id);
    if (!isSeller(seller)) return res.status(403).json({ success: false, message: 'Only the listing seller can report a review.' });

    const { review_id: reviewId, reason, explanation } = req.body || {};
    const details = typeof explanation === 'string' ? explanation.trim() : '';
    if (!mongoose.isValidObjectId(reviewId) || !reviewReportReasons.has(reason) || details.length < 20 || details.length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Select a report reason and provide an explanation of 20 to 2000 characters.',
      });
    }

    const review = await Review.findById(reviewId);
    if (!review) return res.status(404).json({ success: false, message: 'Review not found.' });
    if (!isNegativeReview(review)) {
      return res.status(400).json({ success: false, message: 'Only a negative review can be reported.' });
    }

    const product = await Product.findById(review.product_id).select('user_id').lean();
    if (!product || String(product.user_id) !== String(req.user.id)) {
      return res.status(403).json({ success: false, message: 'You can report reviews only on your own listings.' });
    }

    const buyerOrders = await Order.find({
      user_id: review.user_id,
      is_sub_order: { $ne: true },
    }).sort({ purchase_datetime: -1 }).select('_id').lean();
    const buyerOrderIds = buyerOrders.map((order) => order._id);
    const matchingOrderProduct = buyerOrderIds.length
      ? await OrderProduct.findOne({
        order_id: { $in: buyerOrderIds },
        product_id: review.product_id,
      }).select('order_id').lean()
      : null;
    if (!matchingOrderProduct) {
      return res.status(409).json({ success: false, message: 'The buyer order for this review could not be verified.' });
    }

    const report = await ReviewReport.create({
      review_id: review._id,
      seller_id: req.user.id,
      buyer_id: review.user_id,
      product_id: review.product_id,
      order_id: matchingOrderProduct.order_id,
      reason,
      explanation: details,
    });
    return res.status(201).json({ success: true, data: report, message: 'Review report submitted for admin review.' });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: 'This review has already been reported.' });
    }
    console.error('Submit review report error:', error);
    return res.status(500).json({ success: false, message: 'Unable to submit the review report.' });
  }
});

router.get('/review-reports', authMiddleware, adminOnly, async (req, res) => {
  try {
    const reports = await getReviewReportDetails(ReviewReport.find());
    return res.json({ success: true, data: reports });
  } catch (error) {
    console.error('Fetch review reports error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load review reports.' });
  }
});

router.patch('/review-reports/:reportId', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { decision, decision_note: decisionNote, warnBuyer = false, unblockSeller = false } = req.body || {};
    const note = typeof decisionNote === 'string' ? decisionNote.trim() : '';
    if (!mongoose.isValidObjectId(req.params.reportId) || !['approve', 'reject'].includes(decision) || note.length > 1000) {
      return res.status(400).json({ success: false, message: 'A valid report decision and a note under 1000 characters are required.' });
    }
    if (typeof warnBuyer !== 'boolean' || typeof unblockSeller !== 'boolean') {
      return res.status(400).json({ success: false, message: 'warnBuyer and unblockSeller must be boolean values.' });
    }
    if (decision === 'reject' && (warnBuyer || unblockSeller)) {
      return res.status(400).json({ success: false, message: 'Warnings or unblocking can only be chosen when a report is approved.' });
    }

    const report = await ReviewReport.findOne({ _id: req.params.reportId, status: 'pending' });
    if (!report) return res.status(404).json({ success: false, message: 'Pending review report not found.' });

    if (decision === 'reject') {
      report.status = 'rejected';
      report.admin_id = req.adminId;
      report.admin_decision = note;
      report.decided_at = new Date();
      await report.save();
      return res.json({ success: true, data: report, message: 'Review report rejected. The review remains published.' });
    }

    const review = await Review.findById(report.review_id);
    if (!review) return res.status(409).json({ success: false, message: 'The reported review no longer exists.' });
    if (!isNegativeReview(review)) {
      return res.status(409).json({ success: false, message: 'The review is no longer negative and cannot be removed through this report.' });
    }
    const warningProduct = warnBuyer
      ? await Product.findById(review.product_id).select('title cover_image').lean()
      : null;

    const seller = await User.findById(report.seller_id).select('warningCount isBlocked status accountStatus blockReason').lean();
    if (!seller) return res.status(404).json({ success: false, message: 'The seller no longer exists.' });
    const reverseWarning = shouldReverseReviewWarning(review);
    const correctedWarningCount = Math.max(0, (Number(seller.warningCount) || 0) - (reverseWarning ? 1 : 0));
    if (unblockSeller && !canUnblockAfterReviewDecision(seller, correctedWarningCount)) {
      return res.status(400).json({
        success: false,
        message: 'This report does not qualify to reverse an automatic seller block.',
      });
    }

    const deleteResult = await Review.deleteOne({ _id: review._id });
    if (!deleteResult.deletedCount) {
      return res.status(409).json({ success: false, message: 'The reported review changed before this decision was applied.' });
    }

    const warningCorrection = await correctSellerWarningForRemovedReview(report.seller_id, review);
    const warningCount = warningCorrection.warningCount ?? (Number(seller.warningCount) || 0);
    report.warning_adjusted = warningCorrection.adjusted;

    if (warnBuyer) {
      await User.updateOne({ _id: report.buyer_id }, { $inc: { reviewAbuseWarningCount: 1 } });
      report.buyer_warned = true;
      try {
        await Notification.create({
          recipient_id: report.buyer_id,
          recipient_role: 'buyer',
          type: 'system_alert',
          warning_type: 'buyer_review',
          warning_details: {
            reason: 'An admin confirmed that this review violated the review policy.',
            review_id: review._id,
            product_id: report.product_id,
            buyer_id: report.buyer_id,
            product_title: warningProduct?.title || 'Product',
            product_image: warningProduct?.cover_image || '',
            review_rating: Number(review.rating),
            review_comment: review.comment || '',
            review_date: review.createdAt || null,
            report_id: report._id,
            report_reason_category: report.reason,
            report_reason: report.explanation,
            admin_decision: note || 'The report was approved and the review was removed by an admin.',
          },
          title: 'Review policy warning',
          message: 'An admin reviewed a report and found that one of your reviews violated review rules. View the warning details and decision.',
          link: '',
        });
      } catch (notificationError) {
        console.error('Unable to notify buyer about review warning:', notificationError);
      }
    }

    if (unblockSeller) {
      await unblockSellerProducts(report.seller_id, { resetWarningCount: false });
      report.seller_unblocked = true;
      try {
        await Notification.create({
          recipient_id: report.seller_id,
          recipient_role: 'seller',
          type: 'system_alert',
          title: 'Seller account unblocked',
          message: 'An admin approved your review report, corrected the related warning, and restored your seller account.',
          link: '/seller',
        });
      } catch (notificationError) {
        console.error('Unable to notify seller about review report decision:', notificationError);
      }
    }

    report.status = 'approved';
    report.admin_id = req.adminId;
    report.admin_decision = note;
    report.review_removed = true;
    report.decided_at = new Date();
    await report.save();

    return res.json({
      success: true,
      data: report,
      message: 'Report approved. The review was removed and applicable seller warnings were corrected.',
    });
  } catch (error) {
    console.error('Review report decision error:', error);
    return res.status(500).json({ success: false, message: 'Unable to apply the review report decision.' });
  }
});

router.get('/seller-appeals/mine', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const seller = await getSeller(req.user.id);
    if (!isSeller(seller)) return res.status(403).json({ success: false, message: 'Only sellers can access seller appeals.' });
    const [appeals, currentSeller] = await Promise.all([
      SellerAppeal.find({ seller_id: req.user.id }).sort({ createdAt: -1 }).lean(),
      User.findById(req.user.id).select('isBlocked status accountStatus blockedAt blockReason').lean(),
    ]);
    return res.json({
      success: true,
      data: {
        appeals,
        seller: {
          isBlocked: isBlocked(currentSeller),
          blockedAt: currentSeller?.blockedAt || null,
          blockReason: currentSeller?.blockReason || '',
        },
      },
    });
  } catch (error) {
    console.error('Fetch seller appeals error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load seller appeals.' });
  }
});

router.post('/seller-appeals', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const seller = await getSeller(req.user.id);
    if (!isSeller(seller)) return res.status(403).json({ success: false, message: 'Only sellers can submit an appeal.' });
    if (!isBlocked(seller)) return res.status(400).json({ success: false, message: 'Only a blocked seller can submit an appeal.' });

    const { reason, explanation } = req.body || {};
    const details = typeof explanation === 'string' ? explanation.trim() : '';
    if (!sellerAppealReasons.has(reason) || details.length < 20 || details.length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Select an appeal reason and provide an explanation of 20 to 2000 characters.',
      });
    }

    const appeal = await SellerAppeal.create({
      seller_id: req.user.id,
      blocked_at: seller.blockedAt || null,
      block_reason: seller.blockReason || '',
      reason,
      explanation: details,
    });
    return res.status(201).json({ success: true, data: appeal, message: 'Appeal submitted for admin review.' });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: 'You already have a pending seller appeal.' });
    }
    console.error('Submit seller appeal error:', error);
    return res.status(500).json({ success: false, message: 'Unable to submit the seller appeal.' });
  }
});

router.get('/seller-appeals', authMiddleware, adminOnly, async (req, res) => {
  try {
    const appeals = await SellerAppeal.find()
      .sort({ createdAt: -1 })
      .populate('seller_id', 'name email isBlocked status accountStatus blockedAt blockReason warningCount')
      .lean();
    return res.json({ success: true, data: appeals });
  } catch (error) {
    console.error('Fetch seller appeals for admin error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load seller appeals.' });
  }
});

router.patch('/seller-appeals/:appealId', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { decision, decision_note: decisionNote } = req.body || {};
    const note = typeof decisionNote === 'string' ? decisionNote.trim() : '';
    if (!mongoose.isValidObjectId(req.params.appealId) || !['approve', 'reject'].includes(decision) || note.length > 1000) {
      return res.status(400).json({ success: false, message: 'A valid appeal decision and a note under 1000 characters are required.' });
    }

    const appeal = await SellerAppeal.findOne({ _id: req.params.appealId, status: 'pending' });
    if (!appeal) return res.status(404).json({ success: false, message: 'Pending seller appeal not found.' });

    if (decision === 'approve') {
      const seller = await User.findById(appeal.seller_id).select('isBlocked status accountStatus');
      if (!seller) return res.status(404).json({ success: false, message: 'The seller no longer exists.' });
      if (isBlocked(seller)) await unblockSellerProducts(appeal.seller_id);
      try {
        await Notification.create({
          recipient_id: appeal.seller_id,
          recipient_role: 'seller',
          type: 'system_alert',
          title: 'Seller appeal approved',
          message: 'An admin approved your seller appeal. Your account and eligible listings have been restored.',
          link: '/seller',
        });
      } catch (notificationError) {
        console.error('Unable to notify seller about appeal decision:', notificationError);
      }
      appeal.status = 'approved';
    } else {
      appeal.status = 'rejected';
      try {
        await Notification.create({
          recipient_id: appeal.seller_id,
          recipient_role: 'seller',
          type: 'system_alert',
          title: 'Seller appeal reviewed',
          message: 'An admin reviewed your appeal and decided to keep the seller account block in place.',
          link: '/seller-appeal',
        });
      } catch (notificationError) {
        console.error('Unable to notify seller about appeal decision:', notificationError);
      }
    }

    appeal.admin_id = req.adminId;
    appeal.admin_decision = note;
    appeal.decided_at = new Date();
    await appeal.save();
    return res.json({
      success: true,
      data: appeal,
      message: decision === 'approve' ? 'Appeal approved and seller account unblocked.' : 'Appeal rejected. The seller remains blocked.',
    });
  } catch (error) {
    console.error('Seller appeal decision error:', error);
    return res.status(500).json({ success: false, message: 'Unable to apply the seller appeal decision.' });
  }
});

module.exports = router;
