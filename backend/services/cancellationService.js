const mongoose = require('mongoose');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const OrderStatus = require('../models/OrderStatus');
const Payment = require('../models/Payment');
const User = require('../models/User');
const Product = require('../models/Product');
const ShippingAddress = require('../models/ShippingAddress');
const paymentService = require('./paymentService');
const { generateCancellationPDF, generateRefundPDF } = require('../utils/pdfGenerator');
const { sendEmailWithAttachment } = require('../utils/emailService');
const { createNotification } = require('../utils/notificationService');

const toNumber = (val) => {
  if (val && typeof val === 'object') {
    if ('$numberDecimal' in val) return Number(val.$numberDecimal);
    if (typeof val.toString === 'function') return Number(val.toString());
  }
  return Number(val) || 0;
};

/**
 * Send an Order Cancellation PDF email to the Buyer.
 * Idempotent: checks order.cancellationEmailSent to prevent duplicate emails.
 *
 * @param {string|mongoose.Types.ObjectId} orderId
 * @param {Object} [details] - { cancelledBy, reason, cancelledAt }
 * @returns {Promise<{success: boolean, alreadySent?: boolean, messageId?: string, error?: string}>}
 */
const sendCancellationPDFEmail = async (orderId, details = {}) => {
  try {
    console.log(`[CancellationService] Generating cancellation PDF for order ${orderId}...`);
    const order = await Order.findById(orderId)
      .populate('user_id')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('order_status_id');

    if (!order) {
      console.error(`[CancellationService] Order ${orderId} not found`);
      return { success: false, error: 'Order not found' };
    }

    if (order.cancellationEmailSent) {
      console.log(`[CancellationService] Cancellation email already sent for order #${order.invoice_no}`);
      return { success: true, alreadySent: true };
    }

    // Resolve buyer info
    let buyer = order.user_id;
    if (!buyer || typeof buyer !== 'object' || !buyer.email) {
      const rawUserId = order.user_id?._id || order.user_id;
      if (rawUserId) {
        buyer = await User.findById(rawUserId).lean();
      }
    }

    const buyerEmail = buyer?.email;
    const buyerName = buyer?.name || 'Valued Customer';

    if (!buyerEmail) {
      console.error(`[CancellationService] Cannot send cancellation email: No buyer email for order #${order.invoice_no}`);
      return { success: false, error: 'Buyer email not found' };
    }

    const orderProducts = await OrderProduct.find({ order_id: order._id }).populate('product_id');

    const orderForPdf = order.toObject ? order.toObject() : { ...order };
    orderForPdf.user_id = buyer;

    const cancelDetails = {
      cancelledBy: details.cancelledBy || order.cancelledBy || 'Seller',
      reason: details.reason || order.cancellation_reason || 'Order cancelled',
      cancelledAt: details.cancelledAt || order.cancelledAt || new Date(),
    };

    const pdfBuffer = await generateCancellationPDF(orderForPdf, orderProducts, cancelDetails);
    console.log(`[CancellationService] Cancellation PDF generated (${pdfBuffer.length} bytes) for #${order.invoice_no}`);

    const payMethod = order.payment_method || order.payment_id?.payment_method || 'Cash on Delivery';
    const isCOD = String(payMethod).toLowerCase().includes('cash') || String(payMethod).toLowerCase().includes('cod');
    const totalAmt = toNumber(order.total);

    const emailText =
      `Hello ${buyerName},\n\n` +
      `Your order #${order.invoice_no} has been cancelled.\n\n` +
      `Cancellation Reason: ${cancelDetails.reason}\n` +
      `Cancelled By: ${cancelDetails.cancelledBy}\n` +
      `Payment Method: ${payMethod}\n\n` +
      (isCOD
        ? `Since this order was placed with Cash on Delivery, no payment was collected. No refund is required.\n\n`
        : `An amount of ৳${totalAmt.toLocaleString()} has been queued for refund to your original payment method. You will receive a separate Refund Confirmation once the refund is successfully completed.\n\n`) +
      `Please find your official Order Cancellation Notice PDF attached.\n\n` +
      `If you have questions, please contact support@resellia.com.\n\n` +
      `Warm regards,\n` +
      `The ReSellia Team`;

    const emailResult = await sendEmailWithAttachment(
      buyerEmail,
      `ReSellia Order Cancellation - #${order.invoice_no}`,
      emailText,
      {
        filename: `Cancellation_${order.invoice_no}.pdf`,
        content: pdfBuffer,
      }
    );

    if (emailResult && emailResult.success) {
      order.cancellationEmailSent = true;
      order.cancellationEmailSentAt = new Date();
      await order.save();
      console.log(`[CancellationService] ✅ Cancellation PDF delivered to ${buyerEmail} for #${order.invoice_no}`);
      return { success: true, messageId: emailResult.messageId };
    } else {
      console.error(`[CancellationService] ❌ Failed to deliver cancellation email: ${emailResult?.error}`);
      return { success: false, error: emailResult?.error };
    }
  } catch (err) {
    console.error('[CancellationService] sendCancellationPDFEmail error:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Send a Refund Confirmation PDF email to the Buyer.
 * Strict gate: only sends if refund is actually completed (status === 'Refunded').
 * Idempotent: checks order.refundEmailSent to prevent duplicate emails.
 *
 * @param {string|mongoose.Types.ObjectId} orderId
 * @param {Object} [details] - { refundId, refundAmount, refundDate, reason }
 * @returns {Promise<{success: boolean, alreadySent?: boolean, messageId?: string, error?: string}>}
 */
const sendRefundPDFEmail = async (orderId, details = {}) => {
  try {
    console.log(`[CancellationService] Verifying refund status for order ${orderId}...`);
    const order = await Order.findById(orderId)
      .populate('user_id')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('order_status_id');

    if (!order) {
      console.error(`[CancellationService] Order ${orderId} not found`);
      return { success: false, error: 'Order not found' };
    }

    if (order.refundEmailSent) {
      console.log(`[CancellationService] Refund email already sent for order #${order.invoice_no}`);
      return { success: true, alreadySent: true };
    }

    const payMethod = order.payment_method || order.payment_id?.payment_method || 'Cash on Delivery';
    const isCOD = String(payMethod).toLowerCase().includes('cash') || String(payMethod).toLowerCase().includes('cod');

    if (isCOD) {
      console.log(`[CancellationService] Skipping refund PDF: order #${order.invoice_no} is Cash on Delivery`);
      return { success: false, error: 'Refund PDF is not applicable for Cash on Delivery orders.' };
    }

    // STRICT REFUND GATE: Order or Payment MUST be in completed 'Refunded' status
    const isRefundCompleted = order.refund_status === 'Refunded' || order.payment_id?.status === 'Refunded';
    if (!isRefundCompleted) {
      console.warn(`[CancellationService] ⚠️ STRICT GATE: Refund is not yet completed for order #${order.invoice_no} (Order refund_status: '${order.refund_status}', Payment status: '${order.payment_id?.status}'). Withholding Refund PDF.`);
      return { success: false, error: 'Refund has not completed successfully yet. Refund PDF will not be sent.' };
    }

    // Resolve buyer info
    let buyer = order.user_id;
    if (!buyer || typeof buyer !== 'object' || !buyer.email) {
      const rawUserId = order.user_id?._id || order.user_id;
      if (rawUserId) {
        buyer = await User.findById(rawUserId).lean();
      }
    }

    const buyerEmail = buyer?.email;
    const buyerName = buyer?.name || 'Valued Customer';

    if (!buyerEmail) {
      console.error(`[CancellationService] Cannot send refund email: No buyer email for order #${order.invoice_no}`);
      return { success: false, error: 'Buyer email not found' };
    }

    const orderProducts = await OrderProduct.find({ order_id: order._id }).populate('product_id');

    const orderForPdf = order.toObject ? order.toObject() : { ...order };
    orderForPdf.user_id = buyer;

    const refundAmt = details.refundAmount !== undefined
      ? details.refundAmount
      : (toNumber(order.refund_amount) || toNumber(order.total));

    const refundDetails = {
      refundId: details.refundId || order.refund_transaction_id || order.payment_id?.refund_id || 'N/A',
      refundAmount: refundAmt,
      refundDate: details.refundDate || order.refund_datetime || new Date(),
      reason: details.reason || order.cancellation_reason || 'Order cancellation refund',
    };

    const pdfBuffer = await generateRefundPDF(orderForPdf, orderProducts, refundDetails);
    console.log(`[CancellationService] Refund PDF generated (${pdfBuffer.length} bytes) for #${order.invoice_no}`);

    const emailText =
      `Hello ${buyerName},\n\n` +
      `Your refund for order #${order.invoice_no} has been processed successfully!\n\n` +
      `Refund Summary:\n` +
      `• Order Number: #${order.invoice_no}\n` +
      `• Refunded Amount: ৳${refundAmt.toLocaleString()}\n` +
      `• Payment Method: ${payMethod}\n` +
      `• Refund Reference ID: ${refundDetails.refundId}\n` +
      `• Refund Date: ${new Date(refundDetails.refundDate).toLocaleString()}\n\n` +
      `The refund has been credited back to your original payment method. Depending on your card issuer or bank, please allow 3-5 business days for the funds to reflect.\n\n` +
      `Please find your official Refund Confirmation PDF attached.\n\n` +
      `Thank you for shopping with ReSellia.\n\n` +
      `Warm regards,\n` +
      `The ReSellia Billing Team`;

    const emailResult = await sendEmailWithAttachment(
      buyerEmail,
      `ReSellia Refund Confirmation - #${order.invoice_no}`,
      emailText,
      {
        filename: `Refund_${order.invoice_no}.pdf`,
        content: pdfBuffer,
      }
    );

    if (emailResult && emailResult.success) {
      order.refundEmailSent = true;
      order.refundEmailSentAt = new Date();
      await order.save();
      console.log(`[CancellationService] ✅ Refund Confirmation PDF delivered to ${buyerEmail} for #${order.invoice_no}`);
      return { success: true, messageId: emailResult.messageId };
    } else {
      console.error(`[CancellationService] ❌ Failed to deliver refund email: ${emailResult?.error}`);
      return { success: false, error: emailResult?.error };
    }
  } catch (err) {
    console.error('[CancellationService] sendRefundPDFEmail error:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Central orchestrator for cancelling an order and handling refunds & email workflows.
 * Works seamlessly across Seller cancellations, Admin cancellations, and Seller blocking.
 *
 * Workflow:
 * 1. Mark order status as 'Cancelled'.
 * 2. Restore products to Active (status: 1) if not seller blocked.
 * 3. Cash on Delivery:
 *    - Immediately dispatch Order Cancellation PDF to Buyer.
 *    - No refund needed, no Refund PDF sent.
 * 4. Stripe / Online Paid:
 *    - Immediately dispatch Order Cancellation PDF to Buyer FIRST.
 *    - Mark order refund_status as 'Processing' or initiate refund via paymentService.processRefund.
 *    - When refund completes successfully, mark as 'Refunded'.
 *    - Dispatch separate Refund Confirmation PDF to Buyer ONLY after refund completes.
 *
 * @param {Object} params
 * @param {string|mongoose.Types.ObjectId} params.orderId
 * @param {string} params.cancelledBy - 'seller' | 'admin' | 'system_seller_block'
 * @param {string} [params.reason]
 * @param {boolean} [params.restoreProducts=true]
 * @param {boolean} [params.autoEmail=true]
 * @returns {Promise<{success: boolean, order: Object, payment: Object, refundResult?: Object}>}
 */
const processOrderCancellationAndRefund = async ({
  orderId,
  cancelledBy = 'seller',
  reason = 'Order cancelled',
  restoreProducts = true,
  autoEmail = true,
}) => {
  try {
    const order = await Order.findById(orderId)
      .populate('order_status_id', 'title')
      .populate('payment_id');

    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }

    const currentStatusTitle = order.order_status_id?.title || 'Pending';
    if (currentStatusTitle === 'Delivered') {
      throw new Error(`Delivered order #${order.invoice_no} cannot be cancelled.`);
    }

    // Idempotency check: if order is already cancelled and refunded
    const isAlreadyCancelled = currentStatusTitle === 'Cancelled';
    const isAlreadyRefunded = order.refund_status === 'Refunded';

    // 1. Find or create 'Cancelled' OrderStatus
    let cancelledStatusDoc = await OrderStatus.findOne({ title: 'Cancelled' });
    if (!cancelledStatusDoc) {
      cancelledStatusDoc = await OrderStatus.create({ title: 'Cancelled', description: 'Order cancelled' });
    }

    order.order_status_id = cancelledStatusDoc._id;
    order.cancellation_reason = reason;
    order.cancelledBy = cancelledBy;
    if (!order.cancelledAt) {
      order.cancelledAt = new Date();
    }
    if (cancelledBy.includes('seller_block')) {
      order.cancelled_due_to_seller_block = true;
    }

    // 2. Restore products back to Active (status: 1) if requested and seller is not blocked
    if (restoreProducts && !cancelledBy.includes('seller_block')) {
      try {
        const orderItems = await OrderProduct.find({ order_id: order._id }).select('product_id').lean();
        const cancelledProductIds = orderItems.map((op) => op.product_id).filter(Boolean);
        if (cancelledProductIds.length > 0) {
          await Product.updateMany(
            { _id: { $in: cancelledProductIds }, status: 3, seller_blocked: { $ne: true } },
            { $set: { status: 1 } }
          );
          console.log(`[CancellationService] Restored ${cancelledProductIds.length} product(s) to Active (status: 1).`);
        }
      } catch (restoreErr) {
        console.error('[CancellationService] Product restore error:', restoreErr);
      }
    }

    // 3. Resolve Payment
    let payment = order.payment_id;
    if (!payment) {
      payment = await Payment.findOne({ order_id: order._id });
    }

    const payMethod = payment?.payment_method || order.payment_method || 'Cash on Delivery';
    const payStatus = payment?.status || 'Pending';
    const isCOD = String(payMethod).toLowerCase().includes('cash') || String(payMethod).toLowerCase().includes('cod');
    const isPaidOnline = payStatus === 'Paid' || (!isCOD && (Boolean(payment?.transaction_id) || payMethod === 'Stripe'));

    let refundResult = null;

    if (isCOD) {
      // ─── Cash on Delivery (COD) ───
      if (!payment) {
        payment = await Payment.create({
          order_id: order._id,
          payment_method: payMethod,
          amount: order.total,
          status: 'Cancelled',
        });
      } else {
        payment.status = 'Cancelled';
        await payment.save();
      }

      order.payment_id = payment._id;
      order.refund_amount = 0;
      order.refund_status = 'N/A (Cash on Delivery)';
      await order.save();

      // Buyer notification
      await createNotification({
        recipientId: order.user_id,
        recipientRole: 'buyer',
        type: 'order_cancelled',
        title: '⚠️ Order Cancelled',
        message: `Your Cash on Delivery order #${order.invoice_no} has been cancelled (${reason}). No payment was collected.`,
        link: '/buyer/orders',
      });

      // Email: Send ONLY Cancellation PDF
      if (autoEmail && !order.cancellationEmailSent) {
        await sendCancellationPDFEmail(order._id, {
          cancelledBy,
          reason,
          cancelledAt: order.cancelledAt,
        });
      }
    } else {
      // ─── Stripe / Online Payment (Prepaid) ───
      const rawAmt = payment?.amount || order.total || 0;
      const amtToRefund = toNumber(rawAmt);

      // STEP 1: Immediately email the Order Cancellation PDF to the Buyer FIRST
      order.refund_status = isAlreadyRefunded ? 'Refunded' : 'Processing';
      await order.save();

      if (autoEmail && !order.cancellationEmailSent) {
        await sendCancellationPDFEmail(order._id, {
          cancelledBy,
          reason,
          cancelledAt: order.cancelledAt,
        });
      }

      // STEP 2: Initiate refund through payment service (if not already refunded)
      if (!isAlreadyRefunded) {
        refundResult = await paymentService.processRefund({
          paymentId: payment?._id,
          transactionId: payment?.transaction_id,
          amount: amtToRefund,
          reason: `Order cancelled (${reason})`,
        });

        const isSuccess = refundResult && (refundResult.status === 'Refunded' || refundResult.success);

        if (!payment) {
          payment = await Payment.create({
            order_id: order._id,
            payment_method: payMethod,
            amount: order.total,
            status: isSuccess ? 'Refunded' : 'Processing',
            refund_id: refundResult?.refundId || null,
            refund_status: isSuccess ? 'Refunded' : 'Processing',
            refund_datetime: isSuccess ? new Date() : null,
          });
        } else {
          payment.status = isSuccess ? 'Refunded' : 'Processing';
          payment.refund_id = refundResult?.refundId || payment.refund_id;
          payment.refund_status = isSuccess ? 'Refunded' : 'Processing';
          if (isSuccess) payment.refund_datetime = new Date();
          await payment.save();
        }

        order.payment_id = payment._id;
        order.refund_amount = amtToRefund;
        order.refund_status = isSuccess ? 'Refunded' : 'Processing';
        if (isSuccess) {
          order.refund_transaction_id = refundResult?.refundId || payment.refund_id;
          order.refund_datetime = new Date();
        }
        await order.save();

        if (isSuccess) {
          // Buyer Notification for Refund
          await createNotification({
            recipientId: order.user_id,
            recipientRole: 'buyer',
            type: 'order_cancelled',
            title: '💳 Refund Processed',
            message: `A full refund of ৳${amtToRefund.toLocaleString()} has been processed for your cancelled order #${order.invoice_no}.`,
            link: '/buyer/orders',
          });

          // STEP 3: Dispatch separate Refund Confirmation PDF ONLY after refund successfully completes
          if (autoEmail && !order.refundEmailSent) {
            await sendRefundPDFEmail(order._id, {
              refundId: order.refund_transaction_id,
              refundAmount: amtToRefund,
              refundDate: order.refund_datetime,
              reason,
            });
          }
        }
      } else {
        // Already refunded previously
        if (autoEmail && !order.refundEmailSent) {
          await sendRefundPDFEmail(order._id, {
            refundId: order.refund_transaction_id || payment?.refund_id,
            refundAmount: amtToRefund,
            refundDate: order.refund_datetime || payment?.refund_datetime,
            reason,
          });
        }
      }
    }

    // 4. Synchronize parent order if sub-order was cancelled
    if (order.is_sub_order && order.parent_order_id) {
      try {
        const siblingSubOrders = await Order.find({ parent_order_id: order.parent_order_id })
          .populate('order_status_id', 'title')
          .lean();
        const allCancelled = siblingSubOrders.every((s) => s.order_status_id?.title === 'Cancelled');
        if (allCancelled) {
          await Order.findByIdAndUpdate(order.parent_order_id, {
            order_status_id: cancelledStatusDoc._id,
            cancellation_reason: `All items cancelled: ${reason}`,
            cancelledBy,
            cancelledAt: new Date(),
          });
        }
      } catch (parentSyncErr) {
        console.error('[CancellationService] Parent order sync error:', parentSyncErr);
      }
    }

    return {
      success: true,
      order,
      payment,
      refundResult,
    };
  } catch (error) {
    console.error('[CancellationService] processOrderCancellationAndRefund error:', error);
    throw error;
  }
};

module.exports = {
  sendCancellationPDFEmail,
  sendRefundPDFEmail,
  processOrderCancellationAndRefund,
};
