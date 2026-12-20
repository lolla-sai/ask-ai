import { z } from 'zod';
import type { ActionContext } from '@ask-ai/action-kit';
import { check } from './kit';
import { activeContact, lookup, type ContactRef } from './refs';

/**
 * What SMS and Email share: where the text comes from (written directly or
 * rendered from a template) and the opt-in rules every send must respect.
 */
export const contentInput = {
  body: z.string().trim().min(1).optional().describe('Message text; omit when using a template'),
  templateId: z.string().optional().describe('Render this template instead of writing the body'),
  data: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe('Template values beyond contact.* fields'),
};

export async function composeFor(
  ctx: ActionContext,
  channel: 'sms' | 'email',
  contactId: string,
  input: { body?: string; subject?: string; templateId?: string; data?: Record<string, string | number> },
): Promise<{ contact: ContactRef; subject: string | null; body: string; templateId: string | null }> {
  const contact = await activeContact(ctx, contactId);
  if (input.templateId) {
    const rendered = await lookup(ctx, 'templates.render', { templateId: input.templateId, contactId, data: input.data ?? {} });
    check(rendered.channel === channel, `Template ${input.templateId} is for ${String(rendered.channel)}, not ${channel}`);
    return { contact, subject: input.subject ?? (rendered.subject as string | null), body: String(rendered.body), templateId: input.templateId };
  }
  check(input.body, 'Give a body or a templateId');
  return { contact, subject: input.subject ?? null, body: input.body, templateId: null };
}

export function assertCanSend(contact: ContactRef, channel: 'sms' | 'email') {
  if (channel === 'sms') {
    check(contact.phone, `${contact.name} has no phone number`);
    check(contact.preferences.sms, `${contact.name} has opted out of SMS`);
  } else {
    check(contact.email, `${contact.name} has no email address`);
    check(contact.preferences.email, `${contact.name} has unsubscribed from email`);
  }
}

/** GSM-7 messages fit 160 characters (153 per part when split); anything else is UCS-2: 70 (67). */
export function segmentation(body: string) {
  const gsm = /^[\x20-\x7E\n\r£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉÄÖÑÜ§¿äöñüà€^{}\\[~\]|]*$/.test(body);
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  const length = [...body].length;
  const segments = length <= single ? 1 : Math.ceil(length / multi);
  return { encoding: gsm ? ('GSM-7' as const) : ('UCS-2' as const), characters: length, segments, perSegment: segments === 1 ? single : multi };
}
