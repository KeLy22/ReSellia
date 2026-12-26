const PDFDocument = require('pdfkit');

/**
 * Helper to convert MongoDB Decimal128 or numbers to JS number
 */
const toNumber = (val) => {
  if (val && typeof val === 'object' && val.$numberDecimal) {
    return Number(val.$numberDecimal);
  }
  return Number(val) || 0;
};

/**
 * Helper to format currency
 */
const formatCurrency = (amount) => {
  return `BDT ${toNumber(amount).toLocaleString('en-IN', { minimumFractionDigits: 0 })}`;
};

/**
 * Generate a PDF Invoice for an order
 * @param {Object} order - Full populated order object
 * @param {Array} orderProducts - Array of populated order products
 * @returns {Promise<Buffer>} - A promise that resolves to the PDF buffer
 */
const generateInvoicePDF = (order, orderProducts) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const buffers = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });

      // --- BRANDING HEADER ---
      // Add a nice color band at the top
      doc.rect(0, 0, doc.page.width, 8).fill('#c8953f');

      // Left column: ReSellia info
      doc.fillColor('#c8953f')
        .fontSize(30)
        .font('Helvetica-Bold')
        .text('ReSellia', 50, 50);

      doc.fillColor('#777777')
        .fontSize(10)
        .font('Helvetica')
        .text('Your Trusted Jewelry Marketplace', 50, 85);

      // Right column: Tax Invoice text
      doc.fillColor('#333333')
        .fontSize(24)
        .font('Helvetica-Bold')
        .text('INVOICE', 0, 50, { align: 'right', width: doc.page.width - 50 });

      // Invoice Details (Right Side)
      doc.fontSize(10)
        .font('Helvetica-Bold')
        .text('Invoice Number:', 320, 90)
        .font('Helvetica')
        .text(order.invoice_no, 430, 90, { width: 115, align: 'right' });

      doc.font('Helvetica-Bold')
        .text('Order Date:', 320, 105)
        .font('Helvetica')
        .text(new Date(order.createdAt).toLocaleDateString(), 430, 105, { width: 115, align: 'right' });

      doc.font('Helvetica-Bold')
        .text('Payment Method:', 320, 120)
        .font('Helvetica')
        .text(order.payment_method || 'N/A', 430, 120, { width: 115, align: 'right' });

      // --- BILLING INFO ---
      doc.rect(50, 160, 250, 120).fillOpacity(0.05).fill('#c8953f');
      doc.fillOpacity(1);

      doc.fillColor('#333333')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('Billed To:', 60, 170);

      doc.font('Helvetica').fontSize(10);

      let customerY = 190;
      if (order.user_id) {
        doc.font('Helvetica-Bold').text(order.user_id.name || 'N/A', 60, customerY);
        customerY += 15;
        doc.font('Helvetica').text(`Email: ${order.user_id.email || 'N/A'}`, 60, customerY);
        customerY += 15;
      }

      if (order.shipping_address_id) {
        const addr = order.shipping_address_id;
        doc.text(`Phone: ${addr.phone || 'N/A'}`, 60, customerY);
        customerY += 15;
        doc.text(`${addr.address_line_1 || ''} ${addr.address_line_2 ? addr.address_line_2 : ''}`, 60, customerY);
        customerY += 15;
        doc.text([addr.city, addr.postal_area, addr.district, addr.state, addr.postal_code].filter(Boolean).join(', '), 60, customerY);
        customerY += 15;
        doc.text(`${addr.country || ''}`, 60, customerY);
      }

      const tableTop = Math.max(customerY + 30, 320);

      // --- TABLE HEADER ---
      doc.rect(50, tableTop, 495, 25).fillOpacity(0.05).fill('#000000');
      doc.fillOpacity(1);
      doc.fillColor('#333333').font('Helvetica-Bold').fontSize(10);

      doc.text('Item Description', 60, tableTop + 8, { width: 220 })
        .text('Qty', 280, tableTop + 8, { width: 50, align: 'center' })
        .text('Unit Price', 330, tableTop + 8, { width: 100, align: 'right' })
        .text('Total', 430, tableTop + 8, { width: 100, align: 'right' });

      doc.strokeColor('#e5e5e5').lineWidth(1).moveTo(50, tableTop + 25).lineTo(545, tableTop + 25).stroke();

      // --- TABLE ROWS ---
      let position = tableTop + 40;

      for (let i = 0; i < orderProducts.length; i++) {
        const item = orderProducts[i];
        const title = item.product_id ? item.product_id.title : 'Deleted Product';
        const qty = item.quantity || 1;
        const unitPrice = formatCurrency(item.price);
        const lineTotal = formatCurrency(item.total_price);

        doc.font('Helvetica').fontSize(10);
        doc.text(title, 60, position, { width: 220 })
          .text(qty.toString(), 280, position, { width: 50, align: 'center' })
          .text(unitPrice, 330, position, { width: 100, align: 'right' })
          .text(lineTotal, 430, position, { width: 100, align: 'right' });

        position += 20;
        doc.strokeColor('#f2f2f2').moveTo(50, position).lineTo(545, position).stroke();
        position += 15;

        // Handle page breaks if table is long
        if (position > 700) {
          doc.addPage();
          position = 50;
        }
      }

      // --- TOTALS ---
      const totalSectionY = position + 10;
      doc.rect(330, totalSectionY, 215, 120).fillOpacity(0.03).fill('#c8953f');
      doc.fillOpacity(1);
      doc.fillColor('#333333');

      let currentTotalY = totalSectionY + 15;

      doc.font('Helvetica-Bold')
        .text('Subtotal:', 350, currentTotalY)
        .font('Helvetica')
        .text(formatCurrency(order.subtotal), 430, currentTotalY, { width: 100, align: 'right' });

      currentTotalY += 25;

      doc.font('Helvetica-Bold')
        .text('Shipping:', 350, currentTotalY)
        .font('Helvetica')
        .text(formatCurrency(order.shipping_cost), 430, currentTotalY, { width: 100, align: 'right' });

      currentTotalY += 25;

      if (toNumber(order.tax_amount) > 0) {
        const taxRateLabel = order.tax_rate ? ` (${toNumber(order.tax_rate)}%)` : '';
        doc.font('Helvetica-Bold')
          .text(`Tax${taxRateLabel}:`, 350, currentTotalY)
          .font('Helvetica')
          .text(formatCurrency(order.tax_amount), 430, currentTotalY, { width: 100, align: 'right' });
        currentTotalY += 25;
      }

      doc.strokeColor('#c8953f').lineWidth(1.5).moveTo(330, currentTotalY).lineTo(545, currentTotalY).stroke();
      currentTotalY += 10;

      doc.font('Helvetica-Bold').fontSize(14)
        .text('Total:', 350, currentTotalY)
        .fillColor('#c8953f')
        .text(formatCurrency(order.total), 430, currentTotalY, { width: 100, align: 'right' });

      // --- FOOTER ---
      doc.fillColor('#777777')
        .font('Helvetica')
        .fontSize(9)
        .text(
          'Thank you for shopping with ReSellia. If you have any questions, contact support@resellia.com',
          50,
          doc.page.height - 90,
          { align: 'center', width: doc.page.width - 100, lineBreak: false }
        );

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Generate an Order Cancellation PDF
 * @param {Object} order - Full populated order object
 * @param {Array} orderProducts - Array of populated order products
 * @param {Object} [cancellationDetails] - { cancelledBy, reason, cancelledAt }
 * @returns {Promise<Buffer>} - Resolves to PDF Buffer
 */
