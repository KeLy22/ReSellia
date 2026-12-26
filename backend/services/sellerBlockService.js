const mongoose = require('mongoose');
const User = require('../models/User');
const Product = require('../models/Product');
const Order = require('../models/Order');
const OrderProduct = require('../models/OrderProduct');
const OrderStatus = require('../models/OrderStatus');
const Payment = require('../models/Payment');
const { processRefund } = require('./paymentService');
const { createNotification, notifyAdmins } = require('../utils/notificationService');

/**
 * Safely handles seller blocking:
 * - Updates user status to blocked, sets blockedAt and blockReason.
 * - Updates product statuses: Active (status: 1) products become Inactive (status: 0) with pre_block_status = 1.
 * - Preserves genuinely Sold products (status: 3).
 * - Finds all active (non-Delivered, non-Cancelled) orders associated with the seller.
 * - Cancels active orders (Pending, Confirmed, Processing, Shipped).
 * - Products in cancelled orders become Inactive (status: 0), NOT Sold (status: 3).
 * - Creates/updates Payment documents with 'Refunded' or 'Cancelled' status.
 * - For prepaid/online paid orders: calls processRefund, sets Payment status to 'Refunded', records refund amount, notifies buyer.
 * - For Cash on Delivery: sets Payment status to 'Cancelled', refund amount 0, notifies buyer.
 * - Leaves Delivered orders untouched.
 * - Stores block records on the User document for Admin tracking.
 * - Sends Admin system alert notification.
 */
const handleSellerBlock = async (sellerId, blockReason = 'Blocked by Admin') => {
  try {
    const seller = await User.findById(sellerId);
    if (!seller) {
      console.warn(`[SellerBlock] Seller ${sellerId} not found`);
      return { success: false, message: 'Seller not found' };
    }

    const sellerObjId = mongoose.Types.ObjectId.isValid(sellerId) ? new mongoose.Types.ObjectId(sellerId) : sellerId;

    // 1. Update seller User document
    seller.isBlocked = true;
    seller.accountStatus = 'blocked';
    seller.status = 'Blocked';
    seller.blockedAt = new Date();
    seller.blockReason = blockReason;

    // 2. Hide & deactivate seller products:
    // Mark products that are currently Active (status: 1) as Inactive (status: 0) and set pre_block_status = 1
    const activeProductsUpdate = await Product.updateMany(
      { user_id: { $in: [sellerId, sellerObjId] }, status: 1 },
      { $set: { status: 0, pre_block_status: 1, seller_blocked: true } }
    );

    // Flag all other products of this seller as seller_blocked: true (preserving genuine status 3 (Sold) or status 0 (Inactive))
    const allProductsUpdate = await Product.updateMany(
      { user_id: { $in: [sellerId, sellerObjId] } },
      { $set: { seller_blocked: true } }
    );

    console.log(
      `[SellerBlock] Product status update for seller ${sellerId}: ` +
      `${activeProductsUpdate.modifiedCount} active product(s) changed to Inactive (status: 0), ` +
      `${allProductsUpdate.modifiedCount} total product(s) flagged seller_blocked.`
    );

    // 3. Find all orders associated with this seller
    const sellerProducts = await Product.find({ user_id: { $in: [sellerId, sellerObjId] } }).select('_id');
    const sellerProductIds = sellerProducts.map((p) => p._id);

    const orderProducts = await OrderProduct.find({ product_id: { $in: sellerProductIds } }).select('order_id');
    const orderProductOrderIds = orderProducts.map((op) => op.order_id?.toString()).filter(Boolean);

    const directOrders = await Order.find({ seller_id: { $in: [sellerId, sellerObjId] } }).select('_id parent_order_id');
    const directOrderIds = directOrders.map((o) => o._id.toString());
    const parentOrderIdsFromDirect = directOrders.map((o) => o.parent_order_id?.toString()).filter(Boolean);

    const subOrdersOfSeller = await Order.find({ is_sub_order: true, seller_id: { $in: [sellerId, sellerObjId] } }).select('parent_order_id');
    const parentOrderIdsFromSub = subOrdersOfSeller.map((so) => so.parent_order_id?.toString()).filter(Boolean);

    const allAssociatedOrderIds = [...new Set([...orderProductOrderIds, ...directOrderIds, ...parentOrderIdsFromDirect, ...parentOrderIdsFromSub])];

    let cancelledOrdersCount = 0;
    let totalRefundedAmount = 0;
    const blockRecords = [];

    if (allAssociatedOrderIds.length > 0) {
      const orders = await Order.find({ _id: { $in: allAssociatedOrderIds } })
        .populate('order_status_id', 'title')
        .populate('payment_id');

      let cancelledStatusDoc = await OrderStatus.findOne({ title: 'Cancelled' });
      if (!cancelledStatusDoc) {
        cancelledStatusDoc = await OrderStatus.create({ title: 'Cancelled', description: 'Order cancelled' });
      }

      for (const order of orders) {
        const currentStatusTitle = order.order_status_id?.title || 'Pending';

        // DO NOT affect Delivered or already Cancelled orders
        if (currentStatusTitle === 'Delivered' || currentStatusTitle === 'Cancelled') {
          continue;
        }

        // Ensure products in cancelled orders belonging to this seller are marked as Inactive (status: 0), NOT Sold (status: 3)
        const orderItems = await OrderProduct.find({ order_id: order._id }).select('product_id');
        const itemProductIds = orderItems.map((op) => op.product_id).filter(Boolean);

        if (itemProductIds.length > 0) {
          await Product.updateMany(
            { _id: { $in: itemProductIds }, user_id: { $in: [sellerId, sellerObjId] } },
            { $set: { status: 0, pre_block_status: 1, seller_blocked: true } }
          );
        }

        // Cancel order, send Cancellation PDF immediately, and process refund & send Refund PDF if online paid
        const { processOrderCancellationAndRefund } = require('./cancellationService');
        const cancelResult = await processOrderCancellationAndRefund({
          orderId: order._id,
          cancelledBy: 'system_seller_block',
          reason: `Order cancelled because the seller account is no longer available or has been blocked (${blockReason})`,
          restoreProducts: false,
          autoEmail: true,
        });

        const updatedOrder = cancelResult.order;
        const updatedPayment = cancelResult.payment;
        const refundAmt = Number(updatedOrder.refund_amount?.$numberDecimal || updatedOrder.refund_amount || 0);
        totalRefundedAmount += refundAmt;
        cancelledOrdersCount++;

        blockRecords.push({
          orderId: updatedOrder._id,
          invoiceNo: updatedOrder.invoice_no,
          buyerId: updatedOrder.user_id,
          totalAmount: Number(updatedOrder.total?.$numberDecimal || updatedOrder.total || 0),
          paymentMethod: updatedPayment?.payment_method || updatedOrder.payment_method || 'Cash on Delivery',
          paymentStatus: updatedPayment?.status || 'Cancelled',
          refundStatus: updatedOrder.refund_status || (refundAmt > 0 ? 'Refunded' : 'Cancelled (Unpaid)'),
          refundAmount: refundAmt,
          cancelledAt: updatedOrder.cancelledAt || new Date(),
        });
      }
    }

    seller.blockRecords = blockRecords;
    await seller.save();

    // Notify Admin
    await notifyAdmins({
      type: 'system_alert',
      title: '🚫 Seller Account Blocked',
      message: `Seller "${seller.name}" (${seller.email}) was blocked (${blockReason}). ${cancelledOrdersCount} active order(s) cancelled, total refunded: ৳${totalRefundedAmount.toLocaleString()}.`,
      link: '/dashboard/sellers',
    });

    console.log(
      `[SellerBlock] Complete for ${seller.name} (${sellerId}). ` +
      `${cancelledOrdersCount} active orders cancelled, total refunded: ৳${totalRefundedAmount}`
    );

    return {
      success: true,
      seller,
      cancelledOrdersCount,
      totalRefundedAmount,
      blockRecords,
    };
  } catch (error) {
    console.error('[SellerBlock Error]', error);
    throw error;
  }
};

