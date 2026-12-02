/**
 * Resolves WhatsApp template variables uniformly across Live Inbox, Campaigns, and Auto-Replies.
 * Supports named (`{{name}}`, `{{customer_name}}`, `{{phone}}`) and positional (`{{1}}`, `{{2}}`...) placeholders.
 */
export function resolveWhatsAppTemplateVars(
  templateBody: string,
  options: {
    name?: string | null;
    phone?: string | null;
    extra?: Array<string | number | null | undefined>;
  } = {}
): string {
  const safeName = options.name?.trim() || 'Valued Customer';
  const safePhone = options.phone?.trim() || '';

  let output = String(templateBody || '')
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*customer_name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*phone\s*\}\}/gi, safePhone)
    .replace(/\{\{\s*1\s*\}\}/g, safeName);

  if (Array.isArray(options.extra)) {
    options.extra.forEach((value, idx) => {
      if (value !== undefined && value !== null) {
        output = output.replace(new RegExp(`\\{\\{\\s*${idx + 2}\\s*\\}\\}`, 'g'), String(value));
      }
    });
  }

  return output;
}
