// lib/mailgun.ts (Final Clean Version)
import formData from 'form-data';
import Mailgun from 'mailgun.js';

const mailgun = new Mailgun(formData);

// Lazy initialization to avoid build-time errors when env vars are missing
let _mg: ReturnType<typeof mailgun.client> | null = null;
function getMg() {
  if (!_mg) {
    const apiKey = process.env.MAILGUN_API_KEY;
    if (!apiKey) {
      throw new Error('MAILGUN_API_KEY environment variable is not set');
    }
    _mg = mailgun.client({
      username: 'api',
      key: apiKey,
    });
  }
  return _mg;
}

// Read env vars lazily at call time (not module load time) to ensure they're available
// in serverless environments where env vars may not be set during module initialization
function getDomain() { return process.env.MAILGUN_DOMAIN || ''; }
function getFromEmail() { return process.env.MAILGUN_FROM_EMAIL || 'booking@egypt-excursionsonline.com'; }

/**
 * The sender address every message actually carries.
 *
 * Mail leaves through one verified sending domain (MAILGUN_DOMAIN), which signs
 * it. A brand address such as noreply@luxorexcursions.com is not covered by
 * that signature or by the brand domain's SPF record, so receiving servers see
 * an unauthenticated sender and file booking mail as spam (seen on live mail,
 * 30 Nov and 2 Dec 2026). A requested address is kept only when it sits on the
 * sending domain or a parent of it (relaxed DMARC alignment); otherwise the
 * verified default is used and the brand keeps its own display name.
 */
