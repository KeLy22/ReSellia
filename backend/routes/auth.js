const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Product = require('../models/Product');
const Review = require('../models/Review');
const Role = require('../models/Role');
const PendingRegistration = require('../models/PendingRegistration');
const PendingSellerVerification = require('../models/PendingSellerVerification');
const { createNotification } = require('../utils/notificationService');
const { handleSellerBlock, unblockSellerProducts } = require('../services/sellerBlockService');
const { buildRolePrefixMap, getAdminUserDirectory } = require('../utils/adminUserDirectory');

// Helper to generate JWT
const generateToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });

const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const SELLER_CODE_EXPIRY_MS = 10 * 60 * 1000;
const SELLER_CODE_RESEND_MS = 60 * 1000;
const SELLER_CODE_MAX_ATTEMPTS = 5;
const TWO_FACTOR_OTP_EXPIRY_MS = 10 * 60 * 1000;
const TWO_FACTOR_LOGIN_TOKEN_EXPIRY = '10m';
const getEmailSender = () => process.env.EMAIL_FROM || 'adminresellia@gmail.com';
const createUserId = () => new mongoose.Types.ObjectId().toString();

const markUserActive = (userId) =>
  User.findByIdAndUpdate(userId, { last_activity_at: new Date() });

const getResetToken = (userId) =>
  jwt.sign({ id: userId }, process.env.RESET_PASSWORD_SECRET || process.env.JWT_SECRET, {
    expiresIn: process.env.RESET_PASSWORD_EXPIRE || '15m',
  });

const createMailer = () => {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || 'false') === 'true';
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
};

const getOrCreateRole = async (prefix) => {
  let role = await Role.findOne({ prefix });
  if (!role) {
    const title = `${prefix.charAt(0).toUpperCase()}${prefix.slice(1)}`;
    role = await Role.create({ title, prefix, status: 1 });
  }
  return role;
};

const populateUserRole = (user) => user.populate('role_id');

const getRolePrefixes = (user) => {
  const primaryRole = user.role_id?.prefix;
  return primaryRole ? [primaryRole] : [];
};

const generateLoginToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });

const generateSellerAppealToken = (userId) =>
  jwt.sign({ id: userId, scope: 'seller_appeal' }, process.env.JWT_SECRET, {
    expiresIn: '1h',
  });

const generateTwoFactorToken = (userId, purpose) =>
  jwt.sign({ id: userId, purpose }, process.env.JWT_SECRET, {
    expiresIn: TWO_FACTOR_LOGIN_TOKEN_EXPIRY,
  });

const sendTwoFactorEmail = async (email, otp) => {
  const transporter = createMailer();
  if (!transporter) {
    throw new Error('MAILER_NOT_CONFIGURED');
  }

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  await transporter.sendMail({
    from: getEmailSender(),
    to: email,
    subject: 'ReSellia 2FA setup verification',
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
        <h2 style="margin-bottom: 12px;">Verify your ReSellia 2FA setup</h2>
        <p>Enter this OTP to continue enabling two-factor authentication:</p>
        <div style="font-size: 28px; letter-spacing: 6px; font-weight: 700; margin: 20px 0;">${otp}</div>
        <p>This code expires soon. If you did not request this change, you can ignore this email.</p>
        <p style="margin-top: 24px; color: #6b5b52;">Open ${frontendUrl} to finish the setup.</p>
      </div>
    `,
  });
};

const sendTwoFactorLoginEmail = async (email, otp) => {
  const transporter = createMailer();
  if (!transporter) {
    throw new Error('MAILER_NOT_CONFIGURED');
  }

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  await transporter.sendMail({
    from: getEmailSender(),
    to: email,
    subject: 'ReSellia 2FA Login Verification Code',
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
        <h2 style="margin-bottom: 12px;">ReSellia Login Verification</h2>
        <p>Enter this 6-digit verification code to complete your login:</p>
        <div style="font-size: 28px; letter-spacing: 6px; font-weight: 700; margin: 20px 0;">${otp}</div>
        <p>This code will expire in 10 minutes. If you did not request a login verification code, please secure your account immediately.</p>
        <p style="margin-top: 24px; color: #6b5b52;">Open ${frontendUrl} to log in.</p>
      </div>
    `,
  });
};

const getOAuthLoginRedirect = async (provider, userId, frontendUrl) => {
  const user = await User.findById(userId).populate('role_id');
  if (!user) return `${frontendUrl}/login`;

  const isBlocked = user.status === 'Blocked' || user.isBlocked || user.accountStatus === 'blocked';
  const isBlockedSeller = isBlocked && user.role_id?.prefix === 'seller';
  if (user.twoFactorEnabled) {
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.twoFactorLoginOtpHash = await bcrypt.hash(otp, 10);
    user.twoFactorLoginOtpExpiresAt = new Date(Date.now() + TWO_FACTOR_OTP_EXPIRY_MS);
    await user.save();
    try {
      await sendTwoFactorLoginEmail(user.email, otp);
    } catch (mailError) {
      console.error(`${provider} OAuth 2FA email error:`, mailError);
    }
    const challengeToken = generateTwoFactorToken(user._id, isBlockedSeller ? 'seller_appeal' : 'login');
    return `${frontendUrl}/login?challengeToken=${encodeURIComponent(challengeToken)}&requiresOtp=1${isBlockedSeller ? '&appealOnly=1' : ''}`;
  }

  await markUserActive(user._id).catch((error) => console.error(`${provider} login activity error:`, error));
  if (isBlockedSeller) {
    const appealToken = generateSellerAppealToken(user._id);
    return `${frontendUrl}/login?appealToken=${encodeURIComponent(appealToken)}&appealOnly=1`;
  }
  return `${frontendUrl}/login?token=${generateLoginToken(user._id)}`;
};

const issueLoginResponse = async (user, res) => {
  const populatedUser = await populateUserRole(user);
  populatedUser.last_activity_at = new Date();
  await populatedUser.save();

  const token = generateLoginToken(populatedUser._id);
  return res.json({
    success: true,
    token,
    user: buildUserResponse(populatedUser),
  });
};

