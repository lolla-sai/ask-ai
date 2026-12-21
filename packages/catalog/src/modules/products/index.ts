import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedProducts } from './seed';

/** M25 Products. */
export default defineModule({
  id: 'products',
  ref: 'M25',
  name: 'Products',
  description: 'Manage items offered for purchase.',
  synonyms: ['product', 'item', 'catalog', 'merchandise', 'sku', 'variant', 'stock', 'inventory', 'plan', 'low stock', 'out of stock', 'restock', 'running low'],
  actions: [
    a.createProduct, a.getProduct, a.searchProducts, a.updateProductDetails, a.archiveProduct,
    a.addProductVariant, a.updateProductVariant, a.setProductSku, a.setInventoryQuantity, a.inventoryAvailability,
  ],
  seed: seedProducts,
});
