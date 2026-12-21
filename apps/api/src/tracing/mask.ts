/**
 * Masks personal data before spans leave the process. The Langfuse processor calls this
 * on every observation's input and output (JSON strings) and on each metadata value,
 * which it decodes first, so `data` can be any JSON value: strings are masked wherever
 * they appear, and the structure is kept.
 *
 * The agent works on CRM data, so tool results carry customer emails and phone numbers.
 * Names and ids stay: they are needed to follow what the agent did, and ids are not PII
 * on their own.
 *
 *   maskSensitive({ data: '{"email":"ben@carterco.com","phone":"+1 720 555 0178"}' })
 *   → '{"email":"<email>","phone":"<phone>"}'
 *
 * Phone numbers are only matched in international form (leading "+"), so dates, amounts
 * and ids such as "2026-12-20" or "INV-0004" are never touched.
 */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /\+\d{1,3}(?:[\s.-]?\(?\d{1,4}\)?){2,5}/g;
const SECRET = /\b(?:sk|pk)-lf-[A-Za-z0-9-]{8,}\b|\bBearer\s+[A-Za-z0-9._-]{16,}/g;

const maskText = (text: string) =>
  text.replace(SECRET, '<secret>').replace(EMAIL, '<email>').replace(PHONE, '<phone>');

function maskValue(value: unknown): unknown {
  if (typeof value === 'string') return maskText(value);
  if (Array.isArray(value)) return value.map(maskValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskValue(v)]));
  }
  return value; // numbers, booleans, null
}

export function maskSensitive({ data }: { data: unknown }): any {
  return maskValue(data);
}
