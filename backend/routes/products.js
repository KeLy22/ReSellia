const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Product = require('../models/Product');
const ProductCategory = require('../models/ProductCategory');
const ProductSubcategory = require('../models/ProductSubcategory');
const ProductVariant = require('../models/ProductVariant');
const ProductVariantOption = require('../models/ProductVariantOption');
const CartItem = require('../models/CartItem');
const WishlistItem = require('../models/WishlistItem');
const OrderProduct = require('../models/OrderProduct');
const User = require('../models/User');
const Role = require('../models/Role');
const Type = require('../models/Type');
const Brand = require('../models/Brand');
const Category = require('../models/Category');
const Subcategory = require('../models/Subcategory');
const Variant = require('../models/Variant');
const VariantOption = require('../models/VariantOption');
const authMiddleware = require('../middleware/authMiddleware');
const { removeCartItemsForProducts } = require('../utils/cartLifecycle');
const { buildRolePrefixMap, getAdminBuyerDirectory } = require('../utils/adminUserDirectory');
const {
  cleanupFailedProductUploads,
  productUpload: upload,
  productImagePath,
  removeProductImage,
  removeUploadedProductFiles
} = require('../utils/imageUpload');

const DEFAULT_PRODUCT_CONDITION = Product.DEFAULT_PRODUCT_CONDITION;

// Helper to generate unique slug
const generateSlug = (title) => {
  return title
    .toLowerCase()
    .replace(/[^\w ]+/g, '')
    .replace(/ +/g, '-');
};

const generateUniqueSlug = async (value) => {
  const baseSlug = generateSlug(String(value).trim()) || 'product';
  let slug = baseSlug;
  let suffix = 1;

  while (await Product.exists({ slug })) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
};

const isTestProduct = (product) => {
  const title = String(product?.title || '').trim();
  const slug = String(product?.slug || '').trim();
  const sellerName = String(product?.user_id?.name || '').trim();
  const sellerEmail = String(product?.user_id?.email || '').toLowerCase();

  return (
    /^Gold Ring \d{10,}$/i.test(title) ||
    /^gold-ring-\d{10,}$/i.test(slug) ||
    /^Test Seller/i.test(sellerName) ||
    sellerEmail.endsWith('@example.com') ||
    sellerEmail.includes('@example.com')
  );
};

const getPublicProductsQuery = async () => {
  const testUsers = await User.find({
    $or: [
      { email: /@example\.com$/i },
      { name: /^Test Seller/i }
    ]
  }).select('_id').lean();
  const testUserIds = testUsers.map((user) => user._id);

  return {
    status: 1,
    seller_blocked: { $ne: true },
    user_id: { $nin: testUserIds },
    title: { $not: /^Gold Ring \d{10,}$/i },
    slug: { $not: /^gold-ring-\d{10,}$/i },
  };
};

const parseIdList = (value) => {
  if (value === undefined || value === null || value === '') return [];

  let values = value;
  if (typeof values === 'string') {
    const trimmed = values.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('[')) {
      try {
        values = JSON.parse(trimmed);
      } catch (_err) {
        throw new Error('must be a valid JSON array, comma-separated string, or repeated field');
      }
    } else {
      values = trimmed.split(',');
    }
  }

  if (!Array.isArray(values)) values = [values];
  return [...new Set(values.map((id) => String(id).trim()).filter(Boolean))];
};

const parseStringList = (value) => {
  if (value === undefined || value === null || value === '') return [];

  let values = value;
  if (typeof values === 'string') {
    const trimmed = values.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('[')) {
      try {
        values = JSON.parse(trimmed);
      } catch (_err) {
        throw new Error('more_images must be a valid JSON array or repeated field');
      }
    } else {
      values = [trimmed];
    }
  }

  if (!Array.isArray(values)) values = [values];
  return values.map((item) => String(item).trim()).filter(Boolean);
};

