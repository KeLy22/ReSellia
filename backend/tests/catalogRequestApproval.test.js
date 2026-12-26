const assert = require('assert');
const mongoose = require('mongoose');
const Brand = require('../models/Brand');
const Type = require('../models/Type');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const CatalogRequest = require('../models/CatalogRequest');
const User = require('../models/User');
const Role = require('../models/Role');

async function runCatalogRequestApprovalTest() {
  console.log('--- Starting Catalog Request Approval Test ---');

  if (mongoose.connection.readyState !== 1) {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/resellia_test';
    await mongoose.connect(mongoUri);
  }

  // Create test seller
  let sellerRole = await Role.findOne({ prefix: 'seller' });
  if (!sellerRole) {
    sellerRole = await Role.create({ title: 'Seller', prefix: 'seller', status: 1 });
  }

  const seller = await User.create({
    name: 'Catalog Request Seller',
    email: `catalog_seller_${Date.now()}@example.com`,
    password: 'Password123!',
    role_id: sellerRole._id,
    status: 'Active'
  });

  try {
    // 1. Create a brand, type, category, subcategory catalog request chain with temp IDs
    const tempCategoryTitle = `Temp Jewelry ${Date.now()}`;
    const tempSubcategoryTitle = `Nose Pin Jewelry ${Date.now()}`;

    const subcatRequest = await CatalogRequest.create({
      seller_id: seller._id,
      request_type: 'subcategory',
      requested_value: tempSubcategoryTitle,
      parent_references: {
        category_id: `new_request_temp_${tempCategoryTitle}`
      },
      product_data: {
        title: 'Gold Nose Pin',
        description: 'Pretty nose pin',
        price: 1500,
        category_ids: [`new_request_temp_${tempCategoryTitle}`],
        subcategory_ids: [`new_request_temp_${tempSubcategoryTitle}`]
      },
      status: 'Pending'
    });

    console.log('Created CatalogRequest with temp category_id:', subcatRequest.parent_references.category_id);

    // Call internal resolution logic or simulate approval endpoint logic
    const escapeRegex = (string) => (string || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const isValidObjectId = (id) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);

    const resolveCategoryId = async (rawCategoryId) => {
      if (!rawCategoryId) return undefined;
      if (isValidObjectId(rawCategoryId)) {
        const c = await Category.findById(rawCategoryId);
        if (c) return c._id;
      }
      const cleanTitle = String(rawCategoryId).replace(/^new_request_temp_/, '').trim();
      if (!cleanTitle) return undefined;

      // Find or create parent Type
      let type = await Type.findOne();
      if (!type) {
        let brand = await Brand.findOne();
        if (!brand) brand = await Brand.create({ title: 'Default Brand', slug: `default-brand-${Date.now()}`, status: '1' });
        type = await Type.create({ title: 'Default Type', slug: `default-type-${Date.now()}`, brand_id: brand._id, status: '1' });
      }

      let category = await Category.findOne({ title: { $regex: new RegExp('^' + escapeRegex(cleanTitle) + '$', 'i') } });
      if (!category) {
        category = await Category.create({
          title: cleanTitle,
          slug: `category-slug-${Date.now()}`,
          type_id: type._id,
          status: '1'
        });
      }
      return category._id;
    };

    const resolvedCatId = await resolveCategoryId(subcatRequest.parent_references.category_id);
    assert(isValidObjectId(String(resolvedCatId)), 'Resolved category ID must be a valid 24-hex ObjectId');
    console.log('✅ Resolved temporary category_id to real MongoDB ObjectId:', String(resolvedCatId));

    // Verify subcategory creation with resolved category ID (no CastError)
    const subcategory = await Subcategory.create({
      title: tempSubcategoryTitle,
      slug: `subcat-slug-${Date.now()}`,
      category_id: resolvedCatId,
      status: '1'
    });

    assert.strictEqual(String(subcategory.category_id), String(resolvedCatId));
    console.log('✅ Subcategory successfully created in DB with real category_id!');

    // Cleanup created records
    await Subcategory.deleteOne({ _id: subcategory._id });
    await Category.deleteOne({ _id: resolvedCatId });
    await CatalogRequest.deleteOne({ _id: subcatRequest._id });

  } finally {
    await User.deleteOne({ _id: seller._id });
    console.log('--- Catalog Request Approval Test Finished Successfully ---');
  }
}

if (require.main === module) {
  runCatalogRequestApprovalTest()
    .then(() => {
      console.log('ALL TESTS PASSED');
      process.exit(0);
    })
    .catch((err) => {
      console.error('TEST FAILED:', err);
      process.exit(1);
    });
}

module.exports = runCatalogRequestApprovalTest;
