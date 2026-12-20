import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedOrders } from './seed';

/** M32 Orders. */
export default defineModule({
  id: 'orders',
  ref: 'M32',
  name: 'Orders',
  description: 'Track purchases and fulfillment status.',
  synonyms: ['order', 'purchase', 'checkout', 'cart', 'shipping', 'fulfillment', 'shipment', 'tracking number', 'sale'],
  actions: [
    a.createDraftOrder, a.getOrder, a.searchOrders, a.addOrderLineItem, a.updateOrderQuantity,
    a.setShippingAddress, a.applyOrderCoupon, a.submitOrder, a.cancelOrder, a.markOrderFulfilled,
  ],
  seed: seedOrders,
});
