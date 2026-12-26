const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema(
  {
    icon: { type: String },
    title: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true },
    status: { type: String, default: '1' },
    type_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Type', required: true },
  },
  { timestamps: false }
);

module.exports = mongoose.model('Category', categorySchema);
