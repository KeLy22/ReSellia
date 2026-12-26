const assert = require('assert');
const CartItem = require('../models/CartItem');
const Product = require('../models/Product');
const {
  acquireCheckoutLock,
  expireCartItems,
  finalizeProductSale,
  getExpiredCartItemFilter,
  hasAvailableCartStock,
  isProductInStock,
  normalizeSelectedCartItemIds,
  releaseCheckoutLocks,
  removeCartItemsForProducts,
} = require('../utils/cartLifecycle');

const testCartItemExpiry = async () => {
  const now = new Date('2026-12-26T00:00:00.000Z');
  const expectedCutoff = new Date('2026-12-19T00:00:00.000Z');
  const filter = getExpiredCartItemFilter('cart-1', now);
  assert.strictEqual(filter.cart_id, 'cart-1');
  assert.strictEqual(filter.createdAt.$lte.toISOString(), expectedCutoff.toISOString());

  const ttlIndex = CartItem.schema.indexes().find(([keys]) => keys.createdAt === 1);
  assert.ok(ttlIndex, 'CartItem has a createdAt TTL index');
  assert.strictEqual(ttlIndex[1].expireAfterSeconds, 7 * 24 * 60 * 60);

  const originalDeleteMany = CartItem.deleteMany;
  let deletedWithFilter;
  CartItem.deleteMany = async (query) => {
    deletedWithFilter = query;
    return { deletedCount: 1 };
  };
  try {
    await expireCartItems('cart-1', now);
    assert.deepStrictEqual(deletedWithFilter, filter);
  } finally {
    CartItem.deleteMany = originalDeleteMany;
  }
};

const testAvailableListingStock = () => {
  assert.strictEqual(isProductInStock({ status: 1 }, 1), true);
  assert.strictEqual(isProductInStock({ status: 3 }, 1), false);
  assert.strictEqual(isProductInStock({ status: 1 }, 2), false);
  assert.strictEqual(isProductInStock({ status: 1 }, 1.5), false);

  assert.strictEqual(
    hasAvailableCartStock([{ product_id: { _id: 'product-1', status: 1 }, quantity: 1 }]),
    true
  );
  assert.strictEqual(
    hasAvailableCartStock([
      { product_id: { _id: 'product-1', status: 1 }, quantity: 1 },
      { product_id: { _id: 'product-1', status: 1 }, quantity: 1 },
    ]),
    false
  );
  assert.strictEqual(
    hasAvailableCartStock([{ product_id: { _id: 'product-1', status: 3 }, quantity: 1 }]),
    false
  );
};

const testSelectedCartItemIds = () => {
  const firstId = '64b000000000000000000001';
  const secondId = '64b000000000000000000002';
  assert.deepStrictEqual(
    normalizeSelectedCartItemIds([firstId.toUpperCase(), secondId]),
    [firstId, secondId]
  );
  assert.strictEqual(normalizeSelectedCartItemIds([]), null);
  assert.strictEqual(normalizeSelectedCartItemIds([firstId, firstId]), null);
  assert.strictEqual(normalizeSelectedCartItemIds([firstId, 'not-an-id']), null);
};

const testCheckoutLocks = async () => {
  const now = new Date('2026-12-26T00:00:00.000Z');
  const originalFindOneAndUpdate = Product.findOneAndUpdate;
  const originalUpdateMany = Product.updateMany;
  const originalCartDeleteMany = CartItem.deleteMany;
  const productUpdates = [];
  let cartDeleteFilter;

  Product.findOneAndUpdate = async (filter, update, options) => {
    productUpdates.push({ filter, update, options });
    return { _id: filter._id };
  };
  Product.updateMany = async (filter, update) => {
    productUpdates.push({ filter, update });
    return { modifiedCount: 1 };
  };
  CartItem.deleteMany = async (filter) => {
    cartDeleteFilter = filter;
    return { deletedCount: 1 };
  };

  try {
    await acquireCheckoutLock('product-1', 'lock-1', now);
    const acquisition = productUpdates[0];
    assert.strictEqual(acquisition.filter.status, 1);
    assert.strictEqual(acquisition.filter._id, 'product-1');
    assert.strictEqual(acquisition.update.$set.checkout_lock_id, 'lock-1');
    assert.strictEqual(
      acquisition.update.$set.checkout_lock_expires_at.toISOString(),
      new Date(now.getTime() + 10 * 60 * 1000).toISOString()
    );

    await finalizeProductSale(['product-1'], 'lock-1', now);
    assert.strictEqual(productUpdates[1].filter.checkout_lock_id, 'lock-1');
    assert.strictEqual(productUpdates[1].update.$set.status, 3);

    await releaseCheckoutLocks(['product-1'], 'lock-1');
    assert.strictEqual(productUpdates[2].filter.checkout_lock_id, 'lock-1');
    assert.ok(productUpdates[2].update.$unset.checkout_lock_id);

    await removeCartItemsForProducts(['product-1', 'product-1']);
    assert.deepStrictEqual(cartDeleteFilter, { product_id: { $in: ['product-1'] } });
  } finally {
    Product.findOneAndUpdate = originalFindOneAndUpdate;
    Product.updateMany = originalUpdateMany;
    CartItem.deleteMany = originalCartDeleteMany;
  }
};

Promise.resolve()
  .then(testCartItemExpiry)
  .then(testAvailableListingStock)
  .then(testSelectedCartItemIds)
  .then(testCheckoutLocks)
  .then(() => console.log('Cart lifecycle tests passed.'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
