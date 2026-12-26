const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Brand = require('../models/Brand');
const Type = require('../models/Type');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Variant = require('../models/Variant');
const VariantOption = require('../models/VariantOption');
const Product = require('../models/Product');
const ProductCategory = require('../models/ProductCategory');
const ProductSubcategory = require('../models/ProductSubcategory');
const ProductVariant = require('../models/ProductVariant');
const ProductVariantOption = require('../models/ProductVariantOption');
const User = require('../models/User');
const authMiddleware = require('../middleware/authMiddleware');

const sendProductReferenceConflict = (res, count, label) => {
  res.status(409).json({
    success: false,
    message: `Cannot delete: ${count} product${count === 1 ? '' : 's'} use this ${label}.`
  });
};

const distinctIfAny = (Model, resultField, filterField, ids) => {
  if (!ids?.length) return Promise.resolve([]);
  return Model.distinct(resultField, { [filterField]: { $in: ids } });
};

const toRawMongoIds = (ids) => ids.flatMap((id) => {
  const value = String(id);
  return mongoose.isValidObjectId(value) ? [id, new mongoose.Types.ObjectId(value)] : [id];
});

const getCatalogProductReferenceIds = async ({
  brandIds = [],
  typeIds = [],
  categoryIds = [],
  subcategoryIds = [],
  variantIds = [],
  variantOptionIds = []
}) => {
  const [
    directBrandProducts,
    directTypeProducts,
    legacyCategoryProducts,
    legacySubcategoryProducts,
    categoryProducts,
    subcategoryProducts,
    variantProducts,
    variantOptionProducts
  ] = await Promise.all([
    distinctIfAny(Product, '_id', 'brand_id', brandIds),
    distinctIfAny(Product, '_id', 'type_id', typeIds),
    // Raw collection queries preserve safety for products written by the old
    // schema, which stored category/subcategory directly on Product.
    categoryIds.length ? Product.collection.distinct('_id', { category_id: { $in: toRawMongoIds(categoryIds) } }) : [],
    subcategoryIds.length ? Product.collection.distinct('_id', { subcategory_id: { $in: toRawMongoIds(subcategoryIds) } }) : [],
    distinctIfAny(ProductCategory, 'product_id', 'category_id', categoryIds),
    distinctIfAny(ProductSubcategory, 'product_id', 'subcategory_id', subcategoryIds),
    distinctIfAny(ProductVariant, 'product_id', 'variant_id', variantIds),
    distinctIfAny(ProductVariantOption, 'product_id', 'variant_option_id', variantOptionIds)
  ]);

  return new Set([
    ...directBrandProducts,
    ...directTypeProducts,
    ...legacyCategoryProducts,
    ...legacySubcategoryProducts,
    ...categoryProducts,
    ...subcategoryProducts,
    ...variantProducts,
    ...variantOptionProducts
  ].map(String));
};

const getCatalogTree = async ({ brandId, typeId, categoryId, subcategoryId, variantId, variantOptionId }) => {
  const brandIds = brandId ? [brandId] : [];
  const typeIds = typeId
    ? [typeId]
    : await distinctIfAny(Type, '_id', 'brand_id', brandIds);
  const categoryIds = categoryId
    ? [categoryId]
    : await distinctIfAny(Category, '_id', 'type_id', typeIds);
  const subcategoryIds = subcategoryId
    ? [subcategoryId]
    : await distinctIfAny(Subcategory, '_id', 'category_id', categoryIds);

  let variantIds;
  if (variantId) {
    variantIds = [variantId];
  } else {
    const variantFilters = [];
    if (typeIds.length) variantFilters.push({ type_id: { $in: typeIds } });
    if (categoryIds.length) variantFilters.push({ category_id: { $in: categoryIds } });
    if (subcategoryIds.length) variantFilters.push({ subcategory_id: { $in: subcategoryIds } });
    variantIds = variantFilters.length ? await Variant.distinct('_id', { $or: variantFilters }) : [];
  }

  const variantOptionIds = variantOptionId
    ? [variantOptionId]
    : await distinctIfAny(VariantOption, '_id', 'variant_id', variantIds);

  return { brandIds, typeIds, categoryIds, subcategoryIds, variantIds, variantOptionIds };
};

