import { defineModule } from '@ask-ai/action-kit';
import * as a from './actions';
import { seedCoupons } from './seed';

/** M31 Coupons. */
export default defineModule({
  id: 'coupons',
  ref: 'M31',
  name: 'Coupons',
  description: 'Configure and validate promotional discounts.',
  synonyms: ['coupon', 'promo code', 'discount code', 'voucher', 'promotion', 'redeem'],
  actions: [
    a.createCoupon, a.getCoupon, a.searchCoupons, a.updateCouponDescription, a.setCouponDiscount,
    a.setCouponValidity, a.setRedemptionLimit, a.restrictCouponProducts, a.validateCoupon, a.deactivateCoupon,
  ],
  seed: seedCoupons,
});