const generateCancellationPDF = (order, orderProducts = [], cancellationDetails = {}) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const buffers = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });

      // Top color band (Dark Red / Rust)
      doc.rect(0, 0, doc.page.width, 8).fill('#b91c1c');

      // Left column: Brand
      doc.fillColor('#c8953f')
        .fontSize(30)
        .font('Helvetica-Bold')
        .text('ReSellia', 50, 45);

      doc.fillColor('#777777')
        .fontSize(10)
        .font('Helvetica')
        .text('Your Trusted Jewelry Marketplace', 50, 80);

      // Right column: Title
      doc.fillColor('#b91c1c')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('ORDER CANCELLATION', 0, 45, { align: 'right', width: doc.page.width - 50 });

      // Notice Banner
      doc.rect(50, 105, 495, 26).fillOpacity(0.08).fill('#b91c1c');
      doc.fillOpacity(1);
      doc.fillColor('#991b1b')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('NOTICE: This order has been cancelled. Please review the cancellation notice below.', 60, 113);

      // Order & Cancellation Details Box (Right Side)
      const detailsTop = 145;
      doc.rect(310, detailsTop, 235, 135).fillOpacity(0.04).fill('#000000');
      doc.fillOpacity(1);

      const cancelDate = cancellationDetails.cancelledAt || order.cancelledAt || new Date();
      const cancelDateStr = new Date(cancelDate).toLocaleDateString();
      const orderDateStr = new Date(order.createdAt || Date.now()).toLocaleDateString();
      const payMethod = order.payment_method || order.payment_id?.payment_method || 'Cash on Delivery';
      const isCOD = String(payMethod).toLowerCase().includes('cash') || String(payMethod).toLowerCase().includes('cod');

      let cancelBy = cancellationDetails.cancelledBy || order.cancelledBy || 'Seller';
      if (cancelBy === 'admin') cancelBy = 'Administrator';
      else if (cancelBy === 'seller') cancelBy = 'Seller';
      else if (cancelBy === 'buyer') cancelBy = 'Buyer';
      else if (cancelBy.includes('seller_block') || order.cancelled_due_to_seller_block) cancelBy = 'System (Seller Suspended)';

      const reason = cancellationDetails.reason || order.cancellation_reason || 'Order cancelled by seller';

      doc.fillColor('#333333').fontSize(9);
      let rY = detailsTop + 10;

      doc.font('Helvetica-Bold').text('Order Number:', 320, rY)
        .font('Helvetica').text(order.invoice_no, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Order Date:', 320, rY)
        .font('Helvetica').text(orderDateStr, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Cancellation Date:', 320, rY)
        .font('Helvetica').text(cancelDateStr, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Cancelled By:', 320, rY)
        .font('Helvetica').text(cancelBy, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Payment Method:', 320, rY)
        .font('Helvetica').text(payMethod, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Cancellation Reason:', 320, rY)
        .font('Helvetica').text(reason.length > 25 ? reason.substring(0, 23) + '...' : reason, 420, rY, { width: 115, align: 'right' });

      // Left Side: Customer & Delivery Information
      doc.rect(50, detailsTop, 245, 135).fillOpacity(0.04).fill('#c8953f');
      doc.fillOpacity(1);

      doc.fillColor('#333333')
        .fontSize(11)
        .font('Helvetica-Bold')
        .text('Customer Information:', 60, detailsTop + 10);

      doc.font('Helvetica').fontSize(9);
      let cY = detailsTop + 28;

      const buyerUser = order.user_id || {};
      const buyerName = buyerUser.name || 'Valued Customer';
      const buyerEmail = buyerUser.email || 'N/A';

      doc.font('Helvetica-Bold').text(buyerName, 60, cY);
      cY += 15;
      doc.font('Helvetica').text(`Email: ${buyerEmail}`, 60, cY);
      cY += 15;

      if (order.shipping_address_id) {
        const addr = order.shipping_address_id;
        if (addr.phone) {
          doc.text(`Phone: ${addr.phone}`, 60, cY);
          cY += 15;
        }
        const line1 = [addr.address_line_1, addr.address_line_2].filter(Boolean).join(', ');
        if (line1) {
          doc.text(line1, 60, cY, { width: 225 });
          cY += 15;
        }
        const cityLine = [addr.city, addr.postal_area, addr.district, addr.state, addr.postal_code].filter(Boolean).join(', ');
        if (cityLine) {
          doc.text(cityLine, 60, cY, { width: 225 });
          cY += 15;
        }
      }

      // Payment Resolution Note
      const noteY = detailsTop + 145;
      doc.rect(50, noteY, 495, 24).fillOpacity(0.05).fill('#333333');
      doc.fillOpacity(1);
      doc.fillColor('#444444').font('Helvetica-Bold').fontSize(9);

      if (isCOD) {
        doc.text('Payment Resolution: Cash on Delivery — No advance payment was collected. No refund is required.', 60, noteY + 7);
      } else {
        doc.text(`Payment Resolution: Online Payment — Full refund of ${formatCurrency(order.total)} is initiated to your original payment method.`, 60, noteY + 7);
      }

      // Products Table
      const tableTop = noteY + 35;
      doc.rect(50, tableTop, 495, 22).fillOpacity(0.08).fill('#000000');
      doc.fillOpacity(1);
      doc.fillColor('#111827').font('Helvetica-Bold').fontSize(9);

      doc.text('Item Description', 60, tableTop + 6, { width: 220 })
        .text('Qty', 280, tableTop + 6, { width: 50, align: 'center' })
        .text('Unit Price', 330, tableTop + 6, { width: 100, align: 'right' })
        .text('Total', 430, tableTop + 6, { width: 100, align: 'right' });

      doc.strokeColor('#e5e5e5').lineWidth(1).moveTo(50, tableTop + 22).lineTo(545, tableTop + 22).stroke();

      let position = tableTop + 30;
      const products = Array.isArray(orderProducts) && orderProducts.length > 0 ? orderProducts : [];

      for (let i = 0; i < products.length; i++) {
        const item = products[i];
        const title = item.product_id ? (item.product_id.title || 'Product Item') : 'Product Item';
        const qty = item.quantity || 1;
        const unitPrice = formatCurrency(item.price);
        const lineTotal = formatCurrency(item.total_price || (toNumber(item.price) * qty));

        doc.font('Helvetica').fontSize(9).fillColor('#333333');
        doc.text(title, 60, position, { width: 220 })
          .text(qty.toString(), 280, position, { width: 50, align: 'center' })
          .text(unitPrice, 330, position, { width: 100, align: 'right' })
          .text(lineTotal, 430, position, { width: 100, align: 'right' });

        position += 18;
        doc.strokeColor('#f2f2f2').moveTo(50, position).lineTo(545, position).stroke();
        position += 10;

        if (position > 700) {
          doc.addPage();
          position = 50;
        }
      }

      // Totals summary
      const totalSectionY = Math.min(position + 10, 680);
      doc.rect(330, totalSectionY, 215, 95).fillOpacity(0.03).fill('#b91c1c');
      doc.fillOpacity(1);
      doc.fillColor('#333333');

      let currentTotalY = totalSectionY + 10;
      doc.font('Helvetica-Bold').fontSize(9)
        .text('Subtotal:', 345, currentTotalY)
        .font('Helvetica')
        .text(formatCurrency(order.subtotal), 430, currentTotalY, { width: 100, align: 'right' });

      currentTotalY += 18;
      doc.font('Helvetica-Bold')
        .text('Shipping:', 345, currentTotalY)
        .font('Helvetica')
        .text(formatCurrency(order.shipping_cost), 430, currentTotalY, { width: 100, align: 'right' });

      currentTotalY += 18;
      if (toNumber(order.tax_amount) > 0) {
        doc.font('Helvetica-Bold')
          .text('Tax:', 345, currentTotalY)
          .font('Helvetica')
          .text(formatCurrency(order.tax_amount), 430, currentTotalY, { width: 100, align: 'right' });
        currentTotalY += 18;
      }

      doc.strokeColor('#b91c1c').lineWidth(1).moveTo(330, currentTotalY).lineTo(545, currentTotalY).stroke();
      currentTotalY += 6;

      doc.font('Helvetica-Bold').fontSize(11)
        .text('Cancelled Total:', 345, currentTotalY)
        .fillColor('#b91c1c')
        .text(formatCurrency(order.total), 430, currentTotalY, { width: 100, align: 'right' });

      // Footer
      doc.fillColor('#777777')
        .font('Helvetica')
        .fontSize(9)
        .text(
          'ReSellia Customer Support | If you have questions regarding this cancellation, contact support@resellia.com',
          50,
          doc.page.height - 70,
          { align: 'center', width: doc.page.width - 100, lineBreak: false }
        );

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Generate a Refund Confirmation PDF
 * @param {Object} order - Full populated order object
 * @param {Array} orderProducts - Array of populated order products
 * @param {Object} [refundDetails] - { refundId, refundAmount, refundDate, reason }
 * @returns {Promise<Buffer>} - Resolves to PDF Buffer
 */
const generateRefundPDF = (order, orderProducts = [], refundDetails = {}) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const buffers = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });

      // Top color band (Emerald Green)
      doc.rect(0, 0, doc.page.width, 8).fill('#059669');

      // Left column: Brand
      doc.fillColor('#c8953f')
        .fontSize(30)
        .font('Helvetica-Bold')
        .text('ReSellia', 50, 45);

      doc.fillColor('#777777')
        .fontSize(10)
        .font('Helvetica')
        .text('Your Trusted Jewelry Marketplace', 50, 80);

      // Right column: Title
      doc.fillColor('#059669')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('REFUND CONFIRMATION', 0, 45, { align: 'right', width: doc.page.width - 50 });

      // Notice Banner
      doc.rect(50, 105, 495, 26).fillOpacity(0.08).fill('#059669');
      doc.fillOpacity(1);
      doc.fillColor('#047857')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('✓ SUCCESSFUL REFUND: Your refund has been finalized and processed back to your payment account.', 60, 113);

      // Details Box (Right Side)
      const detailsTop = 145;
      doc.rect(310, detailsTop, 235, 140).fillOpacity(0.04).fill('#059669');
      doc.fillOpacity(1);

      const refundDate = refundDetails.refundDate || order.refund_datetime || new Date();
      const refundDateStr = new Date(refundDate).toLocaleString();
      const orderDateStr = new Date(order.createdAt || Date.now()).toLocaleDateString();
      const payMethod = order.payment_method || order.payment_id?.payment_method || 'Online Payment';
      const refId = refundDetails.refundId || order.refund_transaction_id || order.payment_id?.refund_id || order.payment_id?.transaction_id || 'N/A';
      const refundedAmount = refundDetails.refundAmount !== undefined ? refundDetails.refundAmount : (order.refund_amount || order.total);

      doc.fillColor('#333333').fontSize(9);
      let rY = detailsTop + 10;

      doc.font('Helvetica-Bold').text('Order Number:', 320, rY)
        .font('Helvetica').text(order.invoice_no, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Original Order Date:', 320, rY)
        .font('Helvetica').text(orderDateStr, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Refund Date & Time:', 320, rY)
        .font('Helvetica').text(refundDateStr, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Refund Reference ID:', 320, rY)
        .font('Helvetica').text(refId.length > 20 ? refId.substring(0, 18) + '...' : refId, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Payment Method:', 320, rY)
        .font('Helvetica').text(payMethod, 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.font('Helvetica-Bold').text('Refund Status:', 320, rY)
        .fillColor('#059669').font('Helvetica-Bold').text('Completed', 420, rY, { width: 115, align: 'right' });
      rY += 16;

      doc.fillColor('#333333').font('Helvetica-Bold').text('Amount Refunded:', 320, rY)
        .fillColor('#059669').font('Helvetica-Bold').text(formatCurrency(refundedAmount), 420, rY, { width: 115, align: 'right' });

      // Left Side: Customer & Refund To Information
      doc.rect(50, detailsTop, 245, 140).fillOpacity(0.04).fill('#c8953f');
      doc.fillOpacity(1);

      doc.fillColor('#333333')
        .fontSize(11)
        .font('Helvetica-Bold')
        .text('Refund Issued To:', 60, detailsTop + 10);

      doc.font('Helvetica').fontSize(9);
      let cY = detailsTop + 28;

      const buyerUser = order.user_id || {};
      const buyerName = buyerUser.name || 'Valued Customer';
      const buyerEmail = buyerUser.email || 'N/A';

      doc.font('Helvetica-Bold').text(buyerName, 60, cY);
      cY += 15;
      doc.font('Helvetica').text(`Email: ${buyerEmail}`, 60, cY);
      cY += 15;

      if (order.shipping_address_id) {
        const addr = order.shipping_address_id;
        if (addr.phone) {
          doc.text(`Phone: ${addr.phone}`, 60, cY);
          cY += 15;
        }
        const line1 = [addr.address_line_1, addr.address_line_2].filter(Boolean).join(', ');
        if (line1) {
          doc.text(line1, 60, cY, { width: 225 });
          cY += 15;
        }
      }

      // Information notice
      const noteY = detailsTop + 150;
      doc.rect(50, noteY, 495, 24).fillOpacity(0.04).fill('#059669');
      doc.fillOpacity(1);
      doc.fillColor('#065f46').font('Helvetica').fontSize(8.5);
      doc.text('Note: The credit has been submitted to your original payment provider. Please allow 3 to 5 business days for it to appear on your bank/card statement.', 60, noteY + 7);

      // Refunded Items Table
      const tableTop = noteY + 35;
      doc.rect(50, tableTop, 495, 22).fillOpacity(0.08).fill('#000000');
      doc.fillOpacity(1);
      doc.fillColor('#111827').font('Helvetica-Bold').fontSize(9);

      doc.text('Refunded Item Description', 60, tableTop + 6, { width: 220 })
        .text('Qty', 280, tableTop + 6, { width: 50, align: 'center' })
        .text('Unit Price', 330, tableTop + 6, { width: 100, align: 'right' })
        .text('Total', 430, tableTop + 6, { width: 100, align: 'right' });

      doc.strokeColor('#e5e5e5').lineWidth(1).moveTo(50, tableTop + 22).lineTo(545, tableTop + 22).stroke();

      let position = tableTop + 30;
      const products = Array.isArray(orderProducts) && orderProducts.length > 0 ? orderProducts : [];

      for (let i = 0; i < products.length; i++) {
        const item = products[i];
        const title = item.product_id ? (item.product_id.title || 'Product Item') : 'Product Item';
        const qty = item.quantity || 1;
        const unitPrice = formatCurrency(item.price);
        const lineTotal = formatCurrency(item.total_price || (toNumber(item.price) * qty));

        doc.font('Helvetica').fontSize(9).fillColor('#333333');
        doc.text(title, 60, position, { width: 220 })
          .text(qty.toString(), 280, position, { width: 50, align: 'center' })
          .text(unitPrice, 330, position, { width: 100, align: 'right' })
          .text(lineTotal, 430, position, { width: 100, align: 'right' });

        position += 18;
        doc.strokeColor('#f2f2f2').moveTo(50, position).lineTo(545, position).stroke();
        position += 10;

        if (position > 700) {
          doc.addPage();
          position = 50;
        }
      }

      // Totals summary
      const totalSectionY = Math.min(position + 10, 680);
      doc.rect(330, totalSectionY, 215, 80).fillOpacity(0.04).fill('#059669');
      doc.fillOpacity(1);
      doc.fillColor('#333333');

      let currentTotalY = totalSectionY + 12;
      doc.font('Helvetica-Bold').fontSize(9)
        .text('Original Order Total:', 345, currentTotalY)
        .font('Helvetica')
        .text(formatCurrency(order.total), 430, currentTotalY, { width: 100, align: 'right' });

      currentTotalY += 22;
      doc.strokeColor('#059669').lineWidth(1).moveTo(330, currentTotalY).lineTo(545, currentTotalY).stroke();
      currentTotalY += 8;

      doc.font('Helvetica-Bold').fontSize(11)
        .text('Total Refunded:', 345, currentTotalY)
        .fillColor('#059669')
        .text(formatCurrency(refundedAmount), 430, currentTotalY, { width: 100, align: 'right' });

      // Footer
      doc.fillColor('#777777')
        .font('Helvetica')
        .fontSize(9)
        .text(
          'ReSellia Billing & Accounts | For inquiries regarding this refund, please contact billing@resellia.com',
          50,
          doc.page.height - 70,
          { align: 'center', width: doc.page.width - 100, lineBreak: false }
        );

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

module.exports = {
  generateInvoicePDF,
  generateCancellationPDF,
  generateRefundPDF,
};
