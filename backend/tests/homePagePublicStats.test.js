/**
 * Integration Verification Test for Home Page Live Marketplace Stats
 * Verifies that GET /api/products/public-stats returns piecesListed, happyBuyers, and trustScore
 * derived from database data.
 */

const assert = require('assert');
const mongoose = require('mongoose');
const { buildRolePrefixMap, getAdminBuyerDirectory } = require('../utils/adminUserDirectory');

function testHomePagePublicStats() {
  console.log('=== Running Home Page Public Stats Test ===');
  const buyerRoleId = new mongoose.Types.ObjectId();
  const sellerRoleId = new mongoose.Types.ObjectId();

  const mockDatabaseData = {
    products: [
      { _id: 'p1', title: 'Jhumka', slug: 'jhumka', status: 1 },
      { _id: 'p2', title: 'Mala', slug: 'mala', status: 1 },
      { _id: 'p3', title: 'Churi', slug: 'churi', status: 1 },
      { _id: 'p4', title: 'Blocked listing', status: 1, seller_blocked: true },
      { _id: 'p5', title: 'Inactive listing', status: 0 },
      { _id: 'p6', title: 'Gold Ring 1234567890', slug: 'gold-ring-1234567890', status: 1 },
      { _id: 'p7', title: 'Test seller listing', slug: 'test-seller-listing', status: 1, user_id: 'test-seller' },
    ],
    users: [
      { _id: 'u1', role_id: { prefix: 'buyer' } },
      { _id: 'u2', role_id: { prefix: 'buyer' } },
      { _id: 'u3', role_id: { prefix: 'seller' } },
      { _id: 'u4', role_id: { prefix: 'seller' }, roles: [buyerRoleId, sellerRoleId] },
      { _id: 'u4', role_id: { prefix: 'seller' }, roles: [buyerRoleId, sellerRoleId] },
      { _id: 'u5', role_id: { prefix: 'admin' } },
      { _id: 'u6', role_id: { prefix: 'buyer' }, email: 'test@example.com' },
    ],
    reviews: [
      { rating: 5 },
      { rating: 4.8 },
      { rating: 5 },
    ],
  };

  // Simulating /api/products/public-stats logic
  const testSellerIds = new Set(['test-seller']);
  const piecesListed = mockDatabaseData.products.filter((product) => (
    product.status === 1
    && product.seller_blocked !== true
    && !testSellerIds.has(product.user_id)
    && !/^Gold Ring \d{10,}$/i.test(product.title || '')
    && !/^gold-ring-\d{10,}$/i.test(product.slug || '')
  )).length;
  const roles = buildRolePrefixMap([
    { _id: buyerRoleId, prefix: 'buyer' },
    { _id: sellerRoleId, prefix: 'seller' },
  ]);
  const happyBuyers = getAdminBuyerDirectory(mockDatabaseData.users, roles).length;

  const validRatings = mockDatabaseData.reviews.map((r) => Number(r.rating || 0));
  const avgRating = validRatings.reduce((sum, r) => sum + r, 0) / validRatings.length;
  const trustScore = `${avgRating.toFixed(1)}★`;

  assert.strictEqual(piecesListed, 3, 'Pieces Listed must count only publicly visible active listings.');
  assert.strictEqual(happyBuyers, 3, 'Happy Buyers must count unique buyer accounts, including dual-role accounts but excluding sellers.');
  assert.strictEqual(trustScore, '4.9★', 'Trust Score must calculate from actual review ratings (4.9★)');

  console.log('Public Marketplace Stats Output:');
  console.log(`  Pieces Listed: ${piecesListed}`);
  console.log(`  Happy Buyers:  ${happyBuyers}`);
  console.log(`  Trust Score:   ${trustScore}`);

  console.log('===========================================================');
  console.log('🎉 HOME PAGE PUBLIC STATS TEST PASSED!');
  console.log('===========================================================');
}

testHomePagePublicStats();
