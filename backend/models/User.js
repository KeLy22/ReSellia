const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    user_id: {
      type: String,
      unique: true,
      sparse: true,
      default: () => new mongoose.Types.ObjectId().toString(),
      trim: true,
    },
    role_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      required: [true, 'Role is required'],
    },
    provider: {
      type: String,
      enum: ['local', 'google', 'facebook', 'github'],
      default: 'local',
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    facebookId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    githubId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: 2,
      maxlength: 50,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    password: {
      type: String,
      minlength: 6,
      select: false,
      required: function () {
        return !this.provider || this.provider === 'local';
      },
    },
    avatar: {
      type: String,
    },
    phone: {
      type: String,
      trim: true,
    },
    is_verified: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Blocked'],
      default: 'Active',
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    last_activity_at: {
      type: Date,
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordExpire: {
      type: Date,
    },
    twoFactorSetupOtpHash: {
      type: String,
      select: false,
    },
    twoFactorSetupOtpExpiresAt: {
      type: Date,
    },
    twoFactorLoginOtpHash: {
      type: String,
      select: false,
    },
    twoFactorLoginOtpExpiresAt: {
      type: Date,
    },
    // Seller warning / block system (NLP-driven)
    warningCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    reviewAbuseWarningCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isBlocked: {
      type: Boolean,
      default: false,
    },
    accountStatus: {
      type: String,
      enum: ['active', 'warned', 'blocked'],
      default: 'active',
    },
    blockedAt: {
      type: Date,
      default: null,
    },
    blockReason: {
      type: String,
      default: '',
    },
    blockRecords: [
      {
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
        invoiceNo: { type: String },
        buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        totalAmount: { type: Number },
        paymentMethod: { type: String },
        paymentStatus: { type: String },
        refundStatus: { type: String },
        refundAmount: { type: Number },
        cancelledAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.password) return next();
  if (!this.isModified('password')) return next();
  if (/^\$2[aby]\$\d{2}\$/.test(this.password)) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return false;
  return bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