// Keep every newly uploaded image in one project folder.
const uploadsDir = path.join(__dirname, '../uploads/image');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `avatar-${req.user.id}-${Date.now()}${path.extname(file.originalname).toLowerCase()}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
});

const buildUserResponse = (user) => {
  const roles = getRolePrefixes(user);
  const role = roles.join(', ') || user.role_id?.prefix || 'user';
  const isUploadedAvatar = typeof user.avatar === 'string'
    && (
      user.avatar.startsWith('/uploads/image/avatar-')
      || user.avatar.startsWith('/uploads/avatars/')
    );
  const avatar = user.provider === 'local'
    ? (isUploadedAvatar ? user.avatar : null)
    : user.avatar;

  return {
    id: user._id,
    user_id: user.user_id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatar,
    roles,
    role,
    role_id: user.role_id?._id || user.role_id,
    provider: user.provider,
    is_verified: user.is_verified,
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    status: user.status,
    warningCount: user.warningCount,
    isBlocked: user.isBlocked,
    accountStatus: user.accountStatus,
    blockedAt: user.blockedAt,
  };
};

const sendResetEmail = async (user, resetToken) => {
  const transporter = createMailer();
  if (!transporter) {
    throw new Error('MAILER_NOT_CONFIGURED');
  }

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const resetUrl = `${frontendUrl}/reset-password/${resetToken}`;

  await transporter.sendMail({
    from: getEmailSender(),
    to: user.email,
    subject: 'ReSellia password reset',
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
        <h2 style="margin-bottom: 12px;">Reset your ReSellia password</h2>
        <p>Click the button below to set a new password for your account. This link expires soon.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="display:inline-block;background:#9a6b2c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;">Reset Password</a>
        </p>
        <p>If the button does not work, paste this link into your browser:</p>
        <p><a href="${resetUrl}">${resetUrl}</a></p>
      </div>
    `,
  });
};

const sendVerificationEmail = async (email, otp) => {
  const transporter = createMailer();
  if (!transporter) {
    throw new Error('MAILER_NOT_CONFIGURED');
  }

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  await transporter.sendMail({
    from: getEmailSender(),
    to: email,
    subject: 'Verify your ReSellia account',
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
        <h2 style="margin-bottom: 12px;">Verify your ReSellia account</h2>
        <p>Enter this OTP to complete your registration:</p>
        <div style="font-size: 28px; letter-spacing: 6px; font-weight: 700; margin: 20px 0;">${otp}</div>
        <p>This code expires soon. If you did not request this account, you can ignore this email.</p>
        <p style="margin-top: 24px; color: #6b5b52;">Open ${frontendUrl} to finish signing up.</p>
      </div>
    `,
  });
};

const sendSellerVerificationEmail = async (email, code) => {
  const transporter = createMailer();
  if (!transporter) {
    throw new Error('MAILER_NOT_CONFIGURED');
  }

  await transporter.sendMail({
    from: getEmailSender(),
    to: email,
    subject: 'Verify your ReSellia seller access',
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
        <h2 style="margin-bottom: 12px;">Verify your seller access</h2>
        <p>Enter this 2-digit code to open your ReSellia Seller Dashboard:</p>
        <div style="font-size: 36px; letter-spacing: 10px; font-weight: 700; margin: 20px 0;">${code}</div>
        <p>This code expires in 10 minutes. If you did not request seller access, you can ignore this email.</p>
      </div>
    `,
  });
};

