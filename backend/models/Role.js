const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema(
  {
    prefix: {
      type: String,
      required: [true, 'Role prefix is required'],
      unique: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['0', '1'],
      default: '1',
      description: '0 = inactive, 1 = default/active',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Role', roleSchema);
