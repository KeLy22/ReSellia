const Notification = require('../models/Notification');

/**
 * Creates a notification in the database.
 * Supports both camelCase and snake_case property names.
 */
const createNotification = async (params = {}) => {
  try {
    const {
      recipientId,
      recipient_id,
      recipientRole,
      recipient_role,
      type = 'general',
      title,
      message,
      link = '',
    } = params;

    const targetUserId = recipient_id || recipientId || null;
    const targetRole = (recipient_role && recipient_role !== 'all') ? recipient_role : (recipientRole || 'all');

    if (!title || !message) {
      console.warn('createNotification skipped: title or message is missing');
      return null;
    }

    const notification = await Notification.create({
      recipient_id: targetUserId,
      recipient_role: targetRole,
      type,
      title,
      message,
      link,
    });

    return notification;
  } catch (error) {
    console.error('Failed to create notification:', error.message);
    return null;
  }
};

const notifyAdmins = async ({ type = 'system_alert', title, message, link = '' }) => {
  try {
    return await createNotification({
      recipientRole: 'admin',
      type,
      title,
      message,
      link,
    });
  } catch (error) {
    console.error('Failed to notify admins:', error.message);
    return null;
  }
};

module.exports = {
  createNotification,
  notifyAdmins,
};
