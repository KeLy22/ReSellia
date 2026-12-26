const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Settings = require('../models/Settings');
const paymentService = require('../services/paymentService');
const {
  expireCartItems,
  hasAvailableCartStock,
  normalizeSelectedCartItemIds,
  removeCartItemsForProducts,
} = require('../utils/cartLifecycle');

const router = express.Router();

const toNumber = (value) => {
  if (value && typeof value === 'object') {
    if ('$numberDecimal' in value) return Number(value.$numberDecimal);
    if (typeof value.toString === 'function') return Number(value.toString());
  }
  return Number(value);
};

const getEffectivePrice = (product) => {
  const price = Math.max(0, toNumber(product?.price) || 0);
  const amount = Math.max(0, toNumber(product?.discount_amount) || 0);
  const type = String(product?.discount_type || '').toLowerCase();
  if (!price || !amount || !['percentage', 'fixed'].includes(type)) return price;
  const discount = type === 'percentage' ? price * Math.min(amount, 100) / 100 : amount;
  return Math.max(0, price - discount);
};

// GET /api/payments/config — gateway configuration and publishable key
router.get('/config', (req, res) => {
  return res.json({
    success: true,
    data: {
      stripe: paymentService.getGatewayConfigStatus('stripe'),
      bkash: paymentService.getGatewayConfigStatus('bkash'),
      nagad: paymentService.getGatewayConfigStatus('nagad'),
      cod: paymentService.getGatewayConfigStatus('cash on delivery'),
    },
  });
});

// POST /api/payments/create-intent — generate a Stripe PaymentIntent for cart total
router.post('/create-intent', authMiddleware, async (req, res) => {
  try {
    const selectedCartItemIds = normalizeSelectedCartItemIds(req.body?.cart_item_ids);
    if (!selectedCartItemIds) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one valid cart item before paying.',
      });
    }

    const cart = await Cart.findOne({ user_id: req.user.id });
    if (!cart) {
      return res.status(400).json({ success: false, message: 'Your cart is empty.' });
    }

    await expireCartItems(cart._id);
    const cartItems = await CartItem.find({
      cart_id: cart._id,
      _id: { $in: selectedCartItemIds },
    })
      .populate({
        path: 'product_id',
        select: 'title price discount_type discount_amount status user_id',
        match: { seller_blocked: { $ne: true } },
      });

    if (!cartItems.length) {
      return res.status(409).json({
        success: false,
        message: 'Your selected cart items are no longer available. Refresh your cart and select items again.',
      });
    }
    if (cartItems.length !== selectedCartItemIds.length) {
      return res.status(409).json({
        success: false,
        message: 'One or more selected items have expired or are no longer in your cart. Refresh and select items again.',
      });
    }

    if (!hasAvailableCartStock(cartItems)) {
      const soldProductIds = cartItems
        .filter((item) => item.product_id?.status === 3)
        .map((item) => item.product_id._id);
      if (soldProductIds.length) await removeCartItemsForProducts(soldProductIds);
      return res.status(409).json({
        success: false,
        message: 'Some products in your cart are sold out or exceed the available stock. Refresh your cart before paying.',
      });
    }

    // Load admin settings for shipping & tax rates
    let adminSettings = await Settings.findOne().sort({ updatedAt: -1 });

    const dRate = adminSettings?.domesticRate ? Number(adminSettings.domesticRate.$numberDecimal || adminSettings.domesticRate) : 60;
    const eRate = adminSettings?.expressRate ? Number(adminSettings.expressRate.$numberDecimal || adminSettings.expressRate) : (adminSettings?.internationalRate ? Number(adminSettings.internationalRate.$numberDecimal || adminSettings.internationalRate) : 120);
    const fsEnabled = adminSettings?.freeShippingEnabled !== undefined ? Boolean(adminSettings.freeShippingEnabled) : true;
    const fsThreshold = adminSettings?.freeShippingThreshold ? Number(adminSettings.freeShippingThreshold.$numberDecimal || adminSettings.freeShippingThreshold) : 5000;
    const taxEnabled = adminSettings?.taxEnabled !== undefined ? Boolean(adminSettings.taxEnabled) : true;
    const defaultTaxRate = adminSettings?.defaultTaxRate ? Number(adminSettings.defaultTaxRate.$numberDecimal || adminSettings.defaultTaxRate) : 8.5;

    const isExpressChoice = (req.body.shipping_method || '').toLowerCase() === 'express';
    const chosenRate = isExpressChoice ? eRate : dRate;

    // Group cart items by seller to calculate shipping per seller
    const sellerGroups = {};
    for (const item of cartItems) {
      const sellerId = item.product_id?.user_id ? item.product_id.user_id.toString() : 'unknown';
      if (!sellerGroups[sellerId]) sellerGroups[sellerId] = [];
      sellerGroups[sellerId].push(item);
    }

    let subtotal = 0;
    let shipping_cost = 0;
    let tax_cost = 0;

    for (const sId of Object.keys(sellerGroups)) {
      const sItems = sellerGroups[sId];
      const sSubtotal = sItems.reduce((sum, item) => sum + getEffectivePrice(item.product_id) * (item.quantity || 1), 0);
      const sFreeShipping = fsEnabled && sSubtotal >= fsThreshold;
      const sShipping = sFreeShipping ? 0 : chosenRate;
      const sTax = taxEnabled ? Math.round(sSubtotal * (defaultTaxRate / 100)) : 0;

      subtotal += sSubtotal;
      shipping_cost += sShipping;
      tax_cost += sTax;
    }

    const total = subtotal + shipping_cost + tax_cost;

    const intentResult = await paymentService.createPaymentIntent({
      amount: total,
      currency: 'bdt',
      metadata: {
        user_id: req.user.id,
        items_count: cartItems.length,
      },
    });

    return res.json({
      success: true,
      data: intentResult,
    });
  } catch (err) {
    console.error('Create PaymentIntent error:', err);
    return res.status(500).json({ success: false, message: 'Could not initialize Stripe payment intent.' });
  }
});

// POST /api/payments/stripe/webhook — Stripe Webhook Endpoint
router.post('/stripe/webhook', async (req, res) => {
  const signature = req.headers['stripe-signature'];

  try {
    const rawBody = req.body;
    if (!rawBody) {
      return res.status(400).json({ success: false, message: 'Missing raw request body.' });
    }

    const event = paymentService.constructWebhookEvent(rawBody, signature);
    const result = await paymentService.handleWebhookEvent(event);

    return res.status(200).json({ received: true, result });
  } catch (err) {
    console.error('Stripe Webhook Error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
});

module.exports = router;