/**
 * Restores products when a seller is unblocked:
 * - Products that were Active before seller block (pre_block_status: 1) are restored to Active (status: 1).
 * - Genuinely Sold products (status: 3) and manually Inactive products (status: 0) remain untouched.
 * - Resets seller_blocked flag.
 */
const unblockSellerProducts = async (sellerId, { resetWarningCount = true } = {}) => {
  try {
    const sellerObjId = mongoose.Types.ObjectId.isValid(sellerId) ? new mongoose.Types.ObjectId(sellerId) : sellerId;
    const userFields = {
      isBlocked: false,
      status: 'Active',
      blockedAt: null,
      blockReason: '',
    };
    if (resetWarningCount) {
      userFields.warningCount = 0;
      userFields.accountStatus = 'active';
    } else {
      const seller = await User.findById(sellerId).select('warningCount').lean();
      userFields.accountStatus = seller?.warningCount > 0 ? 'warned' : 'active';
    }

    // Restore seller User document status
    await User.updateOne(
      { _id: sellerId },
      { $set: userFields }
    );

    // Restore products that were Active prior to seller block (pre_block_status === 1) back to Active (status: 1)
    const restoredActive = await Product.updateMany(
      { user_id: { $in: [sellerId, sellerObjId] }, pre_block_status: 1 },
      { $set: { status: 1, pre_block_status: null, seller_blocked: false } }
    );

    // Clear seller_blocked flag for all products of this seller
    const clearedFlags = await Product.updateMany(
      { user_id: { $in: [sellerId, sellerObjId] } },
      { $set: { seller_blocked: false } }
    );

    console.log(
      `[UnblockSellerProducts] Restored ${restoredActive.modifiedCount} product(s) back to Active (status: 1) for seller ${sellerId}.`
    );

    return {
      success: true,
      restoredActiveCount: restoredActive.modifiedCount,
      totalClearedCount: clearedFlags.modifiedCount,
    };
  } catch (error) {
    console.error('[UnblockSellerProducts Error]', error);
    throw error;
  }
};

module.exports = {
  handleSellerBlock,
  unblockSellerProducts,
};
