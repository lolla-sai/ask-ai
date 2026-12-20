import { z } from 'zod';
import { defineAction, ok } from '@ask-ai/action-kit';
import { getAction, searchAction, updateAction } from '../../shared/actions';
import { check, hashNumber, mustGet, now, plural } from '../../shared/kit';
import { assetSchema, assetsOf, assetTypeSchema, referencesTo, referenceSchema, type Asset } from './entity';

const base = { noun: 'media asset', rows: assetsOf, schema: assetSchema, label: (a: Asset) => a.name, idKey: 'assetId' };
const folderSchema = z.string().trim().regex(/^\/[\w\- /]*$/, 'A folder path like /images/blog').transform((f) => f.replace(/\/+$/, '') || '/');
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', csv: 'text/csv' };
const typeOf = (mime: string) => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'document');
const fileInput = z.string().trim().regex(/\.[a-z0-9]+$/i, 'A file name with an extension, e.g. hero.png');
const describe = (fileName: string) => {
  const mimeType = MIME[fileName.split('.').pop()!.toLowerCase()];
  check(mimeType, `Unsupported file type: ${fileName}`, { supported: Object.keys(MIME) });
  return { mimeType, type: typeOf(mimeType) as Asset['type'] };
};

export const uploadAsset = defineAction({
  id: 'media.upload',
  ref: 'M39.A01',
  title: 'Upload media asset',
  description: 'Add an image, video, audio file or document to the media library (simulated upload: give a file name and size).',
  kind: 'create',
  input: z.object({ fileName: fileInput, folder: folderSchema.default('/'), sizeBytes: z.number().int().min(1).max(500_000_000).default(250_000), altText: z.string().trim().optional() }),
  output: assetSchema,
  example: { fileName: 'spring-hero.png', folder: '/images/campaigns', altText: 'Team at a spring picnic' },
  handler({ fileName, folder, sizeBytes, altText }, ctx) {
    const { mimeType, type } = describe(fileName);
    const at = now(ctx);
    const id = ctx.ids.next('med');
    const a = assetsOf(ctx).insert({ id, name: fileName, folder, type, mimeType, sizeBytes, url: `https://cdn.ourco.com/${id}/${fileName}`, altText: altText ?? null, version: 1, createdAt: at, updatedAt: at });
    return ok(a, `Uploaded ${a.name} (${type}, ${Math.round(sizeBytes / 1024)} KB) to ${folder}`, [{ type: 'media_asset', id: a.id, op: 'create' }]);
  },
});

export const getAsset = getAction({ ...base, id: 'media.get', ref: 'M39.A02', title: 'Get asset metadata', description: 'Fetch a media asset: name, folder, type, size, URL, alt text and version.', example: 'med_0001' });

export const searchAssets = searchAction({
  ...base,
  id: 'media.search',
  ref: 'M39.A03',
  title: 'Search media assets',
  description: 'Find assets by name or alt text, type, folder, or missing alt text (accessibility check).',
  text: (a) => [a.name, a.altText],
  filters: { type: assetTypeSchema.optional(), folder: z.string().optional(), missingAltText: z.boolean().optional() },
  match: (a, f) => (!f.type || a.type === f.type) && (!f.folder || a.folder.startsWith(f.folder)) && (!f.missingAltText || (a.type === 'image' && !a.altText)),
  example: { type: 'image', missingAltText: true },
});

export const renameAsset = updateAction({
  ...base,
  id: 'media.rename',
  ref: 'M39.A04',
  title: 'Rename media asset',
  description: 'Change the display name of an asset (keeps its URL).',
  fields: { name: z.string().trim().min(1) },
  example: { assetId: 'med_0002', name: 'Pricing sheet 2027.pdf' },
  apply: (a, { name }) => (a.name === name ? null : { name }),
  summary: (a) => `Renamed to ${a.name}`,
});

export const setAssetAltText = updateAction({
  ...base,
  id: 'media.setAltText',
  ref: 'M39.A05',
  title: 'Set asset alt text',
  description: 'Describe an image for screen readers and SEO.',
  fields: { altText: z.string().trim().min(1).max(250) },
  example: { assetId: 'med_0003', altText: 'Dashboard showing the sales pipeline' },
  apply(a, { altText }) {
    check(a.type === 'image', `${a.name} is a ${a.type}; alt text is for images`);
    return a.altText === altText ? null : { altText };
  },
  summary: (a) => `${a.name} alt text: "${a.altText}"`,
});

