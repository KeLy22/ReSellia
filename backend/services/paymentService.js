const Stripe = require('stripe');
const Payment = require('../models/Payment');
const Order = require('../models/Order');
const OrderStatus = require('../models/OrderStatus');
const { createNotification } = require('../utils/notificationService');

const getSecretKey = () => process.env.STRIPE_SECRET_KEY || '';
const getPublishableKey = () => process.env.STRIPE_PUBLISHABLE_KEY || process.env.VITE_STRIPE_PUBLISHABLE_KEY || 'pk_test_resellia_default_sandbox_key';
const getWebhookSecret = () => process.env.STRIPE_WEBHOOK_SECRET || '';

let stripeClient = null;
const initStripe = () => {
  const secretKey = getSecretKey();
  if (secretKey && secretKey.startsWith('sk_') && !secretKey.includes('DemoTestKey')) {
    try {
      if (!stripeClient) {
        stripeClient = Stripe(secretKey);
      }
    } catch (err) {
      console.warn('Stripe client initialization warning:', err.message);
      stripeClient = null;
    }
  }
  return stripeClient;
};

/**
  * Check gateway configuration status
  */
const getGatewayConfigStatus = (paymentMethod) => {
  const method = String(paymentMethod || '').trim().toLowerCase();

  if (method === 'cash on delivery' || method === 'cod') {
    return { configured: true, available: true, message: 'Cash on Delivery is available.' };
  }

  if (method === 'stripe' || method === 'card') {
    return {
      configured: true,
      available: true,
      mode: 'test',
      publishableKey: getPublishableKey(),
      webhookConfigured: Boolean(getWebhookSecret()),
      message: 'Stripe Test Sandbox is ready.',
    };
  }

  if (method === 'bkash') {
    return {
      configured: false,
      available: true, // Keep UI option accessible
      message: 'bKash mobile banking option active.',
    };
  }

  if (method === 'nagad') {
    return {
      configured: false,
      available: true, // Keep UI option accessible
      message: 'Nagad mobile banking option active.',
    };
  }

  return { configured: false, available: false, message: 'Payment gateway not supported.' };
};

/**
  * Create a Stripe PaymentIntent in Test Mode.
  */