// @route  POST /api/auth/register
// @desc   Register a new user
router.post(
  '/register',
  [
    body('name').trim().isLength({ min: 2 }).withMessage('Name must be at least 2 characters'),
    body('email').isEmail().withMessage('Please enter a valid email'),
    body('phone')
      .trim()
      .notEmpty()
      .withMessage('Phone number is required')
      .bail()
      .matches(/^01\d{9}$/)
      .withMessage('Phone number must be exactly 11 digits and start with 01'),
    body('pass')
      .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/)
      .withMessage('Password must contain uppercase, lowercase, number, and special character'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { name, email, phone, pass } = req.body;

    try {
      const existing = await User.findOne({ email });
      if (existing) {
        return res.status(400).json({ success: false, message: 'Email already registered' });
      }

      await PendingRegistration.deleteOne({ email });

      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const passwordHash = await bcrypt.hash(pass, 10);
      const otpHash = await bcrypt.hash(otp, 10);
      const pending = await PendingRegistration.create({
        name,
        email,
        phone,
        passwordHash,
        otpHash,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      try {
        await sendVerificationEmail(email, otp);
      } catch (mailErr) {
        await PendingRegistration.deleteOne({ _id: pending._id });
        if (mailErr.message === 'MAILER_NOT_CONFIGURED') {
          return res.status(500).json({
            success: false,
            message: 'Email service is not configured. Please contact support.',
          });
        }
        throw mailErr;
      }

      res.status(200).json({
        success: true,
        verificationId: pending._id,
        message: 'Verification code sent to your email address.',
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/register/verify
// @desc   Verify registration OTP and create user
router.post(
  '/register/verify',
  [
    body('verificationId').notEmpty().withMessage('Verification ID is required'),
    body('otp').isLength({ min: 6, max: 6 }).withMessage('OTP must be 6 digits'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { verificationId, otp } = req.body;

    try {
      const pending = await PendingRegistration.findById(verificationId).select('+passwordHash +otpHash');

      if (!pending) {
        return res.status(400).json({ success: false, message: 'OTP has expired or is invalid.' });
      }

      if (!pending.expiresAt || pending.expiresAt.getTime() < Date.now()) {
        await PendingRegistration.deleteOne({ _id: pending._id });
        return res.status(400).json({ success: false, message: 'OTP has expired or is invalid.' });
      }

      const otpMatches = await bcrypt.compare(otp, pending.otpHash);
      if (!otpMatches) {
        return res.status(400).json({ success: false, message: 'Incorrect OTP. Please try again.' });
      }

      const existing = await User.findOne({ email: pending.email });
      if (existing) {
        await PendingRegistration.deleteOne({ _id: pending._id });
        return res.status(400).json({ success: false, message: 'Email already registered' });
      }

      const buyerRole = await getOrCreateRole('buyer');
      const user = await User.create({
        user_id: createUserId(),
        name: pending.name,
        email: pending.email,
        phone: pending.phone,
        password: pending.passwordHash,
        role_id: buyerRole._id,
        provider: 'local',
        last_activity_at: new Date(),
        is_verified: true,
      });

      await PendingRegistration.deleteOne({ _id: pending._id });
      await populateUserRole(user);

      createNotification({
        recipientRole: 'admin',
        type: 'user_registered',
        title: 'New User Registered',
        message: `${user.name} (${user.email}) registered as a new user.`,
        link: '/admin',
      });

      const token = generateToken(user._id);

      return res.status(201).json({
        success: true,
        token,
        user: buildUserResponse(user),
        message: 'Registration completed successfully.',
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/login
// @desc   Login user
router.post(
  '/login',
  [
    body('email').isEmail().withMessage('Please enter a valid email'),
    body('pass').notEmpty().withMessage('Password is required'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { email, pass } = req.body;

    try {
      const user = await User.findOne({ email }).select('+password').populate('role_id');
      if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      // Self-heal/sync user document if status fields are inconsistent
      if (!user.isBlocked && (user.status === 'Blocked' || user.accountStatus === 'blocked')) {
        user.status = 'Active';
        user.accountStatus = 'active';
        user.warningCount = 0;
        user.blockedAt = null;
        user.blockReason = '';
        await user.save();
      } else if (user.status === 'Active' && user.isBlocked) {
        user.isBlocked = false;
        user.accountStatus = 'active';
        user.warningCount = 0;
        user.blockedAt = null;
        user.blockReason = '';
        await user.save();
      }

      if (!user.password) {
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      const isMatch = await user.matchPassword(pass);
      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      const isBlocked = user.status === 'Blocked' || user.isBlocked || user.accountStatus === 'blocked';
      const isBlockedSeller = isBlocked && user.role_id?.prefix === 'seller';
      if (isBlocked && !isBlockedSeller) {
        return res.status(403).json({
          success: false,
          message: 'Your account has been blocked by the administrator. You cannot log in at this time.'
        });
      }

      user.last_activity_at = new Date();
      await user.save();

      if (user.twoFactorEnabled) {
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        user.twoFactorLoginOtpHash = await bcrypt.hash(otp, 10);
        user.twoFactorLoginOtpExpiresAt = new Date(Date.now() + TWO_FACTOR_OTP_EXPIRY_MS);
        await user.save();

        try {
          await sendTwoFactorLoginEmail(user.email, otp);
        } catch (mailErr) {
          user.twoFactorLoginOtpHash = null;
          user.twoFactorLoginOtpExpiresAt = null;
          await user.save();

          if (mailErr.message === 'MAILER_NOT_CONFIGURED') {
            return res.status(500).json({
              success: false,
              message: 'Email service is not configured. Please contact support.',
            });
          }
          throw mailErr;
        }

        const challengeToken = generateTwoFactorToken(user._id, isBlockedSeller ? 'seller_appeal' : 'login');
        return res.json({
          success: true,
          requiresOtp: true,
          appealOnly: isBlockedSeller,
          requiresPin: true, // Included for backward-compatibility during frontend transition
          challengeToken,
          email: user.email,
          user: buildUserResponse(user),
          message: isBlockedSeller
            ? 'Verification code sent. After verification, you can submit a seller appeal.'
            : 'Verification code sent to your email address.',
        });
      }

      if (isBlockedSeller) {
        return res.json({
          success: true,
          appealOnly: true,
          appealToken: generateSellerAppealToken(user._id),
          message: 'Your seller account is blocked. You can submit an appeal for admin review.',
        });
      }

      return issueLoginResponse(user, res);
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/forgot-password
// @desc   Send password reset link
router.post(
  '/forgot-password',
  [body('email').isEmail().withMessage('Please enter a valid email')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { email } = req.body;

    try {
      const user = await User.findOne({ email });
      if (!user) {
        return res.json({ success: true, message: 'If an account exists, a reset link has been sent.' });
      }

      const resetToken = getResetToken(user._id);
      user.resetPasswordToken = resetToken;
      user.resetPasswordExpire = new Date(Date.now() + 15 * 60 * 1000);
      await user.save();

      try {
        await sendResetEmail(user, resetToken);
      } catch (mailErr) {
        user.resetPasswordToken = null;
        user.resetPasswordExpire = null;
        await user.save();

        if (mailErr.code === 'EAUTH' || mailErr.responseCode === 535) {
          return res.status(500).json({
            success: false,
            message: 'Gmail rejected the SMTP login. Check SMTP_USER and SMTP_PASS, and make sure SMTP_PASS is a valid Gmail app password.',
          });
        }

        throw mailErr;
      }

      return res.json({ success: true, message: 'If an account exists, a reset link has been sent.' });
    } catch (err) {
      console.error('Forgot password error:', err);
      if (err.message === 'MAILER_NOT_CONFIGURED') {
        return res.status(500).json({
          success: false,
          message: 'Email service is not configured. Add SMTP_USER and SMTP_PASS to backend/.env, then restart the backend.',
        });
      }
      if (err.code === 'EAUTH' || err.responseCode === 535) {
        return res.status(500).json({
          success: false,
          message: 'Gmail rejected the SMTP login. Check SMTP_USER and SMTP_PASS, and make sure SMTP_PASS is a valid Gmail app password.',
        });
      }
      return res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/reset-password/:token
// @desc   Reset password using token
router.post(
  '/reset-password/:token',
  [
    body('password')
      .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/)
      .withMessage('Password must contain uppercase, lowercase, number, and special character'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { token } = req.params;
    const { password } = req.body;

    try {
      const decoded = jwt.verify(token, process.env.RESET_PASSWORD_SECRET || process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('+password +resetPasswordToken +resetPasswordExpire');

      if (!user || user.resetPasswordToken !== token || !user.resetPasswordExpire || user.resetPasswordExpire.getTime() < Date.now()) {
        return res.status(400).json({ success: false, message: 'Reset link is invalid or has expired.' });
      }

      user.password = password;
      user.resetPasswordToken = null;
      user.resetPasswordExpire = null;
      await user.save();

      return res.json({ success: true, message: 'Password reset successfully.' });
    } catch (err) {
      console.error('Reset password error:', err);
      return res.status(400).json({ success: false, message: 'Reset link is invalid or has expired.' });
    }
  }
);

// @route  GET /api/auth/me
// @desc   Get current logged-in user
router.get('/me', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).populate({ path: 'role_id' });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    if (!user.isBlocked && (user.status === 'Blocked' || user.accountStatus === 'blocked')) {
      user.status = 'Active';
      user.accountStatus = 'active';
      user.warningCount = 0;
      user.blockedAt = null;
      user.blockReason = '';
    } else if (user.status === 'Active' && user.isBlocked) {
      user.isBlocked = false;
      user.accountStatus = 'active';
      user.warningCount = 0;
      user.blockedAt = null;
      user.blockReason = '';
    }
    user.last_activity_at = new Date();
    await user.save();
    res.json({
      success: true,
      user: buildUserResponse(user),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Keep online presence current while an authenticated dashboard is open.
router.post('/activity', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const user = await markUserActive(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('Update activity error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

router.post('/logout', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user.id, { last_activity_at: null });
    return res.json({ success: true });
  } catch (err) {
    console.error('Logout activity error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  PUT /api/auth/update-profile
// @desc   Update user profile
router.put(
  '/update-profile',
  require('../middleware/authMiddleware'),
  [
    body('name').optional().trim().isLength({ min: 2 }).withMessage('Name must be at least 2 characters'),
    body('email').optional().isEmail().withMessage('Please enter a valid email'),
    body('phone')
      .trim()
      .notEmpty()
      .withMessage('Phone number is required')
      .bail()
      .matches(/^01\d{9}$/)
      .withMessage('Phone number must be exactly 11 digits and start with 01'),
  ],
  async (req, res) => {
    console.log('Update profile request received');
    console.log('User ID:', req.user?.id);
    console.log('Request body:', req.body);

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('Validation errors:', errors.array());
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { name, email, phone } = req.body;

    try {
      const user = await User.findById(req.user.id).populate([{ path: 'roles' }, { path: 'role_id' }]);
      console.log('User found:', !!user);

      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      // Check if new email is already taken
      if (email && email !== user.email) {
        const existing = await User.findOne({ email });
        if (existing) {
          console.log('Email already in use:', email);
          return res.status(400).json({ success: false, message: 'Email already in use' });
        }
        user.email = email;
      }

      if (name) {
        user.name = name;
      }

      user.phone = phone;

      await user.save();
      console.log('User saved successfully');

      res.json({
        success: true,
        message: 'Profile updated successfully',
        user: buildUserResponse(user),
      });
    } catch (err) {
      console.error('Profile update error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  GET /api/auth/google
// @desc   Google OAuth login
const passport = require('passport');
router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

// @route  GET /api/auth/google/callback
// @desc   Google OAuth callback
router.get('/google/callback', passport.authenticate('google', { failureRedirect: '/login' }), async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  return res.redirect(await getOAuthLoginRedirect('Google', req.user._id, frontendUrl));
});

// @route  GET /api/auth/facebook
// @desc   Facebook OAuth login
router.get('/facebook', passport.authenticate('facebook'));

// @route  GET /api/auth/facebook/callback
// @desc   Facebook OAuth callback
router.get('/facebook/callback', passport.authenticate('facebook', { failureRedirect: '/login' }), async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  return res.redirect(await getOAuthLoginRedirect('Facebook', req.user._id, frontendUrl));
});

// @route  GET /api/auth/github
// @desc   GitHub OAuth login
router.get('/github', passport.authenticate('github', { scope: ['user:email'] }));

// @route  GET /api/auth/github/callback
// @desc   GitHub OAuth callback
router.get('/github/callback', passport.authenticate('github', { failureRedirect: '/login' }), async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  return res.redirect(await getOAuthLoginRedirect('GitHub', req.user._id, frontendUrl));
});

// @route  POST /api/auth/upload-avatar
// @desc   Upload user avatar
router.post(
  '/upload-avatar',
  require('../middleware/authMiddleware'),
  upload.single('avatar'),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No file uploaded' });
      }

      const user = await User.findById(req.user.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      // Store the file path
      const avatarUrl = `/uploads/image/${req.file.filename}`;
      user.avatar = avatarUrl;
      await user.save();

      res.json({
        success: true,
        message: 'Avatar uploaded successfully',
        user: buildUserResponse(user),
      });
    } catch (err) {
      console.error('Avatar upload error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/change-password
// @desc   Change user password
router.post(
  '/change-password',
  require('../middleware/authMiddleware'),
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { currentPassword, newPassword } = req.body;

    try {
      const user = await User.findById(req.user.id).select('+password');

      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      // Verify current password
      const isMatch = await user.matchPassword(currentPassword);
      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect' });
      }

      // Update password
      user.password = newPassword;
      await user.save();

      res.json({
        success: true,
        message: 'Password changed successfully',
      });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/2fa/request-enable
// @desc   Send OTP to start enabling 2FA
router.post('/2fa/request-enable', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+twoFactorSetupOtpHash +twoFactorSetupOtpExpiresAt');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.twoFactorEnabled) {
      return res.status(400).json({ success: false, message: 'Two-factor authentication is already enabled.' });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    user.twoFactorSetupOtpHash = await bcrypt.hash(otp, 10);
    user.twoFactorSetupOtpExpiresAt = new Date(Date.now() + TWO_FACTOR_OTP_EXPIRY_MS);
    await user.save();

    try {
      await sendTwoFactorEmail(user.email, otp);
    } catch (mailErr) {
      user.twoFactorSetupOtpHash = null;
      user.twoFactorSetupOtpExpiresAt = null;
      await user.save();

      if (mailErr.message === 'MAILER_NOT_CONFIGURED') {
        return res.status(500).json({
          success: false,
          message: 'Email service is not configured. Please contact support.',
        });
      }

      throw mailErr;
    }

    return res.json({
      success: true,
      message: 'Verification code sent to your email address.',
    });
  } catch (err) {
    console.error('Request 2FA enable error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  POST /api/auth/2fa/verify-enable-otp
// @desc   Verify 2FA setup OTP and enable 2FA
router.post(
  '/2fa/verify-enable-otp',
  require('../middleware/authMiddleware'),
  [body('otp').isLength({ min: 6, max: 6 }).withMessage('OTP must be 6 digits')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { otp } = req.body;

    try {
      const user = await User.findById(req.user.id).select('+twoFactorSetupOtpHash +twoFactorSetupOtpExpiresAt');

      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      if (user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: 'Two-factor authentication is already enabled.' });
      }

      if (!user.twoFactorSetupOtpHash || !user.twoFactorSetupOtpExpiresAt || user.twoFactorSetupOtpExpiresAt.getTime() < Date.now()) {
        return res.status(400).json({ success: false, message: 'OTP has expired or is invalid.' });
      }

      const otpMatches = await bcrypt.compare(otp, user.twoFactorSetupOtpHash);
      if (!otpMatches) {
        return res.status(400).json({ success: false, message: 'Incorrect OTP. Please try again.' });
      }

      user.twoFactorSetupOtpHash = null;
      user.twoFactorSetupOtpExpiresAt = null;
      user.twoFactorEnabled = true;
      await user.save();

      await populateUserRole(user);

      return res.json({
        success: true,
        user: buildUserResponse(user),
        message: 'Two-factor authentication enabled successfully.',
      });
    } catch (err) {
      console.error('Verify 2FA OTP error:', err);
      return res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// @route  POST /api/auth/2fa/disable
// @desc   Disable 2FA
router.post('/2fa/disable', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('+twoFactorSetupOtpHash +twoFactorSetupOtpExpiresAt +twoFactorLoginOtpHash +twoFactorLoginOtpExpiresAt');

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSetupOtpHash = null;
    user.twoFactorSetupOtpExpiresAt = null;
    user.twoFactorLoginOtpHash = null;
    user.twoFactorLoginOtpExpiresAt = null;
    await user.save();

    await populateUserRole(user);

    return res.json({
      success: true,
      user: buildUserResponse(user),
      message: 'Two-factor authentication disabled successfully.',
    });
  } catch (err) {
    console.error('Disable 2FA error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  POST /api/auth/2fa/verify-login-otp
// @desc   Complete login after Email OTP verification
router.post(
  ['/2fa/verify-login-otp', '/2fa/verify-pin'],
  [
    body('challengeToken').notEmpty().withMessage('Challenge token is required'),
    body('otp').optional(),
    body('pin').optional(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { challengeToken } = req.body;
    const otp = req.body.otp || req.body.pin;

    if (!otp || !/^\d{6}$/.test(String(otp).trim())) {
      return res.status(400).json({ success: false, message: 'Enter a valid 6-digit verification code.' });
    }

    try {
      const decoded = jwt.verify(challengeToken, process.env.JWT_SECRET);
      if (!['login', 'seller_appeal'].includes(decoded.purpose)) {
        return res.status(400).json({ success: false, message: 'Challenge token is invalid or expired.' });
      }

      const user = await User.findById(decoded.id)
        .select('+twoFactorLoginOtpHash +twoFactorLoginOtpExpiresAt')
        .populate('role_id');

      if (!user || !user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: 'Two-factor authentication is not enabled for this account.' });
      }

      if (!user.twoFactorLoginOtpHash || !user.twoFactorLoginOtpExpiresAt || user.twoFactorLoginOtpExpiresAt.getTime() < Date.now()) {
        return res.status(400).json({ success: false, message: 'Verification code has expired. Please log in again.' });
      }

      const otpMatches = await bcrypt.compare(String(otp).trim(), user.twoFactorLoginOtpHash);
      if (!otpMatches) {
        return res.status(401).json({ success: false, message: 'Incorrect verification code. Please try again.' });
      }

      user.twoFactorLoginOtpHash = null;
      user.twoFactorLoginOtpExpiresAt = null;
      await user.save();

      const isBlocked = user.status === 'Blocked' || user.isBlocked || user.accountStatus === 'blocked';
      if (decoded.purpose === 'seller_appeal' && isBlocked && user.role_id?.prefix === 'seller') {
        return res.json({
          success: true,
          appealOnly: true,
          appealToken: generateSellerAppealToken(user._id),
          message: 'Your seller account is blocked. You can submit an appeal for admin review.',
        });
      }
      if (isBlocked) {
        return res.status(403).json({ success: false, message: 'Your account has been blocked by the administrator.' });
      }

      return issueLoginResponse(user, res);
    } catch (err) {
      console.error('Verify login OTP error:', err);
      return res.status(400).json({ success: false, message: 'Challenge token is invalid or expired.' });
    }
  }
);

// @route  POST /api/auth/2fa/resend-login-otp
// @desc   Resend login OTP email
router.post(
  '/2fa/resend-login-otp',
  [body('challengeToken').notEmpty().withMessage('Challenge token is required')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { challengeToken } = req.body;

    try {
      const decoded = jwt.verify(challengeToken, process.env.JWT_SECRET);
      if (!['login', 'seller_appeal'].includes(decoded.purpose)) {
        return res.status(400).json({ success: false, message: 'Challenge token is invalid or expired.' });
      }

      const user = await User.findById(decoded.id).select('+twoFactorLoginOtpHash +twoFactorLoginOtpExpiresAt');

      if (!user || !user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: 'Two-factor authentication is not enabled for this account.' });
      }

      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      user.twoFactorLoginOtpHash = await bcrypt.hash(otp, 10);
      user.twoFactorLoginOtpExpiresAt = new Date(Date.now() + TWO_FACTOR_OTP_EXPIRY_MS);
      await user.save();

      try {
        await sendTwoFactorLoginEmail(user.email, otp);
      } catch (mailErr) {
        user.twoFactorLoginOtpHash = null;
        user.twoFactorLoginOtpExpiresAt = null;
        await user.save();

        if (mailErr.message === 'MAILER_NOT_CONFIGURED') {
          return res.status(500).json({
            success: false,
            message: 'Email service is not configured. Please contact support.',
          });
        }
        throw mailErr;
      }

      return res.json({
        success: true,
        message: 'Verification code resent to your email address.',
      });
    } catch (err) {
      console.error('Resend 2FA login OTP error:', err);
      return res.status(400).json({ success: false, message: 'Challenge token is invalid or expired.' });
    }
  }
);

// @route  GET /api/auth/public-settings
// @desc   Get public marketplace settings (no auth required for Home, Footer, Checkout, etc.)
router.get('/public-settings', async (req, res) => {
  try {
    const Settings = require('../models/Settings');
    let settings = await Settings.findOne().sort({ updatedAt: -1 });

    if (!settings) {
      settings = {
        websiteName: 'ReSellia Marketplace',
        websiteEmail: 'support@resellia.com',
        websitePhone: '+880 1700-000000',
        websiteAddress: 'Taltola Sylhet, Bangladesh',
        currency: 'BDT',
        timezone: 'Asia/Dhaka',
        domesticRate: 60,
        expressRate: 120,
        internationalRate: 120,
        freeShippingThreshold: 5000,
        freeShippingEnabled: true,
        taxEnabled: true,
        defaultTaxRate: 8.5,
        taxType: 'sales_tax',
        compoundTax: false,
        defaultLanguage: 'en',
        supportedLanguages: ['en', 'bn', 'es', 'fr', 'de'],
        primaryCurrency: 'BDT',
        supportedCurrencies: ['USD', 'BDT', 'EUR', 'GBP', 'CAD'],
        dateFormat: 'MM/DD/YYYY',
        platformCommissionRate: 10,
        sellerConditions: [
          'Provide valid government-issued identification.',
          'Agree to platform transaction fees (10% commission on each sale).',
          'Upload high-quality, authentic product images matching the items.',
          'Ensure listing descriptions accurately state material, weight, purity, and condition.',
        ],
      };
    }

    res.json({
      success: true,
      data: settings,
    });
  } catch (err) {
    console.error('Get public settings error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  GET /api/auth/settings
// @desc   Get user settings
router.get('/settings', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const Settings = require('../models/Settings');

    let settings = await Settings.findOne({ user_id: req.user.id });

    if (!settings) {
      // Create default settings for user
      settings = await Settings.create({ user_id: req.user.id });
    } else {
      let modified = false;
      if (!Array.isArray(settings.supportedCurrencies)) {
        settings.supportedCurrencies = ['USD', 'BDT', 'EUR', 'GBP', 'CAD'];
        modified = true;
      } else if (!settings.supportedCurrencies.includes('BDT')) {
        settings.supportedCurrencies.push('BDT');
        modified = true;
      }
      if (!Array.isArray(settings.supportedLanguages) || settings.supportedLanguages.length === 0) {
        settings.supportedLanguages = ['en', 'bn', 'es', 'fr', 'de'];
        modified = true;
      }
      if (modified) {
        await settings.save();
      }
    }

    res.json({
      success: true,
      data: settings,
    });

  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  PUT /api/auth/settings
// @desc   Update user settings
router.put('/settings', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const Settings = require('../models/Settings');
    let settings = await Settings.findOne({ user_id: req.user.id });

    if (!settings) {
      settings = new Settings({ user_id: req.user.id });
    }

    // Array fields
    const arrayFields = ['sellerConditions', 'supportedLanguages', 'supportedCurrencies'];
    for (const field of arrayFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        if (!Array.isArray(req.body[field])) {
          return res.status(400).json({ success: false, message: `${field} must be an array of strings` });
        }
        req.body[field] = req.body[field].map(c => String(c).trim()).filter(Boolean);
      }
    }

    // Boolean fields
    const booleanFields = ['freeShippingEnabled', 'taxEnabled', 'compoundTax'];
    for (const field of booleanFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field) && typeof req.body[field] !== 'boolean') {
        return res.status(400).json({ success: false, message: `${field} must be a boolean value` });
      }
    }

    // Numeric fields
    const numericFields = ['domesticRate', 'expressRate', 'internationalRate', 'freeShippingThreshold', 'defaultTaxRate', 'platformCommissionRate'];
    for (const field of numericFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        const numericValue = Number(req.body[field]);
        if (!Number.isFinite(numericValue)) {
          return res.status(400).json({ success: false, message: `${field} must be a valid number` });
        }
        if (numericValue < 0) {
          return res.status(400).json({ success: false, message: `${field} must be greater than or equal to 0` });
        }
        req.body[field] = numericValue;
      }
    }

    // Sync expressRate with internationalRate
    if (Object.prototype.hasOwnProperty.call(req.body, 'expressRate')) {
      req.body.internationalRate = req.body.expressRate;
    } else if (Object.prototype.hasOwnProperty.call(req.body, 'internationalRate')) {
      req.body.expressRate = req.body.internationalRate;
    }

    // Update settings with request body
    Object.assign(settings, req.body);
    settings.updated_at = new Date();

    await settings.save();

    res.json({
      success: true,
      message: 'Settings updated successfully',
      data: settings,
    });
  } catch (err) {
    console.error('Update settings error:', err);
    if (err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  GET /api/auth/admin/user-stats
// @desc   Get aggregate buyer and seller totals for the admin dashboard
// @access Private (Admin only)
router.get('/admin/user-stats', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.id).populate('role_id');
    if (!currentUser || currentUser.role_id?.prefix !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied: Admin only' });
    }

    const roleCounts = await User.aggregate([
      {
        $lookup: {
          from: Role.collection.name,
          localField: 'role_id',
          foreignField: '_id',
          as: 'role',
        },
      },
      { $unwind: '$role' },
      { $match: { 'role.prefix': { $in: ['buyer', 'seller'] } } },
      { $group: { _id: '$role.prefix', count: { $sum: 1 } } },
    ]);

    const counts = roleCounts.reduce(
      (summary, entry) => ({ ...summary, [entry._id]: entry.count }),
      { buyer: 0, seller: 0 },
    );
    const total = counts.buyer + counts.seller;
    const buyersTotal = total;
    const percentage = (count) => (total > 0 ? Math.round((count / total) * 100) : 0);

    return res.json({
      success: true,
      data: {
        total,
        buyers: buyersTotal,
        sellers: counts.seller,
        buyerPercentage: percentage(buyersTotal),
        sellerPercentage: percentage(counts.seller),
      },
    });
  } catch (err) {
    console.error('Get admin user stats error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  GET /api/auth/users
// @desc   Get all non-admin users (Buyers & Sellers)
// @access Private (Admin only)
router.get('/users', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.id).populate('role_id');
    if (!currentUser || !currentUser.role_id || currentUser.role_id.prefix !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied: Admin only' });
    }

    const [users, roles] = await Promise.all([
      User.find().populate('role_id').lean(),
      Role.find().select('prefix').lean(),
    ]);
    const onlineCutoff = Date.now() - ONLINE_WINDOW_MS;

    // Fetch products and reviews to compute seller ratings & review counts
    let productToSellerMap = new Map();
    let sellerReviewStats = new Map();

    try {
      const allProducts = await Product.find().select('_id user_id').lean();
      const allReviews = await Review.find().select('product_id rating').lean();

      allProducts.forEach((p) => {
        if (p.user_id) {
          productToSellerMap.set(String(p._id), String(p.user_id));
        }
      });

      allReviews.forEach((r) => {
        const sellerId = productToSellerMap.get(String(r.product_id));
        if (sellerId) {
          const current = sellerReviewStats.get(sellerId) || { sum: 0, count: 0 };
          current.sum += (r.rating || 5);
          current.count += 1;
          sellerReviewStats.set(sellerId, current);
        }
      });
    } catch (err) {
      console.error('Error computing seller review stats:', err);
    }

    const nonAdmins = getAdminUserDirectory(users, buildRolePrefixMap(roles))
      .map((u) => {
        const stats = sellerReviewStats.get(String(u._id)) || { sum: 0, count: 0 };
        const totalReviews = stats.count;
        const averageRating = totalReviews > 0 ? Number((stats.sum / totalReviews).toFixed(1)) : 0;
        return {
          ...u,
          is_active: Boolean(u.last_activity_at && new Date(u.last_activity_at).getTime() >= onlineCutoff),
          averageRating,
          totalReviews,
        };
      })
      .sort((a, b) => {
        const isASeller = a.role_id?.prefix === 'seller';
        const isBSeller = b.role_id?.prefix === 'seller';
        if (isASeller && isBSeller) {
          if (b.averageRating !== a.averageRating) {
            return b.averageRating - a.averageRating;
          }
          return b.totalReviews - a.totalReviews;
        }
        return 0;
      });

    res.json({
      success: true,
      data: nonAdmins,
    });
  } catch (err) {
    console.error('Get users error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  DELETE /api/auth/users/:id
// @desc   Delete a user
// @access Private (Admin only)
router.delete('/users/:id', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.id).populate('role_id');
    if (!currentUser || !currentUser.role_id || currentUser.role_id.prefix !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied: Admin only' });
    }

    const userIdToDelete = req.params.id;

    if (userIdToDelete === req.user.id) {
      return res.status(400).json({ success: false, message: 'Cannot delete yourself' });
    }

    const userToDelete = await User.findById(userIdToDelete);
    if (!userToDelete) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    await User.findByIdAndDelete(userIdToDelete);

    res.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  PUT /api/auth/users/:id
// @desc   Update a user (status, phone, verification)
// @access Private (Admin only)
router.put('/users/:id', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.id).populate('role_id');
    if (!currentUser || !currentUser.role_id || currentUser.role_id.prefix !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied: Admin only' });
    }

    const targetUser = await User.findById(req.params.id).populate('role_id');
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const wasBlocked = targetUser.status === 'Blocked';

    const { name, phone, is_verified, status } = req.body;
    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (phone !== undefined) updateData.phone = phone;
    if (is_verified !== undefined) updateData.is_verified = Boolean(is_verified);
    if (status !== undefined) {
      updateData.status = status;
      if (status === 'Inactive' || status === 'Blocked') {
        updateData.last_activity_at = new Date(0);
      }
    }

    const updatedUser = await User.findByIdAndUpdate(req.params.id, { $set: updateData }, { new: true }).populate('role_id').lean();

    // If status is set to Blocked, invoke seller block workflow (product hiding, active order cancellations, refunds); if unblocked, restore products
    if (updateData.status === 'Blocked') {
      await handleSellerBlock(req.params.id, req.body.reason || 'Blocked by Admin');
    } else if (wasBlocked && (updateData.status === 'Active' || updateData.status === 'Inactive')) {
      await unblockSellerProducts(req.params.id);
    }

    let successMessage = 'User updated successfully';
    let showConfirmation = false;

    if (wasBlocked && updateData.status === 'Active' && updatedUser.role_id?.prefix === 'seller') {
      successMessage = 'Seller account has been successfully unblocked.';
      showConfirmation = true;
      try {
        const transporter = createMailer();
        if (!transporter) throw new Error('MAILER_NOT_CONFIGURED');
        await transporter.sendMail({
          from: getEmailSender(),
          to: updatedUser.email,
          subject: 'Your Account Has Been Unblocked',
          html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
              <h2 style="margin-bottom: 12px;">Account Unblocked</h2>
              <p>Your seller account has been unblocked by the administrator. You can now log in to your account and continue using the platform.</p>
              <p>Thank you,<br/>ReSellia Team</p>
            </div>
          `
        });
      } catch (err) {
        console.error('Unblock email sending failed:', err);
        successMessage = 'Seller account has been successfully unblocked, but the email notification could not be sent.';
      }
    } else if (!wasBlocked && updateData.status === 'Blocked' && updatedUser.role_id?.prefix === 'seller') {
      successMessage = 'Seller account has been successfully blocked.';
      showConfirmation = true;
      try {
        const transporter = createMailer();
        if (!transporter) throw new Error('MAILER_NOT_CONFIGURED');
        await transporter.sendMail({
          from: getEmailSender(),
          to: updatedUser.email,
          subject: 'Your Account Has Been Blocked',
          html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #2a211d;">
              <h2 style="margin-bottom: 12px;">Account Blocked</h2>
              <p>Your seller account has been blocked by the administrator due to policy violations or other issues. You cannot log in at this time.</p>
              <p>If you believe this is a mistake, please contact support.</p>
              <p>Thank you,<br/>ReSellia Team</p>
            </div>
          `
        });
      } catch (err) {
        console.error('Block email sending failed:', err);
        successMessage = 'Seller account has been successfully blocked, but the email notification could not be sent.';
      }
    }

    res.json({
      success: true,
      data: updatedUser,
      message: successMessage,
      showConfirmation,
    });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  GET /api/auth/seller-conditions
// @desc   Get seller conditions set by admin
// @access Public/Private
router.get('/seller-conditions', async (req, res) => {
  try {
    const Settings = require('../models/Settings');
    const adminRole = await Role.findOne({ prefix: 'admin' });
    let conditions = [
      'Must be at least 18 years old.',
      'Provide valid government-issued identification.',
      'Agree to platform transaction fees (10% commission on each sale).',
      'Upload high-quality, authentic product images matching the items.',
      'Ensure listing descriptions accurately state material, weight, purity, and condition.'
    ];

    if (adminRole) {
      const adminUser = await User.findOne({ role_id: adminRole._id }).populate('role_id');
      if (adminUser) {
        const adminSettings = await Settings.findOne({ user_id: adminUser._id });
        if (adminSettings && adminSettings.sellerConditions && adminSettings.sellerConditions.length > 0) {
          conditions = adminSettings.sellerConditions;
        }
      }
    }

    res.json({ success: true, data: conditions });
  } catch (err) {
    console.error('Get seller conditions error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route  POST /api/auth/become-seller
// @desc   Send a verification code before granting seller access
// @access Private
router.post('/become-seller', require('../middleware/authMiddleware'), async (req, res) => {
  try {
    const sellerRole = await getOrCreateRole('seller');
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.role_id && user.role_id.toString() === sellerRole._id.toString()) {
      return res.status(409).json({ success: false, message: 'This account already has seller access.' });
    }

    const existing = await PendingSellerVerification.findOne({ user_id: user._id });
    if (existing && existing.lastSentAt.getTime() + SELLER_CODE_RESEND_MS > Date.now()) {
      const retryAfter = Math.ceil((existing.lastSentAt.getTime() + SELLER_CODE_RESEND_MS - Date.now()) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: `Please wait ${retryAfter} seconds before requesting another code.`,
      });
    }

    const code = String(require('crypto').randomInt(10, 100));
    const codeHash = await bcrypt.hash(code, 10);
    const pending = await PendingSellerVerification.findOneAndUpdate(
      { user_id: user._id },
      {
        codeHash,
        attempts: 0,
        lastSentAt: new Date(),
        expiresAt: new Date(Date.now() + SELLER_CODE_EXPIRY_MS),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    try {
      await sendSellerVerificationEmail(user.email, code);
    } catch (mailErr) {
      await PendingSellerVerification.deleteOne({ _id: pending._id });
      if (mailErr.message === 'MAILER_NOT_CONFIGURED') {
        return res.status(500).json({
          success: false,
          message: 'Email service is not configured. Please contact support.',
        });
      }
      throw mailErr;
    }

    const [localPart, domain] = user.email.split('@');
    const maskedEmail = `${localPart.slice(0, 2)}${'*'.repeat(Math.max(localPart.length - 2, 1))}@${domain}`;

    return res.json({
      success: true,
      message: 'A 2-digit verification code was sent to your email.',
      maskedEmail,
      expiresInSeconds: SELLER_CODE_EXPIRY_MS / 1000,
    });
  } catch (err) {
    console.error('Request seller verification error:', err);
    return res.status(500).json({ success: false, message: 'Unable to send verification code.' });
  }
});

// @route  POST /api/auth/become-seller/verify
// @desc   Verify the emailed code and grant seller access
// @access Private
router.post(
  '/become-seller/verify',
  require('../middleware/authMiddleware'),
  [body('code').matches(/^\d{2}$/).withMessage('Verification code must be exactly 2 digits')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    try {
      const pending = await PendingSellerVerification.findOne({ user_id: req.user.id }).select('+codeHash');
      if (!pending || !pending.expiresAt || pending.expiresAt.getTime() < Date.now()) {
        if (pending) await PendingSellerVerification.deleteOne({ _id: pending._id });
        return res.status(400).json({ success: false, message: 'Verification code has expired. Request a new code.' });
      }

      if (pending.attempts >= SELLER_CODE_MAX_ATTEMPTS) {
        await PendingSellerVerification.deleteOne({ _id: pending._id });
        return res.status(429).json({ success: false, message: 'Too many incorrect attempts. Request a new code.' });
      }

      const codeMatches = await bcrypt.compare(req.body.code, pending.codeHash);
      if (!codeMatches) {
        pending.attempts += 1;
        const attemptsRemaining = SELLER_CODE_MAX_ATTEMPTS - pending.attempts;
        if (attemptsRemaining === 0) {
          await PendingSellerVerification.deleteOne({ _id: pending._id });
        } else {
          await pending.save();
        }
        return res.status(400).json({
          success: false,
          message: attemptsRemaining > 0
            ? `Incorrect verification code. ${attemptsRemaining} attempt${attemptsRemaining === 1 ? '' : 's'} remaining.`
            : 'Too many incorrect attempts. Request a new code.',
        });
      }

      const sellerRole = await getOrCreateRole('seller');
      const user = await User.findById(req.user.id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      user.role_id = sellerRole._id;
      await user.save();
      await PendingSellerVerification.deleteOne({ _id: pending._id });
      await populateUserRole(user);

      return res.json({
        success: true,
        message: 'Email verified. Seller access granted.',
        user: buildUserResponse(user),
      });
    } catch (err) {
      console.error('Verify seller code error:', err);
      return res.status(500).json({ success: false, message: 'Unable to verify seller access.' });
    }
  }
);

module.exports = router;
module.exports = router;