export const moveAssetToFolder = updateAction({
  ...base,
  id: 'media.moveToFolder',
  ref: 'M39.A06',
  title: 'Move asset to folder',
  description: 'Move an asset to another folder in the library (URL unchanged).',
  fields: { folder: folderSchema },
  example: { assetId: 'med_0002', folder: '/documents/sales' },
  apply: (a, { folder }) => (a.folder === folder ? null : { folder }),
  summary: (a) => `${a.name} is in ${a.folder}`,
});

export const replaceAssetFile = updateAction({
  ...base,
  id: 'media.replaceFile',
  ref: 'M39.A07',
  title: 'Replace asset file',
  description: 'Upload a new file for an existing asset; everything that uses it shows the new version. The file type must stay the same kind.',
  fields: { fileName: fileInput, sizeBytes: z.number().int().min(1).max(500_000_000).default(250_000) },
  example: { assetId: 'med_0001', fileName: 'follow-up-cover-v2.png' },
  apply(a, { fileName, sizeBytes }) {
    const { mimeType, type } = describe(fileName);
    check(type === a.type, `${a.name} is a ${a.type}; the replacement must be too (got ${type})`);
    return { mimeType, sizeBytes, version: a.version + 1, url: `https://cdn.ourco.com/${a.id}/v${a.version + 1}/${fileName}` };
  },
  summary: (a) => `${a.name} replaced (version ${a.version})`,
});

export const listAssetReferences = defineAction({
  id: 'media.listReferences',
  ref: 'M39.A08',
  title: 'List asset references',
  description: 'Where an asset is used: lessons, blog posts, landing pages, websites.',
  kind: 'read',
  input: z.object({ assetId: z.string() }),
  output: z.object({ assetId: z.string(), references: z.array(referenceSchema) }),
  example: { assetId: 'med_0001' },
  handler({ assetId }, ctx) {
    const a = mustGet(assetsOf(ctx), assetId, 'media asset');
    const references = referencesTo(ctx, assetId);
    return ok({ assetId, references }, `${a.name} is used in ${plural(references.length, 'place')}${references.length ? `: ${references.map((r) => `${r.type} ${r.label} (${r.field})`).join('; ')}` : ''}`);
  },
});

export const generateAssetLink = defineAction({
  id: 'media.accessLink',
  ref: 'M39.A09',
  title: 'Generate asset access link',
  description: 'A time-limited signed download link for an asset (e.g. to share a document privately).',
  kind: 'read',
  input: z.object({ assetId: z.string(), expiresInHours: z.number().int().min(1).max(720).default(24) }),
  output: z.object({ assetId: z.string(), url: z.string(), expiresAt: z.string() }),
  example: { assetId: 'med_0002', expiresInHours: 48 },
  handler({ assetId, expiresInHours }, ctx) {
    const a = mustGet(assetsOf(ctx), assetId, 'media asset');
    const expiresAt = new Date(ctx.clock.now().getTime() + expiresInHours * 36e5).toISOString();
    const url = `${a.url}?expires=${Date.parse(expiresAt) / 1000}&sig=${hashNumber(`${a.id}${expiresAt}`, 1e9).toString(36)}`;
    return ok({ assetId, url, expiresAt }, `Link to ${a.name}, valid until ${expiresAt}: ${url}`);
  },
});

export const deleteUnreferencedAsset = defineAction({
  id: 'media.delete',
  ref: 'M39.A10',
  title: 'Delete unreferenced asset',
  description: 'Permanently delete an asset that nothing uses. Fails and lists the references if it is still in use.',
  kind: 'delete',
  risk: { destructive: true },
  input: z.object({ assetId: z.string() }),
  output: assetSchema,
  example: { assetId: 'med_0004' },
  handler({ assetId }, ctx) {
    const a = mustGet(assetsOf(ctx), assetId, 'media asset');
    const refs = referencesTo(ctx, assetId);
    check(refs.length === 0, `${a.name} is still used in ${plural(refs.length, 'place')}; remove those uses first`, { references: refs });
    assetsOf(ctx).remove(a.id);
    return ok(a, `Deleted ${a.name}`, [{ type: 'media_asset', id: a.id, op: 'delete' }]);
  },
});
