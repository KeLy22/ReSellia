const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // 1. General Settings
    websiteName: { type: String, default: 'ReSellia Marketplace' },
    websiteEmail: { type: String, default: 'support@resellia.com' },
    websitePhone: { type: String, default: '+880 1700-000000' },
    websiteAddress: { type: String, default: 'Taltola Sylhet, Bangladesh' },
    currency: { type: String, default: 'BDT' },
    timezone: { type: String, default: 'Asia/Dhaka' },

    // 2. Shipping Settings
    domesticRate: { type: mongoose.Schema.Types.Decimal128, default: 60 },
    expressRate: { type: mongoose.Schema.Types.Decimal128, default: 120 },
    internationalRate: { type: mongoose.Schema.Types.Decimal128, default: 120 },
    freeShippingThreshold: { type: mongoose.Schema.Types.Decimal128, default: 5000 },
    freeShippingEnabled: { type: Boolean, default: true },

    // 3. Tax Settings
    taxEnabled: { type: Boolean, default: true },
    defaultTaxRate: { type: mongoose.Schema.Types.Decimal128, default: 8.5 },
    taxType: { type: String, default: 'sales_tax' },
    compoundTax: { type: Boolean, default: false },

    // 4. Localization Settings
    defaultLanguage: { type: String, default: 'en' },
    supportedLanguages: { type: [String], default: ['en', 'bn', 'es', 'fr', 'de'] },
    primaryCurrency: { type: String, default: 'BDT' },
    supportedCurrencies: { type: [String], default: ['USD', 'BDT', 'EUR', 'GBP', 'CAD'] },
    dateFormat: { type: String, default: 'MM/DD/YYYY' },

    // 5. Seller Conditions & Platform Commission Rate
    platformCommissionRate: { type: mongoose.Schema.Types.Decimal128, default: 10 },
    sellerConditions: {
      type: [String],
      default: [
        'Provide valid government-issued identification.',
        'Agree to platform transaction fees (10% commission on each sale).',
        'Upload high-quality, authentic product images matching the items.',
        'Ensure listing descriptions accurately state material, weight, purity, and condition.',
      ],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Settings', settingsSchema);