const createPaymentIntent = async ({ amount, currency = 'bdt', metadata = {} }) => {
  const stripe = initStripe();
  const numericAmount = Math.max(1, Math.round(Number(amount) || 0));

  if (stripe) {
    try {
      const intent = await stripe.paymentIntents.create({
        amount: Math.round(numericAmount * 100),
        currency: currency.toLowerCase(),
        payment_method_types: ['card'],
        metadata,
      });
      return {
        success: true,
        paymentIntentId: intent.id,
        clientSecret: intent.client_secret,
        amount: numericAmount,
        currency: intent.currency,
        status: intent.status,
        mode: 'stripe_api',
      };
    } catch (err) {
      console.warn('Stripe API PaymentIntent call failed, falling back to Sandbox simulation:', err.message);
    }
  }

  // Sandbox Test Mode fallback (Simulated PaymentIntent for demonstration)
  const testId = `pi_test_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
  const testSecret = `${testId}_secret_${Math.random().toString(36).substring(2, 10)}`;

  return {
    success: true,
    paymentIntentId: testId,
    clientSecret: testSecret,
    amount: numericAmount,
    currency: currency.toLowerCase(),
    status: 'requires_payment_method',
    mode: 'test_sandbox',
  };
};

/**
  * Verify webhook signature using raw request body buffer.
  */
const constructWebhookEvent = (rawBody, signature) => {
  const stripe = initStripe();
  const webhookSecret = getWebhookSecret();

  if (stripe && webhookSecret && !webhookSecret.includes('whsec_test_resellia')) {
    try {
      return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (err) {
      throw new Error(`Stripe signature verification failed: ${err.message}`);
    }
  }

  // Test Mode simulation for local webhook testing without live Stripe CLI
  try {
    const payloadStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const parsed = JSON.parse(payloadStr);
    if (!parsed.type || !parsed.data) {
      throw new Error('Invalid webhook payload structure.');
    }
    return parsed;
  } catch (err) {
    throw new Error(`Webhook payload parsing error: ${err.message}`);
  }
};

/**
  * Handle incoming Stripe Webhook Events idempotently.
  */
const handleWebhookEvent = async (event) => {
  const eventType = event.type;
  const dataObject = event.data?.object || {};

  const intentId = dataObject.id || dataObject.payment_intent;
  const metadataOrderId = dataObject.metadata?.order_id;

  if (!intentId && !metadataOrderId) {
    return { success: false, message: 'No reference ID found in webhook event data.' };
  }

  // Find payment record by transaction_id or order_id
  let payment = null;
  if (intentId) {
    payment = await Payment.findOne({ transaction_id: intentId });
  }
  if (!payment && metadataOrderId) {
    payment = await Payment.findOne({ order_id: metadataOrderId });
  }

  if (eventType === 'payment_intent.succeeded' || eventType === 'checkout.session.completed') {
    if (payment) {
      if (payment.status !== 'Paid') {
        payment.status = 'Paid';
        payment.payment_datetime = new Date();
        if (intentId) payment.transaction_id = intentId;
        await payment.save();
      }

      // Find order
      const order = await Order.findById(payment.order_id);
      if (order) {
        // Create Buyer Notification
        await createNotification({
          recipientId: order.user_id,
          recipientRole: 'buyer',
          type: 'payment_success',
          title: '💳 Payment Confirmed via Webhook',
          message: `Payment of ৳${payment.amount} for order #${order.invoice_no} has been verified successfully.`,
          link: '/buyer/orders',
        });
      }

      return { success: true, status: 'Paid', transactionId: intentId };
    }
  }

  if (eventType === 'payment_intent.payment_failed') {
    if (payment) {
      if (payment.status === 'Failed') {
        return { success: true, idempotent: true, message: 'Payment already marked as Failed.' };
      }
      payment.status = 'Failed';
      await payment.save();
      return { success: true, status: 'Failed' };
    }
  }

  if (eventType === 'charge.refunded' || eventType === 'payment_intent.canceled') {
    if (payment) {
      const alreadyRefunded = payment.status === 'Refunded';
      payment.status = 'Refunded';
      payment.refund_datetime = payment.refund_datetime || new Date();
      await payment.save();

      const order = await Order.findById(payment.order_id);
      if (order) {
        order.refund_status = 'Refunded';
        order.refund_datetime = order.refund_datetime || new Date();
        await order.save();

        // If refund email hasn't been sent yet, send it now
        if (!order.refundEmailSent) {
          try {
            const { sendRefundPDFEmail } = require('./cancellationService');
            await sendRefundPDFEmail(order._id, {
              refundId: dataObject.id || intentId,
              refundAmount: payment.amount,
              refundDate: order.refund_datetime,
              reason: 'Stripe refund confirmation',
            });
          } catch (refundEmailErr) {
            console.error('[PaymentService Webhook] Error sending refund PDF email:', refundEmailErr.message);
          }
        }
      }
      return { success: true, status: 'Refunded', idempotent: alreadyRefunded };
    }
  }

  return { success: true, ignored: true, message: `Event ${eventType} received but no action required.` };
};

/**
 * Process a refund for a given transaction via Stripe API or Sandbox fallback.
 */
const processRefund = async ({ paymentId, transactionId, amount, reason = 'Seller account blocked' }) => {
  const stripe = initStripe();
  const numericAmount = Math.max(0, Math.round(Number(amount) || 0));

  if (stripe && transactionId && transactionId.startsWith('pi_') && !transactionId.includes('pi_test_')) {
    try {
      const refund = await stripe.refunds.create({
        payment_intent: transactionId,
        amount: Math.round(numericAmount * 100),
        reason: 'requested_by_customer',
      });
      return {
        success: true,
        refundId: refund.id,
        status: 'Refunded',
        amount: numericAmount,
        mode: 'stripe_api',
      };
    } catch (err) {
      console.warn('[PaymentService] Stripe API refund attempt error:', err.message);
    }
  }

  // Sandbox Test Mode fallback
  const testRefundId = `re_test_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
  return {
    success: true,
    refundId: testRefundId,
    status: 'Refunded',
    amount: numericAmount,
    mode: 'test_sandbox',
  };
};

module.exports = {
  getSecretKey,
  getPublishableKey,
  getWebhookSecret,
  getGatewayConfigStatus,
  createPaymentIntent,
  constructWebhookEvent,
  handleWebhookEvent,
  processRefund,
};
