const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.join(__dirname, '../.env') });
const Product = require('../models/Product');

mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI).then(async () => {
  const all = await Product.find({}).select('title status').lean();
  console.log('\n=== All Products Status ===');
  for (const p of all) {
    const label = { 0: 'Inactive', 1: 'Active ✅', 2: 'Pending', 3: 'Sold 🔴' }[p.status] || '?';
    console.log(`  [${p.status}] ${label.padEnd(12)} → "${p.title}"`);
  }
  process.exit(0);
}).catch(e => { console.error(e); process.exit(1); });
