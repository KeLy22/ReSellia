const mongoose = require('mongoose');
const CartItem = require('../models/CartItem');
const Product = require('../models/Product');
const { CART_ITEM_TTL_SECONDS } = require('./cartConstants');

const CART_ITEM_TTL_MS = CART_ITEM_TTL_SECONDS * 1000;
const CHECKOUT_LOCK_TTL_MS = 10 * 60 * 1000;

const getExpiredCartItemFilter = (cartId, now = new Date()) => ({
  cart_id: cartId,
  createdAt: { $lte: new Date(now.getTime() - CART_ITEM_TTL_MS) },
});

const expireCartItems = (cartId, now = new Date()) => (
  CartItem.deleteMany(getExpiredCartItemFilter(cartId, now))
);

const removeCartItemsForProducts = (productIds) => {
  const uniqueIds = [...new Set((productIds || []).filter(Boolean).map(String))];
  if (!uniqueIds.length) return Promise.resolve({ deletedCount: 0 });
  return CartItem.deleteMany({ product_id: { $in: uniqueIds } });
};

const isProductInStock = (product, quantity = 1) => (
  Boolean(product && product.status === 1 && Number.isInteger(quantity) && quantity === 1)
);

const hasAvailableCartStock = (items) => {
  const quantitiesByProduct = new Map();
  for (const item of items) {
    if (!item.product_id || item.product_id.status !== 1 || !Number.isInteger(item.quantity) || item.quantity < 1) {
      return false;
    }
    const productId = String(item.product_id._id || item.product_id);
    quantitiesByProduct.set(productId, (quantitiesByProduct.get(productId) || 0) + item.quantity);
  }
  return [...quantitiesByProduct.values()].every((quantity) => quantity === 1);
};

const normalizeSelectedCartItemIds = (ids) => {
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string')) return null;
  const normalizedIds = ids.map((id) => id.trim().toLowerCase());
  if (normalizedIds.some((id) => !mongoose.isValidObjectId(id))) return null;
  if (new Set(normalizedIds).size !== normalizedIds.length) return null;
  return normalizedIds;
};

const acquireCheckoutLock = (productId, lockId, now = new Date()) => (
  Product.findOneAndUpdate(
    {
      _id: productId,
      status: 1,
      seller_blocked: { $ne: true },
      $or: [
        { checkout_lock_expires_at: null },
        { checkout_lock_expires_at: { $lte: now } },
      ],
    },
    {
      $set: {
        checkout_lock_id: lockId,
        checkout_lock_expires_at: new Date(now.getTime() + CHECKOUT_LOCK_TTL_MS),
      },
    },
    { new: true }
  )
);

const releaseCheckoutLocks = (productIds, lockId) => {
  if (!productIds.length) return Promise.resolve({ modifiedCount: 0 });
  return Product.updateMany(
    { _id: { $in: productIds }, checkout_lock_id: lockId },
    { $unset: { checkout_lock_id: 1, checkout_lock_expires_at: 1 } }
  );
};

const finalizeProductSale = (productIds, lockId, now = new Date()) => (
  Product.updateMany(
    {
      _id: { $in: productIds },
      status: 1,
      checkout_lock_id: lockId,
      checkout_lock_expires_at: { $gt: now },
    },
    {
      $set: { status: 3 },
      $unset: { checkout_lock_id: 1, checkout_lock_expires_at: 1 },
    }
  )
);

module.exports = {
  CART_ITEM_TTL_SECONDS,
  acquireCheckoutLock,
  expireCartItems,
  finalizeProductSale,
  getExpiredCartItemFilter,
  hasAvailableCartStock,
  isProductInStock,
  normalizeSelectedCartItemIds,
  releaseCheckoutLocks,
  removeCartItemsForProducts,
};
