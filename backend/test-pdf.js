require('dotenv').config();
const mongoose = require('mongoose');
require('./models/User');
require('./models/ShippingAddress');
require('./models/Payment');
require('./models/Product');
require('./models/Order');
require('./models/OrderProduct');

const Order = mongoose.model('Order');
const { generateAndSendInvoice } = require('./services/invoiceService');

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to DB');

  const order = await Order.findOne({ invoice_no: 'INV-MT8XXDQA-MGPN' });
  if (!order) {
    console.log('No order found');
    process.exit(0);
  }

  // Force it to send even if invoiceEmailSent is true
  order.invoiceEmailSent = false;
  await order.save();

  console.log('Generating and sending PDF for order:', order.invoice_no);
  try {
    await generateAndSendInvoice(order._id);
    console.log('PDF generated and sent successfully.');
  } catch (err) {
    console.error('Failed to generate/send PDF:', err);
  }

  process.exit(0);
}

run();