const blockIfCatalogTreeReferenced = async (res, label, root) => {
  const tree = await getCatalogTree(root);
  const productIds = await getCatalogProductReferenceIds(tree);
  if (productIds.size === 0) return false;
  sendProductReferenceConflict(res, productIds.size, label);
  return true;
};

// Helper to generate unique slugs
const generateSlug = (title) => {
  if (!title) return '';
  return title
    .toLowerCase()
    .trim()
    .replace(/[^\w ]+/g, '')
    .replace(/ +/g, '-') + '-' + Math.random().toString(36).substring(2, 6);
};

// Admin authentication middleware
const adminMiddleware = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).populate('role_id');
    if (!user || !user.role_id || user.role_id.prefix !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized: Admin access required' });
    }
    next();
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error during authorization check' });
  }
};

// ===== BRANDS =====
router.post('/brands', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Brand: brandName, Icon, Status } = req.body;
    if (!brandName) {
      return res.status(400).json({ success: false, message: 'Brand name is required' });
    }
    const brand = await Brand.create({
      title: brandName,
      icon: Icon || '',
      slug: generateSlug(brandName),
      status: Status === 'Active' ? 1 : 0,
    });
    res.status(201).json({ success: true, data: brand });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/brands', async (req, res) => {
  try {
    const brands = await Brand.find();
    res.json({ success: true, data: brands });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/brands/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Brand: brandName, Icon, Status } = req.body;
    const updates = { icon: Icon, status: Status === 'Active' ? 1 : 0 };
    if (brandName) {
      updates.title = brandName;
      updates.slug = generateSlug(brandName);
    }
    const brand = await Brand.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!brand) return res.status(404).json({ success: false, message: 'Brand not found' });
    res.json({ success: true, data: brand });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/brands/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    if (await blockIfCatalogTreeReferenced(res, 'brand', { brandId: req.params.id })) return;
    const brand = await Brand.findByIdAndDelete(req.params.id);
    if (!brand) return res.status(404).json({ success: false, message: 'Brand not found' });
    res.json({ success: true, message: 'Brand deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===== TYPES =====
router.post('/types', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Type: typeName, Brand, Status } = req.body;
    if (!typeName || !Brand) {
      return res.status(400).json({ success: false, message: 'Type name and Brand ID are required' });
    }
    const type = await Type.create({
      title: typeName,
      brand_id: Brand,
      slug: generateSlug(typeName),
      status: Status === 'Active' ? 1 : 0,
    });
    res.status(201).json({ success: true, data: type });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/types', async (req, res) => {
  try {
    const types = await Type.find().populate('brand_id');
    res.json({ success: true, data: types });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/types/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Type: typeName, Brand, Status } = req.body;
    const updates = { brand_id: Brand, status: Status === 'Active' ? 1 : 0 };
    if (typeName) {
      updates.title = typeName;
      updates.slug = generateSlug(typeName);
    }
    const type = await Type.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!type) return res.status(404).json({ success: false, message: 'Type not found' });
    res.json({ success: true, data: type });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/types/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    if (await blockIfCatalogTreeReferenced(res, 'type', { typeId: req.params.id })) return;
    const type = await Type.findByIdAndDelete(req.params.id);
    if (!type) return res.status(404).json({ success: false, message: 'Type not found' });
    res.json({ success: true, message: 'Type deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===== CATEGORIES =====
router.post('/categories', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Category: categoryName, Icon, Type: typeId, Status } = req.body;
    if (!categoryName || !typeId) {
      return res.status(400).json({ success: false, message: 'Category name and Type ID are required' });
    }
    // If no icon provided, auto-derive a descriptor from the title so the frontend
    // keyword-inference layer has a non-empty string to match against.
    const iconValue = Icon && Icon.trim()
      ? Icon.trim()
      : categoryName.toLowerCase().trim().replace(/\s+/g, '-') + '-icon';
    const category = await Category.create({
      title: categoryName,
      icon: iconValue,
      type_id: typeId,
      slug: generateSlug(categoryName),
      status: Status === 'Active' ? 1 : 0,
    });
    res.status(201).json({ success: true, data: category });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/categories', async (req, res) => {
  try {
    const categories = await Category.find().populate('type_id');
    res.json({ success: true, data: categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/categories/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Category: categoryName, Type: typeId, Status } = req.body;
    const updates = { type_id: typeId, status: Status === 'Active' ? 1 : 0 };
    if (categoryName) {
      updates.title = categoryName;
      updates.slug = generateSlug(categoryName);
    }
    const category = await Category.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    res.json({ success: true, data: category });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/categories/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    if (await blockIfCatalogTreeReferenced(res, 'category', { categoryId: req.params.id })) return;
    const category = await Category.findByIdAndDelete(req.params.id);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    res.json({ success: true, message: 'Category deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===== SUBCATEGORIES =====
router.post('/subcategories', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Subcategory: subcatName, Category: categoryId, Status } = req.body;
    if (!subcatName || !categoryId) {
      return res.status(400).json({ success: false, message: 'Subcategory name and Category ID are required' });
    }
    const subcategory = await Subcategory.create({
      title: subcatName,
      icon: '',
      category_id: categoryId,
      slug: generateSlug(subcatName),
      status: Status === 'Active' ? 1 : 0,
    });
    res.status(201).json({ success: true, data: subcategory });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/subcategories', async (req, res) => {
  try {
    const subcategories = await Subcategory.find().populate('category_id');
    res.json({ success: true, data: subcategories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/subcategories/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Subcategory: subcatName, Category: categoryId, Status } = req.body;
    const updates = { category_id: categoryId, status: Status === 'Active' ? 1 : 0 };
    if (subcatName) {
      updates.title = subcatName;
      updates.slug = generateSlug(subcatName);
    }
    const subcategory = await Subcategory.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!subcategory) return res.status(404).json({ success: false, message: 'Subcategory not found' });
    res.json({ success: true, data: subcategory });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/subcategories/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    if (await blockIfCatalogTreeReferenced(res, 'subcategory', { subcategoryId: req.params.id })) return;
    const subcategory = await Subcategory.findByIdAndDelete(req.params.id);
    if (!subcategory) return res.status(404).json({ success: false, message: 'Subcategory not found' });
    res.json({ success: true, message: 'Subcategory deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===== VARIANTS =====
router.post('/variants', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Variant: variantName, Status } = req.body;
    if (!variantName) {
      return res.status(400).json({ success: false, message: 'Variant name is required' });
    }
    const variant = await Variant.create({
      title: variantName,
      slug: generateSlug(variantName),
      status: Status === 'Active' ? 1 : 0,
    });
    res.status(201).json({ success: true, data: variant });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/variants', async (req, res) => {
  try {
    const variants = await Variant.find();
    res.json({ success: true, data: variants });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/variants/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Variant: variantName, Status } = req.body;
    const updates = { status: Status === 'Active' ? 1 : 0 };
    if (variantName) {
      updates.title = variantName;
      updates.slug = generateSlug(variantName);
    }
    const variant = await Variant.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!variant) return res.status(404).json({ success: false, message: 'Variant not found' });
    res.json({ success: true, data: variant });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/variants/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    if (await blockIfCatalogTreeReferenced(res, 'variant', { variantId: req.params.id })) return;
    const variant = await Variant.findByIdAndDelete(req.params.id);
    if (!variant) return res.status(404).json({ success: false, message: 'Variant not found' });
    res.json({ success: true, message: 'Variant deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===== VARIANT OPTIONS =====
router.post('/variant-options', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Variant: variantId, 'Option Name': optionName, 'Option Value': optionValue, Status } = req.body;
    if (!variantId || !optionName || !optionValue) {
      return res.status(400).json({ success: false, message: 'Variant ID, Option Name and Option Value are required' });
    }
    const variantOption = await VariantOption.create({
      title: optionName,
      value: optionValue,
      variant_id: variantId,
      slug: generateSlug(optionName),
      status: Status === 'Active' ? 1 : 0,
    });
    res.status(201).json({ success: true, data: variantOption });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/variant-options', async (req, res) => {
  try {
    const variantOptions = await VariantOption.find().populate('variant_id');
    res.json({ success: true, data: variantOptions });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/variant-options/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { Variant: variantId, 'Option Name': optionName, 'Option Value': optionValue, Status } = req.body;
    const updates = { variant_id: variantId, value: optionValue, status: Status === 'Active' ? 1 : 0 };
    if (optionName) {
      updates.title = optionName;
      updates.slug = generateSlug(optionName);
    }
    const variantOption = await VariantOption.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!variantOption) return res.status(404).json({ success: false, message: 'Variant option not found' });
    res.json({ success: true, data: variantOption });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/variant-options/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    if (await blockIfCatalogTreeReferenced(res, 'variant option', { variantOptionId: req.params.id })) return;
    const variantOption = await VariantOption.findByIdAndDelete(req.params.id);
    if (!variantOption) return res.status(404).json({ success: false, message: 'Variant option not found' });
    res.json({ success: true, message: 'Variant option deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ===== CATALOG REQUESTS =====
const CatalogRequest = require('../models/CatalogRequest');
const { productUpload: upload, productImagePath } = require('../utils/imageUpload');
const { createNotification } = require('../utils/notificationService');

router.post('/requests', authMiddleware, upload.fields([
  { name: 'cover_image', maxCount: 1 },
  { name: 'more_images', maxCount: 10 }
]), async (req, res) => {
  try {
    const {
      request_type,
      requested_value,
      parent_references,
      product_data
    } = req.body;

    if (!request_type || !requested_value || !product_data) {
      return res.status(400).json({ success: false, message: 'Request type, value, and product data are required.' });
    }

    const parsedProductData = typeof product_data === 'string' ? JSON.parse(product_data) : product_data;
    const parsedParentRefs = typeof parent_references === 'string' ? JSON.parse(parent_references) : (parent_references || {});

    const uploadedCoverImage = req.files?.cover_image?.[0];
    const uploadedMoreImages = req.files?.more_images || [];

    const cover_image_path = uploadedCoverImage ? productImagePath(uploadedCoverImage) : '';
    const more_images_paths = uploadedMoreImages.map(productImagePath);

    const catalogRequest = await CatalogRequest.create({
      seller_id: req.user.id,
      request_type,
      requested_value,
      parent_references: parsedParentRefs,
      product_data: parsedProductData,
      cover_image: cover_image_path,
      more_images: more_images_paths,
      status: 'Pending'
    });

    // Notify Admin
    await createNotification({
      recipient_role: 'admin',
      type: 'category_request',
      title: 'New Catalog & Product Request',
      message: `Seller requested a new ${request_type} "${requested_value}" with product "${parsedProductData.title || 'Untitled'}".`,
      link: '/dashboard/catalog-requests'
    });

    res.status(201).json({ success: true, data: catalogRequest });
  } catch (err) {
    console.error('Error creating catalog request:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/requests', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const requests = await CatalogRequest.find().populate('seller_id', 'name email').sort({ createdAt: -1 });
    res.json({ success: true, data: requests });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/requests/:id/approve', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const catalogRequest = await CatalogRequest.findById(req.params.id);
    if (!catalogRequest) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    if (catalogRequest.status !== 'Pending') {
      return res.status(400).json({ success: false, message: `Request is already ${catalogRequest.status}.` });
    }

    let createdId;
    const slug = generateSlug(catalogRequest.requested_value);

    const escapeRegex = (string) => (string || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const isValidObjectId = (id) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);

    const safeFindOrCreate = async (Model, title, createData) => {
      const cleanTitle = (title || '').trim();
      if (!cleanTitle) return null;
      const titleRegex = { title: { $regex: new RegExp('^' + escapeRegex(cleanTitle) + '$', 'i') } };
      let doc = await Model.findOne(titleRegex);
      if (!doc) {
        try {
          doc = await Model.create(createData);
        } catch (err) {
          if (err.code === 11000 || (err.message && err.message.includes('E11000'))) {
            doc = await Model.findOne(titleRegex);
            if (!doc && createData.slug) {
              doc = await Model.findOne({ slug: createData.slug });
            }
          }
          if (!doc) throw err;
        }
      }
      return doc;
    };

    const resolveBrandId = async (rawBrandId) => {
      if (rawBrandId && isValidObjectId(rawBrandId)) {
        const b = await Brand.findById(rawBrandId);
        if (b) return b._id;
      }
      if (rawBrandId) {
        const cleanTitle = String(rawBrandId).replace(/^new_request_temp_/, '').trim();
        if (cleanTitle) {
          const brand = await safeFindOrCreate(Brand, cleanTitle, {
            title: cleanTitle,
            slug: generateSlug(cleanTitle),
            status: '1'
          });
          if (brand) return brand._id;
        }
      }
      let existingBrand = await Brand.findOne();
      if (existingBrand) return existingBrand._id;
      const defaultBrand = await safeFindOrCreate(Brand, 'Generic Brand', {
        title: 'Generic Brand',
        slug: 'generic-brand',
        status: '1'
      });
      return defaultBrand._id;
    };

    const resolveTypeId = async (rawTypeId, parentBrandId) => {
      if (rawTypeId && isValidObjectId(rawTypeId)) {
        const t = await Type.findById(rawTypeId);
        if (t) return t._id;
      }
      if (rawTypeId) {
        const cleanTitle = String(rawTypeId).replace(/^new_request_temp_/, '').trim();
        if (cleanTitle) {
          const brandId = await resolveBrandId(parentBrandId);
          const type = await safeFindOrCreate(Type, cleanTitle, {
            title: cleanTitle,
            slug: generateSlug(cleanTitle),
            brand_id: brandId,
            status: '1'
          });
          if (type) return type._id;
        }
      }
      let existingType = await Type.findOne();
      if (existingType) return existingType._id;
      const brandId = await resolveBrandId(parentBrandId);
      const defaultType = await safeFindOrCreate(Type, 'General', {
        title: 'General',
        slug: 'general',
        brand_id: brandId,
        status: '1'
      });
      return defaultType._id;
    };

    const resolveCategoryId = async (rawCategoryId, parentTypeId, parentBrandId) => {
      if (rawCategoryId && isValidObjectId(rawCategoryId)) {
        const c = await Category.findById(rawCategoryId);
        if (c) return c._id;
      }
      if (rawCategoryId) {
        const cleanTitle = String(rawCategoryId).replace(/^new_request_temp_/, '').trim();
        if (cleanTitle) {
          const typeId = await resolveTypeId(parentTypeId, parentBrandId);
          const category = await safeFindOrCreate(Category, cleanTitle, {
            title: cleanTitle,
            slug: generateSlug(cleanTitle),
            type_id: typeId,
            status: '1'
          });
          if (category) return category._id;
        }
      }
      let existingCategory = await Category.findOne();
      if (existingCategory) return existingCategory._id;
      const typeId = await resolveTypeId(parentTypeId, parentBrandId);
      const defaultCat = await safeFindOrCreate(Category, 'General Category', {
        title: 'General Category',
        slug: 'general-category',
        type_id: typeId,
        status: '1'
      });
      return defaultCat._id;
    };

    const resolveSubcategoryId = async (rawSubcategoryId, parentCategoryId, parentTypeId, parentBrandId) => {
      if (!rawSubcategoryId) return undefined;
      if (isValidObjectId(rawSubcategoryId)) {
        const s = await Subcategory.findById(rawSubcategoryId);
        if (s) return s._id;
      }
      const cleanTitle = String(rawSubcategoryId).replace(/^new_request_temp_/, '').trim();
      if (!cleanTitle) return undefined;
      const categoryId = await resolveCategoryId(parentCategoryId, parentTypeId, parentBrandId);
      const subcategory = await safeFindOrCreate(Subcategory, cleanTitle, {
        title: cleanTitle,
        slug: generateSlug(cleanTitle),
        category_id: categoryId,
        status: '1'
      });
      return subcategory?._id;
    };

    const resolveVariantId = async (rawVariantId, parentTypeId, parentCategoryId, parentSubcategoryId) => {
      if (!rawVariantId) return undefined;
      if (isValidObjectId(rawVariantId)) {
        const v = await Variant.findById(rawVariantId);
        if (v) return v._id;
      }
      const cleanTitle = String(rawVariantId).replace(/^new_request_temp_/, '').trim();
      if (!cleanTitle) return undefined;
      const typeId = isValidObjectId(parentTypeId) ? parentTypeId : undefined;
      const categoryId = isValidObjectId(parentCategoryId) ? parentCategoryId : undefined;
      const subcategoryId = isValidObjectId(parentSubcategoryId) ? parentSubcategoryId : undefined;
      const variant = await safeFindOrCreate(Variant, cleanTitle, {
        title: cleanTitle,
        slug: generateSlug(cleanTitle),
        type_id: typeId,
        category_id: categoryId,
        subcategory_id: subcategoryId,
        status: '1'
      });
      return variant?._id;
    };

    const resolveVariantOptionId = async (rawOptionId, parentVariantId) => {
      if (!rawOptionId) return undefined;
      if (isValidObjectId(rawOptionId)) {
        const vo = await VariantOption.findById(rawOptionId);
        if (vo) return vo._id;
      }
      const cleanTitle = String(rawOptionId).replace(/^new_request_temp_/, '').trim();
      if (!cleanTitle) return undefined;
      const variantId = await resolveVariantId(parentVariantId);
      const variantOption = await safeFindOrCreate(VariantOption, cleanTitle, {
        title: cleanTitle,
        slug: generateSlug(cleanTitle),
        variant_id: variantId,
        status: '1'
      });
      return variantOption?._id;
    };

    if (catalogRequest.request_type === 'brand') {
      const brand = await safeFindOrCreate(Brand, catalogRequest.requested_value, {
        title: catalogRequest.requested_value,
        slug,
        status: '1'
      });
      createdId = brand._id;
    } else if (catalogRequest.request_type === 'type') {
      const parentBrandId = await resolveBrandId(catalogRequest.parent_references?.brand_id);
      const type = await safeFindOrCreate(Type, catalogRequest.requested_value, {
        title: catalogRequest.requested_value,
        slug,
        brand_id: parentBrandId,
        status: '1'
      });
      createdId = type._id;
      await CatalogRequest.updateMany(
        { 'parent_references.type_id': 'new_request_temp_' + catalogRequest.requested_value },
        { $set: { 'parent_references.type_id': String(createdId) } }
      );
    } else if (catalogRequest.request_type === 'category') {
      const parentTypeId = await resolveTypeId(catalogRequest.parent_references?.type_id, catalogRequest.parent_references?.brand_id);
      const category = await safeFindOrCreate(Category, catalogRequest.requested_value, {
        title: catalogRequest.requested_value,
        slug,
        type_id: parentTypeId,
        status: '1'
      });
      createdId = category._id;
      await CatalogRequest.updateMany(
        { 'parent_references.category_id': 'new_request_temp_' + catalogRequest.requested_value },
        { $set: { 'parent_references.category_id': String(createdId) } }
      );
    } else if (catalogRequest.request_type === 'subcategory') {
      const parentCategoryId = await resolveCategoryId(
        catalogRequest.parent_references?.category_id,
        catalogRequest.parent_references?.type_id,
        catalogRequest.parent_references?.brand_id
      );
      const subcategory = await safeFindOrCreate(Subcategory, catalogRequest.requested_value, {
        title: catalogRequest.requested_value,
        slug,
        category_id: parentCategoryId,
        status: '1'
      });
      createdId = subcategory._id;
    } else if (catalogRequest.request_type === 'variant') {
      const parentTypeId = catalogRequest.parent_references?.type_id
        ? await resolveTypeId(catalogRequest.parent_references.type_id)
        : undefined;
      const parentCategoryId = catalogRequest.parent_references?.category_id
        ? await resolveCategoryId(catalogRequest.parent_references.category_id)
        : undefined;
      const parentSubcategoryId = catalogRequest.parent_references?.subcategory_id
        ? await resolveSubcategoryId(catalogRequest.parent_references.subcategory_id)
        : undefined;

      const variant = await safeFindOrCreate(Variant, catalogRequest.requested_value, {
        title: catalogRequest.requested_value,
        slug,
        type_id: parentTypeId,
        category_id: parentCategoryId,
        subcategory_id: parentSubcategoryId,
        status: '1'
      });
      createdId = variant._id;
      await CatalogRequest.updateMany(
        { 'parent_references.variant_id': 'new_request_temp_' + catalogRequest.requested_value },
        { $set: { 'parent_references.variant_id': String(createdId) } }
      );
    } else if (catalogRequest.request_type === 'variant_option') {
      const parentVariantId = await resolveVariantId(catalogRequest.parent_references?.variant_id);
      const variantOption = await safeFindOrCreate(VariantOption, catalogRequest.requested_value, {
        title: catalogRequest.requested_value,
        slug,
        variant_id: parentVariantId,
        status: '1'
      });
      createdId = variantOption._id;
    }

    const productData = { ...catalogRequest.product_data };

    const mapIdArray = async (arr, resolverFn) => {
      const result = [];
      for (const item of arr || []) {
        if (!item) continue;
        if (isValidObjectId(item)) {
          result.push(String(item));
        } else if (String(item).startsWith('new_request_temp_')) {
          const resolved = await resolverFn(item);
          if (resolved) result.push(String(resolved));
        }
      }
      return result;
    };

    if (productData.brand_id) {
      const resB = await resolveBrandId(productData.brand_id);
      if (resB) productData.brand_id = String(resB);
    }
    if (productData.type_id) {
      const resT = await resolveTypeId(productData.type_id, productData.brand_id);
      if (resT) productData.type_id = String(resT);
    }
    productData.category_ids = await mapIdArray(
      productData.category_ids,
      (id) => resolveCategoryId(id, productData.type_id, productData.brand_id)
    );
    productData.subcategory_ids = await mapIdArray(
      productData.subcategory_ids,
      (id) => resolveSubcategoryId(id, productData.category_ids[0], productData.type_id, productData.brand_id)
    );
    productData.variant_ids = await mapIdArray(
      productData.variant_ids,
      (id) => resolveVariantId(id)
    );
    productData.variant_option_ids = await mapIdArray(
      productData.variant_option_ids,
      (id) => resolveVariantOptionId(id, productData.variant_ids[0])
    );

    if (catalogRequest.request_type === 'brand') {
      productData.brand_id = String(createdId);
    } else if (catalogRequest.request_type === 'type') {
      productData.type_id = String(createdId);
    } else if (catalogRequest.request_type === 'category') {
      if (!productData.category_ids.includes(String(createdId))) {
        productData.category_ids.push(String(createdId));
      }
    } else if (catalogRequest.request_type === 'subcategory') {
      if (!productData.subcategory_ids.includes(String(createdId))) {
        productData.subcategory_ids.push(String(createdId));
      }
    } else if (catalogRequest.request_type === 'variant') {
      if (!productData.variant_ids.includes(String(createdId))) {
        productData.variant_ids.push(String(createdId));
      }
    } else if (catalogRequest.request_type === 'variant_option') {
      if (!productData.variant_option_ids.includes(String(createdId))) {
        productData.variant_option_ids.push(String(createdId));
      }
    }

    const brandIdVal = isValidObjectId(productData.brand_id) ? productData.brand_id : undefined;
    const typeIdVal = isValidObjectId(productData.type_id) ? productData.type_id : undefined;

    let product = null;
    if (brandIdVal && typeIdVal) {
      if (productData._id) {
        product = await Product.findByIdAndUpdate(productData._id, {
          brand_id: brandIdVal,
          type_id: typeIdVal,
          title: productData.title,
          subtitle: productData.subtitle,
          description: productData.description,
          condition: productData.condition || 'Good',
          price: productData.price,
          discount_type: productData.discount_type || undefined,
          discount_amount: productData.discount_amount || undefined,
          status: productData.status !== undefined ? Number(productData.status) : 1
        }, { new: true });

        await Promise.all([
          ProductCategory.deleteMany({ product_id: product._id }),
          ProductSubcategory.deleteMany({ product_id: product._id }),
          ProductVariant.deleteMany({ product_id: product._id }),
          ProductVariantOption.deleteMany({ product_id: product._id }),
        ]);
      } else {
        let prodSlug = generateSlug(productData.title || 'product');
        let suffix = 1;
        while (await Product.exists({ slug: prodSlug })) {
          prodSlug = `${generateSlug(productData.title || 'product')}-${suffix}`;
          suffix += 1;
        }

        product = await Product.create({
          user_id: catalogRequest.seller_id,
          brand_id: brandIdVal,
          type_id: typeIdVal,
          title: productData.title,
          subtitle: productData.subtitle,
          cover_image: catalogRequest.cover_image,
          more_images: catalogRequest.more_images,
          slug: prodSlug,
          description: productData.description,
          condition: productData.condition || 'Good',
          price: productData.price,
          discount_type: productData.discount_type || undefined,
          discount_amount: productData.discount_amount || undefined,
          status: productData.status !== undefined ? Number(productData.status) : 1,
          posted_datetime: new Date(),
          publish_datetime: new Date()
        });
      }

      if (productData.category_ids?.length) {
        await ProductCategory.insertMany(productData.category_ids.map(id => ({ product_id: product._id, category_id: id })));
      }
      if (productData.subcategory_ids?.length) {
        await ProductSubcategory.insertMany(productData.subcategory_ids.map(id => ({ product_id: product._id, subcategory_id: id })));
      }
      if (productData.variant_ids?.length) {
        await ProductVariant.insertMany(productData.variant_ids.map(id => ({ product_id: product._id, variant_id: id })));
      }
      if (productData.variant_option_ids?.length) {
        await ProductVariantOption.insertMany(productData.variant_option_ids.map(id => ({ product_id: product._id, variant_option_id: id })));
      }
    }

    catalogRequest.status = 'Approved';
    await catalogRequest.save();

    await createNotification({
      recipient_id: catalogRequest.seller_id,
      recipient_role: 'seller',
      type: 'request_approved',
      title: '✅ Catalog Request Approved',
      message: product 
        ? `Your request for new ${catalogRequest.request_type} "${catalogRequest.requested_value}" has been approved, and your product "${product.title}" is now uploaded/updated.`
        : `Your request for new ${catalogRequest.request_type} "${catalogRequest.requested_value}" has been approved.`,
      link: '/seller-dashboard'
    });

    res.json({ 
      success: true, 
      message: product 
        ? 'Request approved and product uploaded/updated successfully.' 
        : 'Request approved successfully. Product creation is pending brand/type approval.', 
      data: product 
    });
  } catch (err) {
    console.error('Error approving catalog request:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/requests/:id/reject', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const catalogRequest = await CatalogRequest.findById(req.params.id);
    if (!catalogRequest) {
      return res.status(404).json({ success: false, message: 'Request not found.' });
    }
    catalogRequest.status = 'Rejected';
    await catalogRequest.save();

    await createNotification({
      recipient_id: catalogRequest.seller_id,
      recipient_role: 'seller',
      type: 'system_alert',
      title: '❌ Catalog Request Rejected',
      message: `Your request for new ${catalogRequest.request_type} "${catalogRequest.requested_value}" was rejected by the admin.`,
      link: '/seller-dashboard'
    });

    res.json({ success: true, message: 'Request rejected successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
