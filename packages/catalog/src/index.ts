import type { ModuleDefinition } from '@ask-ai/action-kit';
import contacts from './modules/contacts';
import companies from './modules/companies';

/**
 * Every business module, in catalog order (M01 → M50).
 * Adding a module = create its folder under ./modules and add one line here.
 */
export const modules: ModuleDefinition[] = [
  contacts, // M01
  companies, // M02
];
