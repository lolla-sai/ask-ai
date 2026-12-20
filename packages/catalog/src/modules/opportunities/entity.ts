import { z } from 'zod';
import { isoDate, table, timestamps } from '../../shared/kit';

export const opportunitySchema = z.object({
  id: z.string(),
  name: z.string(),
  contactId: z.string(),
  companyId: z.string().nullable(),
  /** Set when the deal came from leads.convert. */
  leadId: z.string().nullable(),
  pipelineId: z.string(),
  stageId: z.string(),
  value: z.number(),
  currency: z.string(),
  status: z.enum(['open', 'won', 'lost']),
  ownerId: z.string().nullable(),
  expectedCloseDate: isoDate.nullable(),
  lostReason: z.string().nullable(),
  closedAt: isoDate.nullable(),
  ...timestamps,
});
export type Opportunity = z.infer<typeof opportunitySchema>;

export const opportunitiesOf = table<Opportunity>('opportunities');
