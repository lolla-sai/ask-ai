/**
 * Shows each routing stage for one request, to see exactly how the data is transformed.
 *
 *   pnpm --filter @ask-ai/agent route "send reminders for overdue invoices"
 *   pnpm --filter @ask-ai/agent route "make those due tomorrow" --carried tasks,leads
 */
import { modules } from '@ask-ai/catalog';
import { createRouter } from '../src/routing/router';
import { tokenize } from '../src/routing/text';

const args = process.argv.slice(2);
const carriedAt = args.indexOf('--carried');
const carried = carriedAt >= 0 ? (args[carriedAt + 1] ?? '').split(',').filter(Boolean) : [];
const text = args.filter((_, i) => carriedAt < 0 || (i !== carriedAt && i !== carriedAt + 1)).join(' ');
if (!text) {
  console.error('usage: route "<request>" [--carried mod1,mod2]');
  process.exit(1);
}

const router = createRouter(modules);
const d = router.route(text, carried);
const top = <T>(xs: T[], n = 6) => xs.slice(0, n);

console.log(`request: ${text}`);
console.log(`tokens:  ${JSON.stringify(tokenize(text))}\n`);

console.log('1. retrieve & rank — best actions (action view)');
for (const a of d.topActions) console.log(`   ${a.score.toFixed(2).padStart(6)}  ${a.actionId}  "${a.title}"`);
for (const list of d.lists) {
  console.log(`   ${list.retriever} list → ${top(list.modules).map((m) => `${m.moduleId} ${m.score}`).join(', ') || '(empty)'}`);
}

console.log('\n2. fuse — weighted, max-normalised');
for (const f of top(d.fused)) {
  const parts = Object.entries(f.parts).map(([k, v]) => `${k} ${v}`).join(' + ');
  console.log(`   ${f.score.toFixed(3).padStart(6)}  ${f.moduleId.padEnd(14)} = ${parts}`);
}

console.log('\n3. pick');
console.log(`   ${d.modules.map((m) => `${m} (${d.reasons[m]})`).join(', ') || '(none: core tools only)'}`);
console.log(`   ≈ ${d.modules.length * 10} action tools bound instead of ${router.index.moduleIds.length * 10}`);