export function alignedSenderEmail(requested: string | undefined, sendingDomain: string, fallback: string): string {
  const address = String(requested ?? '').trim().toLowerCase();
  const at = address.lastIndexOf('@');
  const host = sendingDomain.trim().toLowerCase();
  if (!address || at < 1 || !host || /[\s<>",;]/.test(address)) return fallback;
  const fromDomain = address.slice(at + 1);
  const aligned = fromDomain === host || host.endsWith(`.${fromDomain}`);
  return aligned ? address : fallback;
}

/** A display name sits in a header: no line breaks or address delimiters. */
function headerSafeName(value: string): string {
  return value.replace(/[\r\n<>"]/g, ' ').trim().slice(0, 78) || 'Excursions Online';
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The inbox the team works from: the contact form is delivered here, and an
 * answer to any mail the site sends goes here too, whatever the sender address
 * is. Our mails ask people to reply, so the reply has to reach a person.
 */
export function teamMailbox(): string | undefined {
  const address = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  return address && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(address) ? address : undefined;
}

interface InlineAttachment {
  filename: string;
  data: Buffer;
  cid: string;
}

interface Attachment {
  filename: string;
  data: Buffer;
  contentType?: string;
}

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  type: string;
  cc?: string;
  bcc?: string;
  /** Where an answer goes. The team's inbox unless the caller names another. */
  replyTo?: string;
  /** Address for the mail program's own unsubscribe button. Only for mails a reader may stop. */
  listUnsubscribe?: string;
  inlineAttachments?: InlineAttachment[];
  attachments?: Attachment[];
  // Tenant-specific sender (optional)
  fromName?: string;
  fromEmail?: string;
}

/** RFC 2369 and RFC 8058. Anything but a clean https address is left out, never sent half right. */
function unsubscribeHeaders(address: string | undefined): Record<string, string> {
  if (!address || !/^https:\/\/[^\s<>,]+$/.test(address)) return {};
  return {
    'h:List-Unsubscribe': `<${address}>`,
    'h:List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

export async function sendEmail(options: EmailOptions): Promise<void> {
  try {
    // Use tenant-specific from name/email if provided, otherwise fall back to defaults
    const senderName = headerSafeName(options.fromName || 'Excursions Online');
    const domain = getDomain();
    
    if (!domain) {
      console.error(`❌ [Mailgun] MAILGUN_DOMAIN is not set! Cannot send email.`);
      throw new Error('MAILGUN_DOMAIN environment variable is not set');
    }
    const senderEmail = alignedSenderEmail(options.fromEmail, domain, getFromEmail());

    console.log(`📧 [Mailgun] Preparing email: type=${options.type}, domain=${domain}`);

    const replyTo = options.replyTo?.trim() || teamMailbox();

    const messageData: any = {
      from: `${senderName} <${senderEmail}>`,
      to: [options.to],
      subject: options.subject,
      html: options.html,
      ...(options.cc && { cc: [options.cc] }),
      ...(options.bcc && { bcc: [options.bcc] }),
      ...(replyTo && { 'h:Reply-To': replyTo }),
      'h:X-Mailgun-Tag': options.type, // For analytics
      ...unsubscribeHeaders(options.listUnsubscribe),
    };

    // Add inline attachments if present (for embedded images like QR codes)
    if (options.inlineAttachments && options.inlineAttachments.length > 0) {
      // Mailgun expects inline attachments with filename matching the CID
      messageData.inline = options.inlineAttachments.map(attachment => {
        console.log(`📎 Adding inline attachment: ${attachment.cid}, size: ${attachment.data.length} bytes`);
        // The filename should match the CID for proper embedding
        return {
          filename: attachment.cid, // Use CID as filename for Mailgun inline images
          data: attachment.data,
          knownLength: attachment.data.length
        };
      });
    }

    // Add regular attachments if present (for PDFs, etc.)
    if (options.attachments && options.attachments.length > 0) {
      messageData.attachment = options.attachments.map(attachment => {
        console.log(`📄 Adding attachment: ${attachment.filename}, size: ${attachment.data.length} bytes`);
        return {
          filename: attachment.filename,
          data: attachment.data,
          knownLength: attachment.data.length,
          contentType: attachment.contentType || 'application/octet-stream'
        };
      });
    }

    console.log(`📧 Sending email with inline: ${messageData.inline?.length || 0}, attachments: ${messageData.attachment?.length || 0}`);
    const mg = getMg();
    const result = await mg.messages.create(domain, messageData);
    console.log(`📮 Mailgun response ID: ${result.id}`);

    console.log(`✅ Email sent successfully: ${options.type}`);
  } catch (error) {
    console.error(`❌ Failed to send email: ${options.type}`, error);
    throw error;
  }
}

// Legacy functions for contact form and password reset
interface ContactFormData {
  name: string;
  fromEmail: string;
  message?: string;
  [key: string]: unknown;
}

export async function sendContactFormEmail(data: ContactFormData) {
  await sendEmail({
    to: process.env.ADMIN_NOTIFICATION_EMAIL!,
    subject: `New Contact Message from ${String(data.name).replace(/[\r\n]/g, ' ').slice(0, 120)}`,
    html: generateContactFormHTML(data),
    type: 'contact-form',
    replyTo: data.fromEmail
  });
}

export async function sendPasswordResetEmail(email: string, resetUrl: string) {
  await sendEmail({
    to: email,
    subject: 'Reset Your Password',
    html: generatePasswordResetHTML(resetUrl),
    type: 'password-reset'
  });
}

function generateContactFormHTML(data: ContactFormData): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2>New Contact Form Submission</h2>
      <p><strong>Name:</strong> ${escapeHtml(data.name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(data.fromEmail)}</p>
      <p><strong>Message:</strong></p>
      <div style="background: #f5f5f5; padding: 15px; border-radius: 5px;">
        ${escapeHtml(data.message).replace(/\n/g, '<br>')}
      </div>
    </div>
  `;
}

function generatePasswordResetHTML(resetUrl: string): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2>Password Reset Request</h2>
      <p>Click the button below to reset your password:</p>
      <a href="${resetUrl}" style="background: #dc2626; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
        Reset Password
      </a>
      <p>This link will expire in 15 minutes.</p>
    </div>
  `;
}
