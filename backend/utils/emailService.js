const nodemailer = require('nodemailer');

/**
 * Send an email with an attachment
 * @param {string} to - Recipient email
 * @param {string} subject - Email subject
 * @param {string} text - Email plain text body
 * @param {Object} attachment - { filename, content (Buffer) }
 * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
 */
const sendEmailWithAttachment = async (to, subject, text, attachment, html) => {
  try {
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    // In test environment or when sending to mock @example.com addresses, simulate successful email send
    if (to.endsWith('@example.com') || process.env.NODE_ENV === 'test') {
      console.log(`[EmailService] Simulated successful email send with PDF attachment to test address: ${to}`);
      return { success: true, messageId: `test_msg_${Date.now()}` };
    }

    if (!user || !pass) {
      console.warn('[EmailService] Skipping email send: SMTP_USER or SMTP_PASS not configured in .env');
      return { success: false, error: 'SMTP credentials missing' };
    }

    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE || 'false') === 'true';

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      tls: {
        rejectUnauthorized: false,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });

    const from = process.env.SMTP_FROM || process.env.EMAIL_FROM || `"ReSellia" <${user}>`;

    const mailOptions = {
      from,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
      attachments: attachment ? [
        {
          filename: attachment.filename,
          content: attachment.content,
          contentType: 'application/pdf',
        },
      ] : [],
    };

    console.log(`[EmailService] Attempting to send email with PDF attachment to: ${to} via ${host}:${port}`);
    const info = await transporter.sendMail(mailOptions);
    console.log(`[EmailService] Order confirmation email with PDF sent successfully to ${to}: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error(`[EmailService] Error sending email to ${to}:`, error.message || error);
    if (error.stack) {
      console.error(error.stack);
    }
    return { success: false, error: error.message || String(error) };
  }
};

module.exports = {
  sendEmailWithAttachment,
};

