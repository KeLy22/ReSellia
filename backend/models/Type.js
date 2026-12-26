const mongoose = require('mongoose');

const typeSchema = new mongoose.Schema(
  {
    icon: { type: String },
    title: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true },
    status: { type: String, default: '1' },
    brand_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true },
  },
  { timestamps: false }
);

module.exports = mongoose.model('Type', typeSchema);
