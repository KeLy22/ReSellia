const jwt = require('jsonwebtoken');

const createAuthMiddleware = ({ allowBlockedSellerAppeal = false } = {}) => async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'No token, authorization denied' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if user is blocked in the database
    const User = require('../models/User');
    const user = await User.findById(decoded.id).select('status isBlocked accountStatus');
    if (!user) {
      return res.status(401).json({ success: false, message: 'User no longer exists' });
    }
    const isBlocked = user.status === 'Blocked' || user.isBlocked || user.accountStatus === 'blocked';
    if (isBlocked) {
      let isAllowedAppealToken = false;
      if (allowBlockedSellerAppeal && decoded.scope === 'seller_appeal') {
        const seller = await User.findById(decoded.id).select('role_id').populate('role_id', 'prefix').lean();
        isAllowedAppealToken = seller?.role_id?.prefix === 'seller';
      }
      if (!isAllowedAppealToken) {
        return res.status(403).json({ success: false, message: 'Your account has been blocked by the administrator.' });
      }
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Token is not valid' });
  }
};

const authMiddleware = createAuthMiddleware();
authMiddleware.allowBlockedSellerAppeal = createAuthMiddleware({ allowBlockedSellerAppeal: true });

module.exports = authMiddleware;
