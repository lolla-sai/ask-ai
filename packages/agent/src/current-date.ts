import { createMiddleware } from 'langchain';
import type { Clock } from '@ask-ai/action-kit';

/**
 * Tells the model today's date on every call, from the same clock the actions use.
 * Without it the model can't reason about "reminded 2026-12-10" or "due next Tuesday",
 * and it guessed wrong in testing. The line goes at the end of the system message and
 * changes once a day, so the cached prompt prefix before it is unaffected.
 *
 *   system message: "You are Ask AI… ## Module directory …\n\nToday is Sunday, 2026-12-20 (UTC)."
 */
export function currentDate(clock: Clock) {
  return createMiddleware({
    name: 'CurrentDate',
    wrapModelCall: (request, handler) => {
      const now = clock.now();
      const weekday = now.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      const line = `Today is ${weekday}, ${now.toISOString().slice(0, 10)} (UTC).`;
      return handler({ ...request, systemMessage: request.systemMessage.concat(`\n\n${line}`) });
    },
  });
}
