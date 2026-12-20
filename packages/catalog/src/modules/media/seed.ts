import type { ActionContext } from '@ask-ai/action-kit';
import { daysFromNow } from '../../shared/kit';
import { assetsOf, type Asset } from './entity';

/** med_0001 blog cover (used by pst_0001) · med_0002 pricing PDF · med_0003 screenshot without alt text · med_0004 unused · med_0005 lesson video (used by les_0001). */
export function seedMedia(ctx: ActionContext) {
  const at = daysFromNow(ctx, -30);
  const rows: Array<[string, string, Asset['type'], string, number, string | null]> = [
    ['follow-up-cover.png', '/images/blog', 'image', 'image/png', 180_000, 'Sales rep on a call'],
    ['pricing-sheet.pdf', '/documents', 'document', 'application/pdf', 420_000, null],
    ['dashboard.png', '/images/product', 'image', 'image/png', 350_000, null],
    ['old-banner.jpg', '/images/archive', 'image', 'image/jpeg', 90_000, 'Old banner'],
    ['welcome-lesson.mp4', '/videos/courses', 'video', 'video/mp4', 48_000_000, null],
  ];
  for (const [name, folder, type, mimeType, sizeBytes, altText] of rows) {
    const id = ctx.ids.next('med');
    assetsOf(ctx).insert({ id, name, folder, type, mimeType, sizeBytes, url: `https://cdn.ourco.com/${id}/${name}`, altText, version: 1, createdAt: at, updatedAt: at });
  }
}
