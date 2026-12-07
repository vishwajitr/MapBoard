import { createTransport, type Transporter } from 'nodemailer';

/**
 * Free email for admin alerts. Any SMTP works, e.g.
 *   Gmail with an app password:  SMTP_URL=smtps://you%40gmail.com:APP_PASSWORD@smtp.gmail.com:465
 *   Brevo free plan (300/day):   SMTP_URL=smtp://LOGIN:SMTP_KEY@smtp-relay.brevo.com:587
 * Without SMTP_URL the message is printed to the server log instead.
 */
let transport: Transporter | null = null;

export async function sendAdminMail(subject: string, text: string): Promise<boolean> {
  const to = process.env.ADMIN_EMAIL;
  if (!process.env.SMTP_URL || !to) {
    console.log(`[mail not configured] To admin: ${subject}\n${text}`);
    return false;
  }
  transport ??= createTransport(process.env.SMTP_URL);
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM ?? to, to, subject, text });
    return true;
  } catch (e) {
    console.error('Admin mail failed:', e);
    return false;
  }
}

export const publicUrl = (req?: Request) => process.env.PUBLIC_URL ?? (req ? new URL(req.url).origin : 'http://localhost:3000');
