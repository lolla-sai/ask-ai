import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedMedia } from './seed';

/** M39 Media Assets. */
export default defineModule({
  id: 'media',
  ref: 'M39',
  name: 'Media Assets',
  description: 'Store and organize images and downloadable files.',
  synonyms: ['media', 'image', 'file', 'asset', 'upload', 'video', 'pdf', 'library', 'alt text', 'download link'],
  actions: [
    a.uploadAsset, a.getAsset, a.searchAssets, a.renameAsset, a.setAssetAltText,
    a.moveAssetToFolder, a.replaceAssetFile, a.listAssetReferences, a.generateAssetLink, a.deleteUnreferencedAsset,
  ],
  seed: seedMedia,
});
