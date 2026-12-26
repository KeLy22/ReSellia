const mongoose = require('mongoose');

const orderStatusSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    description: { type: String, default: '', trim: true },
  },
  { timestamps: false }
);

module.exports = mongoose.model('OrderStatus', orderStatusSchema);