const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');

// Load environment variables FIRST
dotenv.config();

const session = require('express-session');
const passport = require('./config/passport');
const Role = require('./models/Role');
const User = require('./models/User');
const Product = require('./models/Product');
const CartItem = require('./models/CartItem');
const ShippingAddress = require('./models/ShippingAddress');
const OrderStatus = require('./models/OrderStatus');
const Order = require('./models/Order');
const OrderProduct = require('./models/OrderProduct');
const Payment = require('./models/Payment');
const BuyerProductActivity = require('./models/BuyerProductActivity');
const ReviewReport = require('./models/ReviewReport');
const SellerAppeal = require('./models/SellerAppeal');

const app = express();

// Middleware
app.use(cors({ origin: 'http://localhost:5173', credentials: true }));

// Stripe Webhook requires raw request body for signature verification
app.use('/api/payments/stripe/webhook', express.raw({ type: 'application/json' }));

app.use(express.json());

const path = require('path');

// Serve uploaded files (avatars, etc.)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Session configuration
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'your-session-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === 'production',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
    },
  })

);

// Passport initialization
app.use(passport.initialize());
app.use(passport.session());

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/catalog', require('./routes/catalog'));
app.use('/api/products', require('./routes/products'));
app.use('/api/cart', require('./routes/cart'));
app.use('/api/wishlist', require('./routes/wishlist'));
app.use('/api/recommendations', require('./routes/recommendations'));
app.use('/api/review-cases', require('./routes/reviewCases'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/admin', require('./routes/admin'));

// Health check
app.get('/', (req, res) => res.json({ message: 'ReSellia API Running' }));

const ensureAdminUser = async () => {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPass = process.env.ADMIN_PASS;
  const adminName = process.env.ADMIN_NAME || 'System Admin';

  if (!adminEmail || !adminPass) {
    console.warn('Admin seed skipped: ADMIN_EMAIL or ADMIN_PASS is missing.');
    return;
  }

  let adminRole = await Role.findOne({ prefix: 'admin' });
  if (!adminRole) {
    adminRole = await Role.create({ title: 'Admin', prefix: 'admin', status: 1 });
  }

  let adminUser = await User.findOne({ email: adminEmail }).select('+password');

  if (!adminUser) {
    await User.create({
      role_id: adminRole._id,
      name: adminName,
      email: adminEmail,
      password: adminPass,
    });
    console.log('Admin user created');
    return;
  }

  if (!adminUser.password && adminUser.pass) {
    adminUser.password = adminUser.pass;
  }

  let updated = false;

  if (!adminUser.role_id || adminUser.role_id.toString() !== adminRole._id.toString()) {
    adminUser.role_id = adminRole._id;
    updated = true;
  }

  const passwordMatches = adminUser.password ? await adminUser.matchPassword(adminPass) : false;
  if (!passwordMatches) {
    adminUser.password = adminPass;
    updated = true;
  }

  if (updated) {
    await adminUser.save();
    console.log('Admin user updated');
  }
};

// Connect to MongoDB and start server
const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(async () => {
    console.log('MongoDB Connected');
    // Drop any legacy indexes that cause duplicate key errors on null values
    const dropStaleIndex = async (model, indexName) => {
      try {
        await model.collection.dropIndex(indexName);
      } catch (err) {
        // Index does not exist or already dropped
      }
    };
    await Promise.all([
      dropStaleIndex(Order, 'order_id_1'),
      dropStaleIndex(Payment, 'transaction_id_1'),
    ]);
    await Promise.all([
      Product.syncIndexes(),
      CartItem.syncIndexes(),
      Order.syncIndexes(),
      Payment.syncIndexes(),
      BuyerProductActivity.syncIndexes(),
      ReviewReport.syncIndexes(),
      SellerAppeal.syncIndexes(),
    ]);
    await ensureAdminUser();
    // Repair/sync any user documents in MongoDB that have inconsistent unblock status fields
    try {
      await User.updateMany(
        { isBlocked: false, $or: [{ status: 'Blocked' }, { accountStatus: 'blocked' }] },
        { $set: { status: 'Active', accountStatus: 'active', warningCount: 0, blockedAt: null, blockReason: '' } }
      );
      await User.updateMany(
        { status: 'Active', isBlocked: true },
        { $set: { isBlocked: false, accountStatus: 'active', warningCount: 0, blockedAt: null, blockReason: '' } }
      );
    } catch (syncErr) {
      console.error('Error syncing user unblock status:', syncErr);
    }
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });
