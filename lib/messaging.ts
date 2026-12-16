/**
 * Patient messages. The clinic's templates (Settings > message templates) are
 * filled in and opened in WhatsApp or the phone's SMS app with the text ready,
 * so reception sends them in one tap from the clinic's own number. No paid
 * messaging API or account is needed.
 */

export type TemplateVars = Record<"patient" | "doctor" | "date" | "time" | "branch" | "link", string>;

/** Replaces {patient}, {doctor}, {date}, {time}, {branch}, {link}. Unknown placeholders are left as-is. */
export function renderTemplate(template: string, vars: TemplateVars): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(vars, key) ? vars[key as keyof TemplateVars] : match
  );
}

/**
 * Fills a reminder template. The confirm/cancel link is the point of the
 * message, so it is appended when the clinic's template has no {link}.
 */
export function buildReminder(template: string, vars: TemplateVars): string {
  const text = renderTemplate(template, vars).trim();
  return template.includes("{link}") ? text : `${text}\nللتأكيد أو الإلغاء: ${vars.link}`;
}

/** Egyptian mobile 01XXXXXXXXX -> international digits 201XXXXXXXXX. */
export function toInternational(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  return digits;
}

export function whatsAppUrl(phone: string, text: string): string {
  return `https://wa.me/${toInternational(phone)}?text=${encodeURIComponent(text)}`;
}

export function smsUrl(phone: string, text: string): string {
  return `sms:+${toInternational(phone)}?body=${encodeURIComponent(text)}`;
}

export const DEFAULT_TEMPLATES = {
  whatsapp_reminder:
    "مرحباً {patient}، تذكير بموعدك مع {doctor} يوم {date} الساعة {time} في {branch}.\nللتأكيد أو الإلغاء: {link}",
  sms_reminder: "تذكير بموعدك مع {doctor} يوم {date} الساعة {time}. للتأكيد أو الإلغاء: {link}",
} as const;
