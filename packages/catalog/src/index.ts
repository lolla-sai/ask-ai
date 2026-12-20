import type { ModuleDefinition } from '@ask-ai/action-kit';
import contacts from './modules/contacts';
import companies from './modules/companies';
import leads from './modules/leads';
import opportunities from './modules/opportunities';
import pipelines from './modules/pipelines';
import tasks from './modules/tasks';
import notes from './modules/notes';
import tags from './modules/tags';
import smartLists from './modules/smartLists';
import customFields from './modules/customFields';
import conversations from './modules/conversations';
import sms from './modules/sms';
import email from './modules/email';
import templates from './modules/templates';
import campaigns from './modules/campaigns';
import workflows from './modules/workflows';
import triggers from './modules/triggers';
import forms from './modules/forms';
import surveys from './modules/surveys';
import calendars from './modules/calendars';
import appointments from './modules/appointments';
import availability from './modules/availability';
import bookingPages from './modules/bookingPages';
import events from './modules/events';
import products from './modules/products';
import prices from './modules/prices';
import quotes from './modules/quotes';
import invoices from './modules/invoices';
import payments from './modules/payments';
import subscriptions from './modules/subscriptions';
import coupons from './modules/coupons';
import orders from './modules/orders';
import refunds from './modules/refunds';
import taxRules from './modules/taxRules';
import websites from './modules/websites';
import funnels from './modules/funnels';
import landingPages from './modules/landingPages';
import blogs from './modules/blogs';
import media from './modules/media';
import courses from './modules/courses';
import lessons from './modules/lessons';
import enrollments from './modules/enrollments';
import communities from './modules/communities';
import memberships from './modules/memberships';
import reviews from './modules/reviews';
import listings from './modules/listings';
import tickets from './modules/tickets';
import users from './modules/users';
import teams from './modules/teams';
import reports from './modules/reports';

/**
 * Every business module, in catalog order (M01 → M50).
 * Adding a module = create its folder under ./modules and add one line here.
 */
export const modules: ModuleDefinition[] = [
  contacts, // M01
  companies, // M02
  leads, // M03
  opportunities, // M04
  pipelines, // M05
  tasks, // M06
  notes, // M07
  tags, // M08
  smartLists, // M09
  customFields, // M10
  conversations, // M11
  sms, // M12
  email, // M13
  templates, // M14
  campaigns, // M15
  workflows, // M16
  triggers, // M17
  forms, // M18
  surveys, // M19
  calendars, // M20
  appointments, // M21
  availability, // M22
  bookingPages, // M23
  events, // M24
  products, // M25
  prices, // M26
  quotes, // M27
  invoices, // M28
  payments, // M29
  subscriptions, // M30
  coupons, // M31
  orders, // M32
  refunds, // M33
  taxRules, // M34
  websites, // M35
  funnels, // M36
  landingPages, // M37
  blogs, // M38
  media, // M39
  courses, // M40
  lessons, // M41
  enrollments, // M42
  communities, // M43
  memberships, // M44
  reviews, // M45
  listings, // M46
  tickets, // M47
  users, // M48
  teams, // M49
  reports, // M50
];
