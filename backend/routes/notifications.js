const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const Notification = require('../models/Notification');
const ReviewReport = require('../models/ReviewReport');
const User = require('../models/User');

const router = express.Router();

// Helper function to resolve user role string ('admin', 'seller', 'buyer')
const getUserRolePrefix = async (userId) => {
  try {
    const user = await User.findById(userId).populate('role_id');
    if (!user) return 'buyer';

    let roleStr = '';
    if (user.role_id) {
      if (typeof user.role_id === 'object') {
        roleStr = `${user.role_id.prefix || ''} ${user.role_id.title || ''}`.toLowerCase();
      } else {
        const Role = require('../models/Role');
        const roleDoc = await Role.findById(user.role_id);
        if (roleDoc) roleStr = `${roleDoc.prefix || ''} ${roleDoc.title || ''}`.toLowerCase();
      }
    }

    if (roleStr.includes('admin')) return 'admin';
    if (roleStr.includes('seller')) return 'seller';
    return 'buyer';
  } catch (error) {
    return 'buyer';
  }
};

const getAllowedRecipientRoles = (rolePrefix) => {
  if (rolePrefix === 'seller') {
    return ['seller', 'buyer', 'all'];
  }
  if (rolePrefix === 'admin') {
    return ['admin', 'seller', 'buyer', 'all'];
  }
  return [rolePrefix, 'all'];
};

const getRecipientFilter = async (userId) => {
  const rolePrefix = await getUserRolePrefix(userId);
  const userIdObjectId = mongoose.Types.ObjectId.isValid(userId)
    ? new mongoose.Types.ObjectId(userId)
    : null;
  return {
    rolePrefix,
    userIdObjectId,
    filter: {
      $or: [
        { recipient_id: userIdObjectId },
        { recipient_id: null, recipient_role: { $in: getAllowedRecipientRoles(rolePrefix) } },
      ],
    },
  };
};

// GET /api/notifications — Fetch user notifications
router.get('/', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const userId = req.user.id;
    const { rolePrefix, userIdObjectId, filter } = await getRecipientFilter(userId);

    const [recentNotifications, warningNotifications] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(50),
      Notification.find({
        ...filter,
        warning_type: { $in: ['seller_review', 'buyer_review'] },
      }).sort({ createdAt: -1 }),
    ]);
    let notifications = [...new Map(
      [...recentNotifications, ...warningNotifications].map((notification) => [
        String(notification._id),
        notification,
      ])
    ).values()].sort((a, b) => b.createdAt - a.createdAt);

    // If no notifications exist yet, create a welcome notification for this user
    if (notifications.length === 0) {
      const welcome = await Notification.create({
        recipient_id: userIdObjectId,
        recipient_role: rolePrefix,
        type: 'general',
        title: 'Welcome to ReSellia!',
        message: 'Your notification center is active. You will receive updates on orders, payments, and activity here.',
        link: '',
      });
      notifications = [welcome];
    }

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    res.json({ success: true, unreadCount, notifications });
  } catch (err) {
    console.error('Error fetching notifications:', err);
    res.status(500).json({ success: false, message: 'Could not fetch notifications' });
  }
});

// GET /api/notifications/unread-count
router.get('/unread-count', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const userId = req.user.id;
    const { filter: recipientFilter } = await getRecipientFilter(userId);
    const filter = {
      is_read: false,
      ...recipientFilter,
    };

    const count = await Notification.countDocuments(filter);
    res.json({ success: true, unreadCount: count });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error checking unread count' });

  }
});

router.get('/:id', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid warning notification ID.' });
    }

    const notification = await Notification.findOne({
      _id: req.params.id,
      recipient_id: req.user.id,
      warning_type: { $in: ['seller_review', 'buyer_review'] },
    }).lean();
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Warning notification not found.' });
    }

    let report = null;
    if (notification.warning_type === 'seller_review' && notification.warning_details?.review_id) {
      report = await ReviewReport.findOne({
        review_id: notification.warning_details.review_id,
        seller_id: req.user.id,
      }).select('status admin_decision decided_at').lean();
    }

    return res.json({ success: true, data: { notification, report } });
  } catch (error) {
    console.error('Fetch warning notification details error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load warning details.' });
  }
});

// PATCH /api/notifications/:id/read — Mark single notification as read
router.patch('/:id/read', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const { filter: recipientFilter } = await getRecipientFilter(req.user.id);
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...recipientFilter },
      { $set: { is_read: true } },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    res.json({ success: true, notification });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not mark notification as read' });
  }
});

// PATCH /api/notifications/read-all — Mark all notifications as read for current user
router.patch('/read-all', authMiddleware.allowBlockedSellerAppeal, async (req, res) => {
  try {
    const userId = req.user.id;
    const { filter: recipientFilter } = await getRecipientFilter(userId);
    const filter = {
      is_read: false,
      ...recipientFilter,
    };

    await Notification.updateMany(filter, { is_read: true });

    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not mark all as read' });
  }
});

// DELETE /api/notifications/:id — Delete notification
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const { filter: recipientFilter } = await getRecipientFilter(req.user.id);
    await Notification.findOneAndDelete({ _id: req.params.id, ...recipientFilter });
    res.json({ success: true, message: 'Notification deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not delete notification' });
  }
});

module.exports = router;
