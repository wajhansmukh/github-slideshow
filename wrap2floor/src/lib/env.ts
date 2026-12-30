import "server-only";
/** Read lazily: on Cloudflare the values only exist at request time. */
export const env = (k: string) => process.env[k]?.trim() || "";
export const integrations = () => ({
  database: !!(env("SUPABASE_URL") && env("SUPABASE_ANON_KEY") && env("SUPABASE_SERVICE_ROLE_KEY")),
  ai: !!(env("ANTHROPIC_API_KEY") && env("ANTHROPIC_MODEL")),
  whatsapp: !!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID") && env("WHATSAPP_TEMPLATE_NAME")),
  whatsappReceipts: !!(env("WHATSAPP_APP_SECRET") && env("WHATSAPP_VERIFY_TOKEN")),
  email: !!(env("RESEND_API_KEY") && env("EMAIL_FROM") && env("OWNER_EMAIL")),
  webhook: !!(env("LEAD_WEBHOOK_URL") && env("LEAD_WEBHOOK_SECRET")),
  turnstile: !!(env("TURNSTILE_SECRET_KEY") && env("TURNSTILE_SITE_KEY")),
  retries: !!env("CRON_SECRET"),
});
