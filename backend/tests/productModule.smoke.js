const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');

const baseUrl = process.env.SMOKE_BASE_URL || 'http://localhost:5001';
const fixturePath = path.join(__dirname, '.product-smoke.png');
const fixtureBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=',
  'base64',
);

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
  console.log(`PASS: ${message}`);
};

const api = async (pathname, { token, method = 'GET', body } = {}) => {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  return { response, payload };
};

const imagePart = () => new Blob([fixtureBytes], { type: 'image/png' });

const localImageExists = (urlPath) => fs.existsSync(path.join(__dirname, '..', urlPath.replace(/^\//, '')));

const run = async () => {
  let token;
  let productId;

  fs.writeFileSync(fixturePath, fixtureBytes);
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await User.findOne({ email: process.env.ADMIN_EMAIL });
  if (!admin) throw new Error('Configured admin user was not found');
  token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  await mongoose.disconnect();

  const [types, brands, categories] = await Promise.all([
    api('/api/catalog/types'),
    api('/api/catalog/brands'),
    api('/api/catalog/categories'),
  ]);
  const typeId = types.payload.data?.[0]?._id;
  const brandId = brands.payload.data?.[0]?._id;
  const categoryId = categories.payload.data?.[0]?._id;
  assert(typeId && brandId && categoryId, 'catalog fixtures are available');

  try {
    const invalidCreate = await api('/api/products', {
      token,
      method: 'POST',
      body: {
        title: `Invalid condition ${Date.now()}`,
        price: 125,
        type_id: typeId,
        brand_id: brandId,
        category_ids: [categoryId],
        condition: 'Used',
      },
    });
    assert(invalidCreate.response.status === 400, 'invalid condition is rejected during product create');

    const createForm = new FormData();
    createForm.set('title', `Product module smoke ${Date.now()}`);
    createForm.set('subtitle', 'clear me');
    createForm.set('description', 'clear me too');
    createForm.set('condition', 'Excellent');
    createForm.set('price', '125');
    createForm.set('type_id', typeId);
    createForm.set('brand_id', brandId);
    createForm.set('category_ids', JSON.stringify([categoryId]));
    createForm.set('discount_type', 'percentage');
    createForm.set('discount_amount', '10');
    createForm.set('status', '1');
    createForm.append('cover_image', imagePart(), 'cover.png');
    createForm.append('more_images', imagePart(), 'more-one.png');
    createForm.append('more_images', imagePart(), 'more-two.png');

    const created = await api('/api/products', { token, method: 'POST', body: createForm });
    assert(created.response.status === 201, `product create succeeds (${created.response.status})`);
    productId = created.payload.data._id;
    const originalImages = created.payload.data.more_images;
    assert(originalImages.length === 2, 'product create stores two additional images');
    assert(created.payload.data.admin_commission?.$numberDecimal === '10', 'admin commission has the server default');
    assert(created.payload.data.posted_datetime, 'posted datetime is server-set');
    assert(created.payload.data.publish_datetime, 'publish datetime is server-set when published');
    assert(created.payload.data.condition === 'Excellent', 'product create stores condition');

    const updateForm = new FormData();
    updateForm.set('subtitle', '');
    updateForm.set('description', '');
    updateForm.set('existing_more_images', JSON.stringify([originalImages[1]]));
    updateForm.append('more_images', imagePart(), 'replacement.png');
    const updated = await api(`/api/products/${productId}`, { token, method: 'PUT', body: updateForm });
    assert(updated.response.status === 200, `mixed image/clear update succeeds (${updated.response.status})`);
    const finalImages = updated.payload.data.more_images;
    assert(finalImages.length === 2, 'final additional-image array has exactly retained plus new images');
    assert(finalImages.includes(originalImages[1]) && !finalImages.includes(originalImages[0]), 'removed image is dropped and retained image remains');
    assert(updated.payload.data.subtitle === '' && updated.payload.data.description === '', 'empty optional strings clear stored values');
    assert(!localImageExists(originalImages[0]), 'removed product image file is deleted from disk');
    assert(finalImages.every(localImageExists), 'retained and newly uploaded files remain in the product upload directory');

    const invalidDiscount = await api(`/api/products/${productId}`, {
      token,
      method: 'PUT',
      body: { discount_type: 'percent' },
    });
    assert(invalidDiscount.response.status === 400, 'invalid discount enum is rejected');

    const invalidCondition = await api(`/api/products/${productId}`, {
      token,
      method: 'PUT',
      body: { condition: 'Used' },
    });
    assert(invalidCondition.response.status === 400, 'invalid condition enum is rejected');

    const conditionUpdate = await api(`/api/products/${productId}`, {
      token,
      method: 'PUT',
      body: { condition: 'Antique' },
    });
    assert(conditionUpdate.response.status === 200 && conditionUpdate.payload.data.condition === 'Antique', 'valid condition update is stored');

    const [publicDetails, publicList, sellerList] = await Promise.all([
      api(`/api/products/${productId}`),
      api('/api/products'),
      api('/api/products/seller/mine', { token }),
    ]);
    assert(publicDetails.payload.data?.condition === 'Antique', 'buyer product details API returns condition');
    assert(publicList.payload.data?.find((item) => item._id === productId)?.condition === 'Antique', 'public product list API returns condition');
    assert(sellerList.payload.data?.find((item) => item._id === productId)?.condition === 'Antique', 'seller product list API returns condition');

    const blockedDelete = await api(`/api/catalog/categories/${categoryId}`, { token, method: 'DELETE' });
    assert(blockedDelete.response.status === 409, 'catalog deletion is blocked while a product references the category');
    assert(
      /Cannot delete.+\d+ products? use this category/i.test(blockedDelete.payload.message),
      'catalog deletion error reports the referencing product count',
    );

    await api('/api/cart', { token, method: 'DELETE' });
    const firstAdd = await api('/api/cart/items', { token, method: 'POST', body: { product_id: productId } });
    assert(firstAdd.response.status === 201 && firstAdd.payload.data.items.length === 1, 'cart stores one unit of the product');
    assert(firstAdd.payload.data.subtotal === 112.5, 'cart subtotal sums one discounted product price without quantity');
    const duplicateAdd = await api('/api/cart/items', { token, method: 'POST', body: { product_id: productId } });
    assert(duplicateAdd.response.status === 409 && /Already in your cart/i.test(duplicateAdd.payload.message), 'duplicate cart add is blocked clearly');
    const quantityUpdate = await api(`/api/cart/items/${firstAdd.payload.data.items[0]._id}`, {
      token,
      method: 'PUT',
      body: { quantity: 3 },
    });
    assert(quantityUpdate.response.status === 404, 'cart quantity-update endpoint no longer exists');
  } finally {
    if (token) await api('/api/cart', { token, method: 'DELETE' }).catch(() => undefined);
    if (token && productId) {
      const removed = await api(`/api/products/${productId}`, { token, method: 'DELETE' }).catch(() => null);
      assert(removed?.response.status === 200, 'temporary smoke-test product is cleaned up');
    }
    fs.rmSync(fixturePath, { force: true });
  }
};

run()
  .then(() => console.log('Product module API smoke test completed successfully.'))
  .catch(async (error) => {
    console.error(`FAIL: ${error.message}`);
    await mongoose.disconnect().catch(() => undefined);
    fs.rmSync(fixturePath, { force: true });
    process.exitCode = 1;
  });