const parseOptionalNumber = (value, fieldName) => {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${fieldName} must be a valid number`);
  return parsed;
};

const syncProductAssociations = async (productId, Model, foreignKey, ids) => {
  await Model.deleteMany({ product_id: productId });

  if (ids.length === 0) return;

  await Model.insertMany(
    ids.map((id) => ({ product_id: productId, [foreignKey]: id }))
  );
};

const findInvalidReference = async (references) => {
  for (const { label, Model, ids, required = false } of references) {
    const normalizedIds = ids.map((id) => String(id ?? '').trim());
    if (required && normalizedIds.some((id) => !id)) {
      return label;
    }

    const uniqueIds = [...new Set(normalizedIds.filter(Boolean))];
    if (uniqueIds.length === 0) continue;

    if (uniqueIds.some((id) => !mongoose.isValidObjectId(id))) {
      return label;
    }

    const existingCount = await Model.countDocuments({ _id: { $in: uniqueIds } });
    if (existingCount !== uniqueIds.length) {
      return label;
    }
  }

  return null;
};

const sendInvalidReference = (res, label) => (
  res.status(400).json({ success: false, message: `Invalid ${label} reference.` })
);

const idsInclude = (ids, value) => ids.some((id) => String(id) === String(value));

const validateProductHierarchy = async ({
  brandId,
  typeId,
  categoryIds,
  subcategoryIds,
  variantIds,
  variantOptionIds
}) => {
  const [type, categories, subcategories, variants, variantOptions] = await Promise.all([
    Type.findById(typeId, 'brand_id').lean(),
    Category.find({ _id: { $in: categoryIds } }, 'type_id').lean(),
    Subcategory.find({ _id: { $in: subcategoryIds } }, 'category_id').lean(),
    Variant.find({ _id: { $in: variantIds } }, 'type_id category_id subcategory_id').lean(),
    VariantOption.find({ _id: { $in: variantOptionIds } }, 'variant_id').lean()
  ]);

  if (categories.some((category) => String(category.type_id) !== String(typeId))) {
    return 'Selected category does not belong to the selected type.';
  }

  if (subcategories.some((subcategory) => !idsInclude(categoryIds, subcategory.category_id))) {
    return 'Selected subcategory does not belong to the selected category.';
  }

  const invalidVariant = variants.some((variant) => (
    (variant.type_id && String(variant.type_id) !== String(typeId))
    || (variant.category_id && !idsInclude(categoryIds, variant.category_id))
    || (variant.subcategory_id && !idsInclude(subcategoryIds, variant.subcategory_id))
  ));
  if (invalidVariant) {
    return 'Selected variant does not belong to the selected product hierarchy.';
  }

  if (variantOptions.some((option) => !idsInclude(variantIds, option.variant_id))) {
    return 'Selected variant option does not belong to the selected variant.';
  }

  return null;
};

const getCurrentAssociationIds = async (productId) => {
  const [categoryIds, subcategoryIds, variantIds, variantOptionIds] = await Promise.all([
    ProductCategory.distinct('category_id', { product_id: productId }),
    ProductSubcategory.distinct('subcategory_id', { product_id: productId }),
    ProductVariant.distinct('variant_id', { product_id: productId }),
    ProductVariantOption.distinct('variant_option_id', { product_id: productId })
  ]);

  return { categoryIds, subcategoryIds, variantIds, variantOptionIds };
};

const toIdString = (value) => String(value);

const indexById = (documents) => new Map(documents.map((document) => [toIdString(document._id), document]));

const groupAssociationsByProduct = (links, documentsById, foreignKey) => {
  const grouped = new Map();

  for (const link of links) {
    const productId = toIdString(link.product_id);
    const relatedDocument = documentsById.get(toIdString(link[foreignKey]));
    if (!relatedDocument) continue;

    if (!grouped.has(productId)) {
      grouped.set(productId, []);
    }

    grouped.get(productId).push(relatedDocument);
  }

  return grouped;
};

const hydrateProductsWithRelations = async (products) => {
  const productList = Array.isArray(products) ? products : [products];
  if (productList.length === 0) {
    return Array.isArray(products) ? [] : null;
  }

  const productIds = productList.map((product) => product._id);
  const [categoryLinks, subcategoryLinks, variantLinks, variantOptionLinks] = await Promise.all([
    ProductCategory.find({ product_id: { $in: productIds } }).lean(),
    ProductSubcategory.find({ product_id: { $in: productIds } }).lean(),
    ProductVariant.find({ product_id: { $in: productIds } }).lean(),
    ProductVariantOption.find({ product_id: { $in: productIds } }).lean()
  ]);

  const [categories, subcategories, variants, variantOptions] = await Promise.all([
    Category.find({ _id: { $in: categoryLinks.map((link) => link.category_id) } }).lean(),
    Subcategory.find({ _id: { $in: subcategoryLinks.map((link) => link.subcategory_id) } }).lean(),
    Variant.find({ _id: { $in: variantLinks.map((link) => link.variant_id) } }).lean(),
    VariantOption.find({ _id: { $in: variantOptionLinks.map((link) => link.variant_option_id) } }).lean()
  ]);

  const categoriesById = indexById(categories);
  const subcategoriesById = indexById(subcategories);
  const variantsById = indexById(variants);
  const variantOptionsById = indexById(variantOptions);

  const categoriesByProduct = groupAssociationsByProduct(categoryLinks, categoriesById, 'category_id');
  const subcategoriesByProduct = groupAssociationsByProduct(subcategoryLinks, subcategoriesById, 'subcategory_id');
  const variantsByProduct = groupAssociationsByProduct(variantLinks, variantsById, 'variant_id');
  const variantOptionsByProduct = groupAssociationsByProduct(variantOptionLinks, variantOptionsById, 'variant_option_id');

  const decorateProduct = (product) => {
    const productId = toIdString(product._id);
    return {
      ...product,
      condition: product.condition || DEFAULT_PRODUCT_CONDITION,
      categories: categoriesByProduct.get(productId) || [],
      subcategories: subcategoriesByProduct.get(productId) || [],
      variants: variantsByProduct.get(productId) || [],
      variant_options: variantOptionsByProduct.get(productId) || []
    };
  };

  return Array.isArray(products) ? productList.map(decorateProduct) : decorateProduct(productList[0]);
};

const findHydratedProductById = async (productId, additionalFilter = {}) => {
  const product = await Product.findOne({ _id: productId, ...additionalFilter })
    .populate('user_id', 'name email avatar')
    .populate('brand_id')
    .populate('type_id')
    .lean();

  return product ? hydrateProductsWithRelations(product) : null;
};

// Check both the user's primary role and any additional assigned roles.
const userHasRole = async (userId, allowedRolePrefixes) => {
  try {
    const user = await User.findById(userId).populate('role_id');
    if (!user) return false;

    return Boolean(user.role_id?.prefix && allowedRolePrefixes.includes(user.role_id.prefix));
  } catch (err) {
    return false;
  }
};

const checkIsAdmin = (userId) => userHasRole(userId, ['admin']);
const checkCanCreateProduct = (userId) => userHasRole(userId, ['seller', 'admin']);

const PRODUCT_UPDATE_FIELDS = new Set([
  'title',
  'description',
  'price',
  'cover_image',
  'more_images',
  'status',
  'type_id',
  'brand_id',
  'subtitle',
  'condition',
  'discount_type',
  'discount_amount',
  'slug'
]);

const normalizeProductPayload = (body, imageFile) => {
  const payload = { ...body };
  if (payload.price !== undefined) payload.price = Number(payload.price);
  if (payload.status !== undefined) payload.status = Number(payload.status);
  if (imageFile) payload.cover_image = productImagePath(imageFile);
  return payload;
};

// @route   GET /api/products/public-stats
// @desc    Get live marketplace stats (Pieces Listed, Happy Buyers, Trust Score) for Home page
// @access  Public
router.get('/public-stats', async (req, res) => {
  try {
    const Review = mongoose.models.Review || require('../models/Review');

    // 1. Pieces Listed: Count only products visible in the public marketplace.
    const piecesListed = await Product.countDocuments(await getPublicProductsQuery());

    // 2. Happy Buyers: Count unique accounts with buyer access.
    const [allUsers, roles] = await Promise.all([
      User.find().populate('role_id', 'prefix title').lean(),
      Role.find().select('prefix').lean(),
    ]);
    const happyBuyersCount = getAdminBuyerDirectory(allUsers, buildRolePrefixMap(roles)).length;

    // 3. Trust Score: Calculate from actual ratings/reviews
    const reviews = await Review.find().select('rating').lean();
    let trustScore = '4.9★';
    if (reviews && reviews.length > 0) {
      const validRatings = reviews.map((r) => Number(r.rating || 0)).filter((val) => val > 0);
      if (validRatings.length > 0) {
        const avg = validRatings.reduce((sum, r) => sum + r, 0) / validRatings.length;
        trustScore = `${avg.toFixed(1)}★`;
      }
    }

    res.json({
      success: true,
      data: {
        piecesListed: piecesListed || 0,
        happyBuyers: happyBuyersCount || 0,
        trustScore,
        totalReviews: reviews ? reviews.length : 0,
      },
    });
  } catch (err) {
    console.error('Error fetching public stats:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   GET /api/products
// @desc    Get active public products, optionally filtered by seller
// @access  Public
router.get('/', async (req, res) => {
  try {
    const { search } = req.query;
    const query = await getPublicProductsQuery();
    
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      query.$or = [
        { title: searchRegex },
        { description: searchRegex }
      ];
    }

    const products = await Product.find(query)
      .sort({ createdAt: -1 })
      .populate('user_id', 'name email avatar')
      .populate('brand_id')
      .populate('type_id')
      .lean();

    const Review = mongoose.models.Review || require('../models/Review');
    const allReviews = await Review.find().select('product_id rating').lean();

    const productRatingsMap = {};
    allReviews.forEach((r) => {
      const pId = String(r.product_id);
      if (!productRatingsMap[pId]) productRatingsMap[pId] = [];
      if (Number(r.rating) > 0) productRatingsMap[pId].push(Number(r.rating));
    });

    const sellerRatingsMap = {};
    products.forEach((p) => {
      const sId = String(p.user_id?._id || p.user_id || '');
      if (sId) {
        if (!sellerRatingsMap[sId]) sellerRatingsMap[sId] = [];
        const pRatings = productRatingsMap[String(p._id)] || [];
        sellerRatingsMap[sId].push(...pRatings);
      }
    });

    const hydratedProducts = await hydrateProductsWithRelations(products);

    const decoratedProducts = (hydratedProducts || [])
      .filter((p) => !isTestProduct(p))
      .map((p) => {
      const sId = String(p.user_id?._id || p.user_id || '');
      const sRatings = sellerRatingsMap[sId] || [];
      const count = sRatings.length;
      const avg = count > 0 ? Number((sRatings.reduce((sum, r) => sum + r, 0) / count).toFixed(1)) : 0;

      return {
        ...p,
        seller_rating: avg,
        seller_review_count: count,
        user_id: p.user_id && typeof p.user_id === 'object' ? {
          ...p.user_id,
          seller_rating: avg,
          seller_review_count: count,
        } : p.user_id,
      };
    });

    res.json({ success: true, data: decoratedProducts });
  } catch (err) {
    console.error('Error fetching products:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   GET /api/products/seller/mine
// @desc    Get every product owned by the logged-in seller, including inactive products
// @access  Private (Seller/Admin)
router.get('/seller/mine', authMiddleware, async (req, res) => {
  try {
    const products = await Product.find({ user_id: req.user.id })
      .populate('type_id')
      .populate('brand_id')
      .populate('user_id', 'name email avatar')
      .lean();

    const hydratedProducts = await hydrateProductsWithRelations(products);

    res.json({ success: true, data: hydratedProducts });
  } catch (err) {
    console.error('Error fetching seller products:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   GET /api/products/admin/all
// @desc    Get every product in the system for admin management
// @access  Private (Admin)
router.get('/admin/all', authMiddleware, async (req, res) => {
  try {
    const isAdmin = await checkIsAdmin(req.user.id);
    if (!isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized: Admin access required' });
    }

    const testUsers = await User.find({
      $or: [
        { email: /@example\.com$/i },
        { name: /^Test Seller/i }
      ]
    }).select('_id').lean();
    const testUserIds = testUsers.map((u) => u._id);

    const query = {
      user_id: { $nin: testUserIds },
      title: { $not: /^Gold Ring \d{10,}$/i },
      slug: { $not: /^gold-ring-\d{10,}$/i }
    };

    const products = await Product.find(query)
      .sort({ createdAt: -1 })
      .populate('user_id', 'name email avatar')
      .populate('brand_id')
      .populate('type_id')
      .lean();

    const hydratedProducts = await hydrateProductsWithRelations(products);
    const genuineProducts = (hydratedProducts || []).filter((p) => !isTestProduct(p));
    res.json({ success: true, data: genuineProducts });
  } catch (err) {
    console.error('Error fetching admin products:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   GET /api/products/:id
// @desc    Get single product details
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const product = await findHydratedProductById(req.params.id);
    
    if (!product || product.seller_blocked) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    res.json({ success: true, data: product });
  } catch (err) {
    console.error('Error fetching product:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   POST /api/products
// @desc    Create a new product
// @access  Private (Seller/Admin)
router.post('/', authMiddleware, upload.fields([
  { name: 'cover_image', maxCount: 1 },
  { name: 'more_images', maxCount: 10 }
]), cleanupFailedProductUploads, async (req, res) => {
  let product;
  try {
    const {
      type_id,
      brand_id,
      title,
      subtitle,
      cover_image,
      more_images,
      description,
      condition,
      price,
      discount_type,
      discount_amount,
      status,
      slug: requestedSlug
    } = req.body;

    if (!title || price === undefined || price === '') {
      return res.status(400).json({ success: false, message: 'Title and price are required' });
    }
    if (!type_id) {
      return res.status(400).json({ success: false, message: 'type_id is required' });
    }
    if (!brand_id) {
      return res.status(400).json({ success: false, message: 'brand_id is required' });
    }
    const associationInputs = [
      ['category_ids', ProductCategory, 'category_id', Category, 'category'],
      ['subcategory_ids', ProductSubcategory, 'subcategory_id', Subcategory, 'subcategory'],
      ['variant_ids', ProductVariant, 'variant_id', Variant, 'variant'],
      ['variant_option_ids', ProductVariantOption, 'variant_option_id', VariantOption, 'variant option']
    ].map(([field, Model, foreignKey, ReferenceModel, label]) => ({
      field,
      Model,
      foreignKey,
      ReferenceModel,
      label,
      ids: parseIdList(req.body[field])
    }));

    const invalidSellerReference = await findInvalidReference([
      { label: 'seller', Model: User, ids: [req.user.id], required: true }
    ]);
    if (invalidSellerReference) {
      return sendInvalidReference(res, invalidSellerReference);
    }

    const canCreateProduct = await checkCanCreateProduct(req.user.id);
    if (!canCreateProduct) {
      return res.status(403).json({
        success: false,
        message: 'Only sellers or admins can create products'
      });
    }

    const invalidReference = await findInvalidReference([
      { label: 'type', Model: Type, ids: [type_id], required: true },
      { label: 'brand', Model: Brand, ids: [brand_id], required: true },
      ...associationInputs.map(({ label, ReferenceModel, ids }) => ({ label, Model: ReferenceModel, ids }))
    ]);
    if (invalidReference) {
      return sendInvalidReference(res, invalidReference);
    }

    const hierarchyError = await validateProductHierarchy({
      brandId: brand_id,
      typeId: type_id,
      categoryIds: associationInputs.find(({ field }) => field === 'category_ids').ids,
      subcategoryIds: associationInputs.find(({ field }) => field === 'subcategory_ids').ids,
      variantIds: associationInputs.find(({ field }) => field === 'variant_ids').ids,
      variantOptionIds: associationInputs.find(({ field }) => field === 'variant_option_ids').ids
    });
    if (hierarchyError) {
      return res.status(400).json({ success: false, message: hierarchyError });
    }

    const uploadedCoverImage = req.files?.cover_image?.[0];
    const uploadedMoreImages = req.files?.more_images || [];
    const resolvedMoreImages = [
      ...parseStringList(more_images),
      ...uploadedMoreImages.map(productImagePath)
    ];

    const numericPrice = parseOptionalNumber(price, 'price');
    const numericDiscountAmount = parseOptionalNumber(discount_amount, 'discount_amount');
    const numericStatus = parseOptionalNumber(status, 'status');

    if (numericPrice < 0) {
      return res.status(400).json({ success: false, message: 'price must be a non-negative number' });
    }
    if (numericDiscountAmount !== undefined && numericDiscountAmount < 0) {
      return res.status(400).json({ success: false, message: 'discount_amount must be non-negative' });
    }
    const slug = await generateUniqueSlug(requestedSlug || title);
    const isAdmin = await checkIsAdmin(req.user.id);
    const adminCommission = isAdmin
      ? parseOptionalNumber(req.body.admin_commission, 'admin_commission')
      : undefined;
    if (adminCommission !== undefined && (adminCommission < 0 || adminCommission > 100)) {
      return res.status(400).json({ success: false, message: 'admin_commission must be between 0 and 100' });
    }

    let defaultCommission = 10;
    try {
      const Settings = require('../models/Settings');
      const adminSettings = await Settings.findOne().sort({ updatedAt: -1 }).lean();
      if (adminSettings && adminSettings.platformCommissionRate !== undefined && adminSettings.platformCommissionRate !== null) {
        const rateNum = Number(adminSettings.platformCommissionRate.$numberDecimal || adminSettings.platformCommissionRate);
        if (Number.isFinite(rateNum) && rateNum >= 0) defaultCommission = rateNum;
      }
    } catch (e) {}

    product = await Product.create({
      user_id: req.user.id,
      type_id,
      brand_id,
      title,
      subtitle,
      cover_image: uploadedCoverImage ? productImagePath(uploadedCoverImage) : cover_image,
      more_images: resolvedMoreImages,
      slug,
      description,
      condition: condition === undefined ? DEFAULT_PRODUCT_CONDITION : condition,
      price: numericPrice,
      discount_type,
      discount_amount: numericDiscountAmount,
      admin_commission: adminCommission === undefined ? defaultCommission : adminCommission,
      posted_datetime: new Date(),
      publish_datetime: (numericStatus === undefined ? 1 : numericStatus) === 1 ? new Date() : undefined,
      status: numericStatus === undefined ? 1 : numericStatus
    });

    for (const { Model, foreignKey, ids } of associationInputs) {
      if (ids.length === 0) continue;
      await Model.insertMany(
        ids.map((id) => ({ product_id: product._id, [foreignKey]: id }))
      );
    }

    res.locals.persistProductUploads();
    const hydratedProduct = await findHydratedProductById(product._id);
    res.status(201).json({ success: true, data: hydratedProduct });
  } catch (err) {
    console.error('Error creating product:', err);

    await removeUploadedProductFiles(req.files).catch((cleanupError) => {
      console.error('Error removing uploads from failed product creation:', cleanupError);
    });

    if (err.code === 11000) {
      return res.status(400).json({ success: false, message: 'Slug or product association already exists' });
    }
    if (err.name === 'ValidationError' || err.name === 'CastError' || err instanceof SyntaxError || err.message?.includes('must be')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   PUT /api/products/:id
// @desc    Update a product
// @access  Private (Owner/Admin)
router.put('/:id', authMiddleware, upload.fields([
  { name: 'cover_image', maxCount: 1 },
  { name: 'more_images', maxCount: 10 }
]), cleanupFailedProductUploads, async (req, res) => {
  let updatePersisted = false;
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    let product = await Product.findById(req.params.id);

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Security Check: Only owner or admin can update
    const isAdmin = await checkIsAdmin(req.user.id);
    const isOwner = product.user_id && product.user_id.toString() === req.user.id;
    
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this product' });
    }

    const uploadedCoverImage = req.files?.cover_image?.[0];
    const uploadedMoreImages = Array.isArray(req.files?.more_images)
      ? req.files.more_images
      : [];
    const payload = normalizeProductPayload(req.body, uploadedCoverImage);
    const removeCoverImage = String(req.body.remove_cover_image || '').toLowerCase();
    const shouldRemoveCoverImage = removeCoverImage === '1' || removeCoverImage === 'true';

    const updates = {};
    if (shouldRemoveCoverImage && !uploadedCoverImage) {
      updates.cover_image = '';
    }
    if (uploadedMoreImages.length > 0) {
      updates.more_images = [
        ...parseStringList(req.body.existing_more_images),
        ...uploadedMoreImages.map(productImagePath)
      ];
    } else if (req.body.existing_more_images !== undefined) {
      updates.more_images = parseStringList(req.body.existing_more_images);
    }
    if (updates.more_images?.length > 10) {
      return res.status(400).json({ success: false, message: 'more_images cannot contain more than 10 images' });
    }

    for (const field of PRODUCT_UPDATE_FIELDS) {
      if (field === 'more_images') {
        if (updates.more_images === undefined) continue;
        continue;
      }

      if (payload[field] === undefined) continue;

      if (field === 'cover_image') {
        updates.cover_image = payload.cover_image;
        continue;
      }

      if (field === 'price' || field === 'discount_amount' || field === 'admin_commission' || field === 'status') {
        updates[field] = parseOptionalNumber(payload[field], field);
        continue;
      }

      if (field === 'slug') {
        updates.slug = String(payload.slug).trim();
        continue;
      }

      updates[field] = payload[field];
    }

    if (isAdmin && req.body.admin_commission !== undefined) {
      updates.admin_commission = parseOptionalNumber(req.body.admin_commission, 'admin_commission');
      if (updates.admin_commission < 0 || updates.admin_commission > 100) {
        return res.status(400).json({ success: false, message: 'admin_commission must be between 0 and 100' });
      }
    }

    if (updates.title && !updates.slug) {
      updates.slug = await generateUniqueSlug(updates.title);
    } else if (updates.slug === '') {
      updates.slug = await generateUniqueSlug(updates.title || product.title);
    }

    if (updates.status === 1 && product.status !== 1 && !product.publish_datetime) {
      updates.publish_datetime = new Date();
    }

    const associationInputs = [
      ['category_ids', ProductCategory, 'category_id', Category, 'category'],
      ['subcategory_ids', ProductSubcategory, 'subcategory_id', Subcategory, 'subcategory'],
      ['variant_ids', ProductVariant, 'variant_id', Variant, 'variant'],
      ['variant_option_ids', ProductVariantOption, 'variant_option_id', VariantOption, 'variant option']
    ].map(([field, Model, foreignKey, ReferenceModel, label]) => ({
      field,
      Model,
      foreignKey,
      ReferenceModel,
      label,
      ids: req.body[field] === undefined ? null : parseIdList(req.body[field])
    }));

    const invalidReference = await findInvalidReference([
      { label: 'seller', Model: User, ids: [product.user_id], required: true },
      {
        label: 'type',
        Model: Type,
        ids: [updates.type_id === undefined ? product.type_id : updates.type_id],
        required: true
      },
      {
        label: 'brand',
        Model: Brand,
        ids: [updates.brand_id === undefined ? product.brand_id : updates.brand_id],
        required: true
      },
      ...associationInputs
        .filter(({ ids }) => Array.isArray(ids))
        .map(({ label, ReferenceModel, ids }) => ({ label, Model: ReferenceModel, ids }))
    ]);
    if (invalidReference) {
      return sendInvalidReference(res, invalidReference);
    }

    const currentAssociationIds = await getCurrentAssociationIds(product._id);
    const associationIds = Object.fromEntries(associationInputs.map(({ field, ids }) => [field, ids]));
    const effectiveAssociationIds = {
      categoryIds: associationIds.category_ids ?? currentAssociationIds.categoryIds,
      subcategoryIds: associationIds.subcategory_ids ?? currentAssociationIds.subcategoryIds,
      variantIds: associationIds.variant_ids ?? currentAssociationIds.variantIds,
      variantOptionIds: associationIds.variant_option_ids ?? currentAssociationIds.variantOptionIds
    };
    const hierarchyError = await validateProductHierarchy({
      brandId: updates.brand_id === undefined ? product.brand_id : updates.brand_id,
      typeId: updates.type_id === undefined ? product.type_id : updates.type_id,
      ...effectiveAssociationIds
    });
    if (hierarchyError) {
      return res.status(400).json({ success: false, message: hierarchyError });
    }

    const previousCoverImage = product.cover_image;
    const previousMoreImages = [...(product.more_images || [])];
    product = await Product.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });
    if (!product) {
      const error = new Error('Product not found');
      error.statusCode = 404;
      throw error;
    }
    await syncProductAssociations(product._id, ProductCategory, 'category_id', effectiveAssociationIds.categoryIds);
    await syncProductAssociations(product._id, ProductSubcategory, 'subcategory_id', effectiveAssociationIds.subcategoryIds);
    await syncProductAssociations(product._id, ProductVariant, 'variant_id', effectiveAssociationIds.variantIds);
    await syncProductAssociations(product._id, ProductVariantOption, 'variant_option_id', effectiveAssociationIds.variantOptionIds);
    updatePersisted = true;
    res.locals.persistProductUploads();
    if (updates.status !== undefined) {
      await Product.updateOne(
        { _id: product._id },
        { $unset: { checkout_lock_id: 1, checkout_lock_expires_at: 1 } }
      );
    }
    if (product.status === 3) {
      await removeCartItemsForProducts([product._id]);
    }

    const retainedImages = new Set(product.more_images || []);
    const removedImages = previousMoreImages.filter((image) => !retainedImages.has(image));
    if ((shouldRemoveCoverImage && previousCoverImage) || (updates.cover_image && previousCoverImage && updates.cover_image !== previousCoverImage)) {
      removedImages.push(previousCoverImage);
    }
    await Promise.all(removedImages.map(removeProductImage));

    const hydratedProduct = await findHydratedProductById(product._id);
    res.json({ success: true, data: hydratedProduct });
  } catch (err) {
    console.error('Error updating product:', err);
    if (!updatePersisted) {
      await removeUploadedProductFiles(req.files).catch((cleanupError) => {
        console.error('Error removing uploads from failed product update:', cleanupError);
      });
    }
    if (err.statusCode === 404) {
      return res.status(404).json({ success: false, message: err.message });
    }
    if (err.name === 'ValidationError' || err.name === 'CastError' || err.message?.includes('must') || err.message?.includes('cannot')) {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   PATCH /api/products/:id/status
// @desc    Update a product's listing status (0=Inactive,1=Active,2=Pending,3=Sold)
// @access  Private (Owner/Admin)
router.patch('/:id/status', authMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const VALID_STATUSES = [0, 1, 2, 3];
    const newStatus = Number(req.body.status);
    if (!VALID_STATUSES.includes(newStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status value. Use 0 (Inactive), 1 (Active), 2 (Pending), or 3 (Sold).'
      });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const isAdmin = await checkIsAdmin(req.user.id);
    const isOwner = product.user_id && product.user_id.toString() === req.user.id;
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this product' });
    }

    product.status = newStatus;
    product.checkout_lock_id = null;
    product.checkout_lock_expires_at = null;
    await product.save();
    if (newStatus === 3) {
      await removeCartItemsForProducts([product._id]);
    }

    res.json({ success: true, data: { status: product.status }, message: 'Listing status updated.' });
  } catch (err) {
    console.error('Error updating product status:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// @route   DELETE /api/products/:id

// @desc    Delete a product
// @access  Private (Owner/Admin)
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const product = await Product.findById(req.params.id);

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Security Check: Only owner or admin can delete
    const isAdmin = await checkIsAdmin(req.user.id);
    const isOwner = product.user_id && product.user_id.toString() === req.user.id;

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this product' });
    }

    const hasOrderHistory = await OrderProduct.exists({ product_id: product._id });
    if (hasOrderHistory) {
      return res.status(409).json({
        success: false,
        message: 'Products with order history cannot be deleted. Mark the product inactive instead.'
      });
    }

    await Promise.all([
      ProductCategory.deleteMany({ product_id: product._id }),
      ProductSubcategory.deleteMany({ product_id: product._id }),
      ProductVariant.deleteMany({ product_id: product._id }),
      ProductVariantOption.deleteMany({ product_id: product._id }),
      CartItem.deleteMany({ product_id: product._id }),
      WishlistItem.deleteMany({ product_id: product._id })
    ]);
    const deleteResult = await Product.deleteOne({ _id: product._id });
    if (deleteResult.deletedCount !== 1) {
      const error = new Error('Product not found');
      error.statusCode = 404;
      throw error;
    }
    await Promise.all([product.cover_image, ...(product.more_images || [])].filter(Boolean).map(removeProductImage));

    res.json({ success: true, message: 'Product removed' });
  } catch (err) {
    console.error('Error deleting product:', err);
    if (err.statusCode === 404) {
      return res.status(404).json({ success: false, message: err.message });
    }
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
