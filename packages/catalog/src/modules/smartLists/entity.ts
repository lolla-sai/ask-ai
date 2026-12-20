import { z } from 'zod';
import { table, timestamps } from '../../shared/kit';
import { ruleSchema } from '../../shared/rules';

export const audienceTypes = ['contact', 'lead', 'opportunity'] as const;
export const audienceTypeSchema = z.enum(audienceTypes);

/** A saved filter. Rules are part of the definition, so they are JSON on the row; members are computed, never stored. */
export const smartListSchema = z.object({
  id: z.string(),
  name: z.string(),
  recordType: audienceTypeSchema,
  match: z.enum(['all', 'any']),
  rules: z.array(ruleSchema),
  ...timestamps,
});
export type SmartList = z.infer<typeof smartListSchema>;

export const smartListsOf = table<SmartList>('smart_lists');
export const COLLECTION = { contact: 'contacts', lead: 'leads', opportunity: 'opportunities' } as const;
