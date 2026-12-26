const mongoose = require('mongoose');

const brandSchema = new mongoose.Schema(
  {
    icon: { type: String },
    title: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true },
    status: { type: String, default: '1' }, // 0: inactive, 1: active
  },
  { timestamps: false }
);

module.exports = mongoose.model('Brand', brandSchema);
