/**
 * Text normalisation shared by the index (catalog side) and the query (user side).
 * Both sides MUST go through the same `tokenize`, otherwise "invoices" in a request
 * would never meet "invoice" in a description.
 *
 *   tokenize("Send reminders for overdue invoices!")
 *   // → ["send", "reminder", "overdu", "invoic"]
 *
 *   tokenize("bookingPages.publish")
 *   // → ["book", "page", "publish"]
 */

/**
 * Words that say nothing about which module is meant. Kept short on purpose.
 * The last line is small talk: without it "Thanks!" would match the funnels module
 * (which has thank-you pages) and pull ten tools into a turn that needs none.
 */
const STOPWORDS = new Set(
  `a an and are as at be been but by can could do does for from had has have he her his how i if in into is it its
   me my of on or our please she so some that the their them then there these they this those to us was we were what
   when which who will with would you your all any each every just also than too very via per get got want need lets let
   im ive id dont
   hi hello hey thanks thank ok okay great cool bye sure yes no that's thats`.split(/\s+/),
);

/**
 * A deliberately tiny suffix stemmer (not Porter). It only has to map the forms people
 * type onto the forms descriptions use, and be easy to reason about:
 *
 *   invoices → invoic     invoicing → invoic    invoice  → invoic
 *   scheduled → schedul   scheduling → schedul  schedule → schedul
 *   replies → reply       reminders → reminder  customers → customer (not "custom": no -er rule,
 *                                                  or it would collide with customFields)
 */
export function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith('sses')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) w = w.slice(0, -1);

  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);

  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  // "running" → "runn" → "run". "billing" → "bill" and "class" keep their ll/ss.
  if (w.length > 3 && /([b-df-hj-np-tv-z])\1$/.test(w) && !/(ss|ll)$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** Splits camelCase ids ("bookingPages", "findSlots") so they index like prose. */
const splitCamel = (text: string) => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

export function tokenize(text: string): string[] {
  return splitCamel(text)
    .toLowerCase()
    .replace(/['’]/g, '') // "don't" → "dont", "customer's" → "customers"
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem);
}

/**
 * Action descriptions point at *other* actions ("Not for leads (use leads.search)").
 * Those words describe what an action is NOT, so indexing them would pull the wrong
 * module up. They stay in the tool description the model reads; they only leave the index.
 *
 *   indexableDescription("Find people. Not for leads (use leads.search). Supports tags.")
 *   // → "Find people.  Supports tags."
 */
export function indexableDescription(description: string): string {
  return description
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/\bnot for\b/i.test(sentence) && !/\buse [a-z]+\.[a-z]+/i.test(sentence))
    .join(' ')
    .replace(/\([^)]*\b[a-z]+\.[a-z]+[A-Za-z]*[^)]*\)/g, ''); // "(see pipelines.get for stage ids)"
}
