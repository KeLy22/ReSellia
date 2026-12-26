import { getAssetUrl } from '../api/client';

// Keep missing imagery visibly neutral. The former Unsplash fallback was a
// pearl necklace, which made a failed/missing image look like the cart had
// loaded a completely different product.
export const PRODUCT_IMAGE_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900">
    <rect width="1200" height="900" fill="#171a20"/>
    <g fill="none" stroke="#c8953f" stroke-width="18" opacity=".65">
      <circle cx="600" cy="420" r="145"/>
      <path d="M510 305 600 205l90 100"/>
      <path d="m550 260 50-55 50 55"/>
    </g>
    <text x="600" y="675" fill="#969ca7" font-family="Arial,sans-serif" font-size="42" text-anchor="middle">Image unavailable</text>
  </svg>
`)}`;
// Compatibility name used by product-facing screens. Keep both names pointing
// to one source so fallback imagery can still be changed in a single place.
export const PRODUCT_FALLBACK_IMAGE = PRODUCT_IMAGE_PLACEHOLDER;

export const PRODUCT_CONDITIONS = ['New', 'Like New', 'Excellent', 'Good', 'Fair', 'Antique'];
export const DEFAULT_PRODUCT_CONDITION = 'Good';

export const getProductCondition = (product = {}) => (
  PRODUCT_CONDITIONS.includes(product.condition) ? product.condition : DEFAULT_PRODUCT_CONDITION
);

// Mongoose Decimal128 values are serialized by Express as Mongo extended JSON
// objects. Convert those values before passing them to Number(), otherwise
// Number({ $numberDecimal: '500' }) becomes NaN and is displayed as BDT 0.
export const toNumericValue = (value) => {
  if (value && typeof value === 'object' && '$numberDecimal' in value) {
    return Number(value.$numberDecimal);
  }
  return Number(value);
};

export const formatProductPrice = (value) => new Intl.NumberFormat('en-BD', {
  style: 'currency',
  currency: 'BDT',
  maximumFractionDigits: 0,
}).format(toNumericValue(value) || 0);

export const getReferenceLabel = (reference, fallback = 'Not specified') => {
  if (!reference) return fallback;
  if (typeof reference === 'string') return reference;
  return reference.title || reference.name || reference.label || reference.email || fallback;
};

export const getReferenceLabels = (references) => (Array.isArray(references) ? references : [])
  .map((reference) => getReferenceLabel(reference, ''))
  .filter(Boolean);

export const getProductImageUrl = (image) => {
  if (!image) return PRODUCT_IMAGE_PLACEHOLDER;
  if (/^(data:|https?:\/\/)/i.test(image)) return image;

  const normalized = String(image).replace(/\\/g, '/').replace(/^\/+/, '');
  return getAssetUrl(normalized.startsWith('uploads/') ? `/${normalized}` : `/uploads/${normalized}`);
};

const getEffectivePrice = (product, originalPrice) => {
  const discountAmount = Math.max(0, toNumericValue(product?.discount_amount) || 0);
  const discountType = String(product?.discount_type || '').toLowerCase();
  const hasDiscount = originalPrice > 0
    && discountAmount > 0
    && (discountType === 'percentage' || discountType === 'fixed');

  if (!hasDiscount) return { effectivePrice: originalPrice, hasDiscount: false };

  const discount = discountType === 'percentage'
    ? originalPrice * Math.min(discountAmount, 100) / 100
    : discountAmount;

  return {
    effectivePrice: Math.max(0, originalPrice - discount),
    hasDiscount: true,
  };
};

// Listing status integer mapping:
// 0 = Inactive, 1 = Active, 2 = Pending, 3 = Sold
export const LISTING_STATUSES = [
  { value: 1, label: 'Active',   description: 'Product is available to buyers', color: 'green' },
  { value: 2, label: 'Pending',  description: 'Order or transaction in progress', color: 'amber' },
  { value: 0, label: 'Inactive', description: 'Seller paused this listing',       color: 'gray' },
  { value: 3, label: 'Sold',     description: 'Product has been sold',             color: 'red' },
];

export const getListingStatus = (status) => {
  const numeric = Number(status);
  return LISTING_STATUSES.find((s) => s.value === numeric) || LISTING_STATUSES[0];
};

const isActiveStatus = (status) => Number(status) === 1;

const getAvailabilityLabel = (status) => {
  switch (Number(status)) {
    case 1:  return 'Available';
    case 3:  return 'Sold';
    case 2:  return 'Pending';
    case 0:
    default: return 'Unavailable';
  }
};

export function getProductDisplayFields(product = {}) {
  const originalPrice = Math.max(0, toNumericValue(product.price) || 0);
  const pricing = getEffectivePrice(product, originalPrice);
  const categories = getReferenceLabels(product.categories);
  const isAvailable = isActiveStatus(product.status);
  const listingStatus = getListingStatus(product.status);

  return {
    id: product._id || product.id || '',
    title: product.title || 'Untitled product',
    subtitle: product.subtitle || '',
    coverImage: getProductImageUrl(product.cover_image),
    originalPrice,
    effectivePrice: pricing.effectivePrice,
    hasDiscount: pricing.hasDiscount,
    formattedOriginalPrice: formatProductPrice(originalPrice),
    formattedEffectivePrice: formatProductPrice(pricing.effectivePrice),
    categories,
    categoryLabel: categories[0] || 'Uncategorized',
    seller: getReferenceLabel(product.user_id, 'ReSellia seller'),
    condition: getProductCondition(product),
    isAvailable,
    availabilityLabel: getAvailabilityLabel(product.status),
    listingStatus,
  };
}