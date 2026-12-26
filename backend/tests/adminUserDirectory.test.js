const assert = require('assert');
const mongoose = require('mongoose');
const {
  buildAdminUserCounts,
  buildRolePrefixMap,
  getAdminBuyerDirectory,
  getAdminSellerDirectory,
  getAdminUserDirectory,
} = require('../utils/adminUserDirectory');

const users = [
  { _id: 'buyer-1', role_id: { prefix: 'buyer' }, email: 'buyer@example.test' },
  { _id: 'seller-1', role_id: { prefix: 'seller' }, email: 'seller@example.test' },
  { _id: 'dual-1', role_id: { prefix: 'buyer' }, roles: ['seller'], email: 'dual@example.test' },
  { _id: 'dual-1', role_id: { prefix: 'seller' }, email: 'dual@example.test' },
  { _id: 'legacy-buyer', role_id: { prefix: 'user' }, email: 'legacy@example.test' },
  { _id: 'admin-1', role_id: { prefix: 'admin' }, email: 'admin@example.test' },
  { _id: 'test-1', role_id: { prefix: 'buyer' }, email: 'test@example.com' },
  { _id: 'test-2', role_id: { prefix: 'seller' }, name: 'Test Seller 2' },
];

const directoryUsers = getAdminUserDirectory(users);
const buyerUsers = getAdminBuyerDirectory(users);
const sellerUsers = getAdminSellerDirectory(users);
const counts = buildAdminUserCounts(users);

assert.strictEqual(directoryUsers.length, 4, 'Directory total should match unique, non-admin, non-test accounts.');
assert.deepStrictEqual(
  buyerUsers.map((user) => user._id).sort(),
  ['buyer-1', 'dual-1', 'legacy-buyer'],
  'Buyer directory should include buyer-role accounts and dual-role accounts exactly once.'
);
assert.deepStrictEqual(
  sellerUsers.map((user) => user._id).sort(),
  ['dual-1', 'seller-1'],
  'Seller directory should include unique accounts with seller access, including dual-role accounts.'
);
assert.deepStrictEqual(counts, {
  total: 4,
  buyers: 3,
  sellers: 2,
  buyerPercentage: 75,
  sellerPercentage: 50,
});

const buyerRoleId = new mongoose.Types.ObjectId();
const sellerRoleId = new mongoose.Types.ObjectId();
const rolePrefixById = buildRolePrefixMap([
  { _id: buyerRoleId, prefix: 'buyer' },
  { _id: sellerRoleId, prefix: 'seller' },
]);
const referencedRoleUsers = [
  {
    _id: 'dual-role-reference',
    role_id: { prefix: 'seller' },
    roles: [buyerRoleId, sellerRoleId],
  },
];

assert.strictEqual(
  getAdminBuyerDirectory(referencedRoleUsers, rolePrefixById).length,
  1,
  'ObjectId role references should resolve buyer access for dual-role accounts.'
);
assert.deepStrictEqual(buildAdminUserCounts(referencedRoleUsers, rolePrefixById), {
  total: 1,
  buyers: 1,
  sellers: 1,
  buyerPercentage: 100,
  sellerPercentage: 100,
});

console.log('Admin user directory count tests passed.');
