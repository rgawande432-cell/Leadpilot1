# Owner Setup: Supabase Auth SMTP

SMTP cannot be configured without the owner's mail-provider account and credentials. Never commit SMTP credentials to GitHub or paste them into code.

## Steps in Supabase
1. Open the Supabase project for UrbanLeads.
2. Go to Authentication → SMTP Settings (menu label may change).
3. Enable custom SMTP.
4. Enter the values provided by your email service: host, port, username, password, sender name, and sender email.
5. Prefer TLS/STARTTLS as recommended by the provider.
6. Verify the sender domain with the email provider first (DNS records such as SPF, DKIM, and DMARC as instructed by provider).
7. Save, then test signup confirmation, password reset, and any owner notification email.
8. Confirm deliverability and spam-folder placement before launch.

## Credential checklist (owner must supply through the secure settings UI)
- SMTP provider and account
- Host / port / TLS mode
- Username
- Password / API credential
- Verified sender address and sender name

Do not use the owner’s personal Gmail password. Use a mail provider’s SMTP credential or app-specific credential, and rotate it if exposed.
