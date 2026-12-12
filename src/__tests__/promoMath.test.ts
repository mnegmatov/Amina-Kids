import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPromoDiscount } from '../lib/promoMath.ts';

describe('promo cart preview', () => {
  it('calculates percent and fixed discounts and respects minimum subtotal', () => {
    assert.equal(getPromoDiscount(1000, { percentage: 10, fixedAmount: null, minimumSubtotal: 0 }), 100);
    assert.equal(getPromoDiscount(1000, { percentage: null, fixedAmount: 125.5, minimumSubtotal: 900 }), 125.5);
    assert.equal(getPromoDiscount(899.99, { percentage: null, fixedAmount: 125.5, minimumSubtotal: 900 }), 0);
  });

  it('never applies a discount larger than the order subtotal', () => {
    assert.equal(getPromoDiscount(50, { percentage: null, fixedAmount: 80, minimumSubtotal: 0 }), 50);
    assert.equal(getPromoDiscount(0, { percentage: 100, fixedAmount: null, minimumSubtotal: 0 }), 0);
  });
});
