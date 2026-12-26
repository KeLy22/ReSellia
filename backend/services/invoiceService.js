const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const User = require('../models/User');
const ShippingAddress = require('../models/ShippingAddress');
const Payment = require('../models/Payment');
const OrderStatus = require('../models/OrderStatus');
const Product = require('../models/Product');
const { generateInvoicePDF } = require('../utils/pdfGenerator');
const { sendEmailWithAttachment } = require('../utils/emailService');

/**
 * Generates a PDF invoice and sends it to the buyer.
 * Checks for duplicate emails to prevent sending multiple times.
 * @param {string} orderId - The Order ID
 * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
 */
const generateAndSendInvoice = async (orderId) => {
  try {
    console.log(`[InvoiceService] Starting invoice generation workflow for Order ID: ${orderId}`);
    const order = await Order.findById(orderId)
      .populate('user_id')
      .populate('shipping_address_id')
      .populate('payment_id')
      .populate('order_status_id');

    if (!order) {
      console.error(`[InvoiceService] Order not found: ${orderId}`);
      return { success: false, error: `Order not found: ${orderId}` };
    }

    const statusTitle = order.order_status_id?.title || 'Pending';
    if (statusTitle === 'Pending' || statusTitle === 'Cancelled') {
      console.log(`[InvoiceService] Skipping invoice PDF generation for order #${order.invoice_no}: Order status is '${statusTitle}' (pending seller confirmation).`);
      return { success: false, error: `Order status is '${statusTitle}'. Order Confirmation PDF is only generated after seller confirms the order.` };
    }

    if (order.invoiceEmailSent) {
      console.log(`[InvoiceService] Invoice email already sent for order #${order.invoice_no}`);
      return { success: true, alreadySent: true };
    }

    // Resolve buyer details reliably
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
      console.error(`[InvoiceService] Cannot send invoice: No buyer email found for user_id '${order.user_id}' on order #${order.invoice_no}`);
      return { success: false, error: 'Buyer email not found' };
    }

    const orderProducts = await OrderProduct.find({ order_id: order._id })
      .populate('product_id');

    // Attach resolved buyer info to order object for PDF generation
    const orderForPdf = order.toObject ? order.toObject() : { ...order };
    orderForPdf.user_id = buyer;

    // Generate PDF Buffer
    console.log(`[InvoiceService] Generating PDF invoice for order #${order.invoice_no}...`);
    const pdfBuffer = await generateInvoicePDF(orderForPdf, orderProducts);
    console.log(`[InvoiceService] PDF buffer generated successfully (${pdfBuffer ? pdfBuffer.length : 0} bytes) for order #${order.invoice_no}`);

    // Send Email to buyer's registered email
    const emailResult = await sendEmailWithAttachment(
      buyerEmail,
      `ReSellia Order Confirmation - #${order.invoice_no}`,
      `Hello ${buyerName},\n\nThank you for your order! Your order #${order.invoice_no} has been confirmed. Please find your Order Confirmation PDF invoice attached.\n\nRegards,\nThe ReSellia Team`,
      {
        filename: `Invoice_${order.invoice_no}.pdf`,
        content: pdfBuffer,
      }
    );

    if (emailResult && emailResult.success) {
      // Mark as sent ONLY when email delivery succeeds
      order.invoiceGenerated = true;
      order.invoiceEmailSent = true;
      order.invoiceEmailSentAt = new Date();
      await order.save();

      console.log(`[InvoiceService] ✅ Invoice PDF successfully delivered to ${buyerEmail} for order #${order.invoice_no} (messageId: ${emailResult.messageId})`);
      return { success: true, messageId: emailResult.messageId };
    } else {
      console.error(`[InvoiceService] ❌ Failed to deliver invoice email to ${buyerEmail} for order #${order.invoice_no}: ${emailResult?.error || 'Unknown error'}`);
      return { success: false, error: emailResult?.error };
    }

  } catch (error) {
    console.error('[InvoiceService] Error in generateAndSendInvoice:', error.message || error);
    if (error.stack) {
      console.error(error.stack);
    }
    return { success: false, error: error.message || String(error) };
  }
};

module.exports = {
  generateAndSendInvoice,
};

