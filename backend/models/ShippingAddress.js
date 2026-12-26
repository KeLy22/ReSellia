const mongoose = require('mongoose');

const shippingAddressSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    full_name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true },
    address_line_1: { type: String, required: true, trim: true, maxlength: 250 },
    address_line_2: { type: String, default: null, trim: true, maxlength: 250 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    district: { type: String, default: null, trim: true, maxlength: 100 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    postal_area: { type: String, default: null, trim: true, maxlength: 100 },
    postal_code: { type: String, default: null, trim: true, maxlength: 20 },
    country: { type: String, required: true, trim: true },
  },
  { timestamps: false }
);

module.exports = mongoose.model('ShippingAddress', shippingAddressSchema);