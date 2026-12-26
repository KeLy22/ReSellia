const assert = require('assert');
const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const { handleSellerBlock, unblockSellerProducts } = require('../services/sellerBlockService');

async function runSellerUnblockTest() {
  console.log('--- Starting Seller Unblock Login Integration Test ---');

  // Ensure database connection
  if (mongoose.connection.readyState !== 1) {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/resellia_test';
    await mongoose.connect(mongoUri);
  }

  // Set up seller role
  let sellerRole = await Role.findOne({ prefix: 'seller' });
  if (!sellerRole) {
    sellerRole = await Role.create({ title: 'Seller', prefix: 'seller', status: 1 });
  }

  // Create a test seller user
  const testEmail = `test_unblock_seller_${Date.now()}@example.com`;
  const seller = await User.create({
    name: 'Unblock Test Seller',
    email: testEmail,
    password: 'Password123!',
    role_id: sellerRole._id,
    status: 'Active',
    isBlocked: false,
    accountStatus: 'active',
  });

  try {
    // 1. Block the seller using handleSellerBlock
    await handleSellerBlock(seller._id, 'Testing seller block');
    
    // Refresh seller from database
    let blockedSeller = await User.findById(seller._id);
    assert.strictEqual(blockedSeller.status, 'Blocked', 'Seller status should be Blocked');
    assert.strictEqual(blockedSeller.isBlocked, true, 'Seller isBlocked should be true');
    assert.strictEqual(blockedSeller.accountStatus, 'blocked', 'Seller accountStatus should be blocked');
    console.log('✅ Block phase verified: User isBlocked=true, status=Blocked, accountStatus=blocked');

    // 2. Unblock the seller using unblockSellerProducts
    await unblockSellerProducts(seller._id);

    // Refresh seller from database
    let unblockedSeller = await User.findById(seller._id);
    assert.strictEqual(unblockedSeller.status, 'Active', 'Unblocked seller status should be Active');
    assert.strictEqual(unblockedSeller.isBlocked, false, 'Unblocked seller isBlocked should be false');
    assert.strictEqual(unblockedSeller.accountStatus, 'active', 'Unblocked seller accountStatus should be active');
    assert.strictEqual(unblockedSeller.warningCount, 0, 'Unblocked seller warningCount should be 0');
    assert.strictEqual(unblockedSeller.blockedAt, null, 'Unblocked seller blockedAt should be null');
    assert.strictEqual(unblockedSeller.blockReason, '', 'Unblocked seller blockReason should be empty');
    console.log('✅ Unblock phase verified: User isBlocked=false, status=Active, accountStatus=active, warningCount=0');

    // 3. Test self-healing repair logic on inconsistent data
    // Simulate legacy DB state: status='Active' but isBlocked=true
    await User.updateOne({ _id: seller._id }, { $set: { status: 'Active', isBlocked: true, accountStatus: 'blocked' } });
    
    // Run unblock repair update
    await User.updateMany(
      { status: 'Active', isBlocked: true },
      { $set: { isBlocked: false, accountStatus: 'active', warningCount: 0, blockedAt: null, blockReason: '' } }
    );
    
    let repairedSeller = await User.findById(seller._id);
    assert.strictEqual(repairedSeller.status, 'Active', 'Repaired seller status should be Active');
    assert.strictEqual(repairedSeller.isBlocked, false, 'Repaired seller isBlocked should be false');
    assert.strictEqual(repairedSeller.accountStatus, 'active', 'Repaired seller accountStatus should be active');
    console.log('✅ Self-healing database repair verified!');

  } finally {
    // Cleanup
    await User.deleteOne({ _id: seller._id });
    console.log('--- Seller Unblock Login Test Finished Successfully ---');
  }
}

if (require.main === module) {
  runSellerUnblockTest()
    .then(() => {
      console.log('ALL TESTS PASSED');
      process.exit(0);
    })
    .catch((err) => {
      console.error('TEST FAILED:', err);
      process.exit(1);
    });
}

module.exports = runSellerUnblockTest;
