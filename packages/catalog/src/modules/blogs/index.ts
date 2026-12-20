import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedBlogs } from './seed';

/** M38 Blogs. */
export default defineModule({
  id: 'blogs',
  ref: 'M38',
  name: 'Blogs',
  description: 'Manage articles and editorial publishing.',
  synonyms: ['blog', 'post', 'article', 'editorial', 'content calendar', 'author', 'publish article'],
  actions: [
    a.createBlogPost, a.getBlogPost, a.searchBlogPosts, a.updateBlogPost, a.assignPostAuthor,
    a.setPostCategories, a.setPostSeo, a.schedulePostPublication, a.publishPost, a.unpublishPost,
  ],
  seed: seedBlogs,
});
