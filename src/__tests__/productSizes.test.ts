import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSizeLabel, getProductSizes } from '../utils/productSizes.ts';

test('size options stay tied to their color and preserve the original SKU strings', () => {
  const product = {
    sizes: ['0-3, 3-6', '0-3,3-6', '0-3,3-6,6-9'],
    sizesByColor: {
      Chocolate: ['0-3, 3-6'],
      Beige: ['0-3,3-6'],
      Milk: ['0-3,3-6,6-9'],
    },
  };
  assert.deepEqual(getProductSizes(product, 'Chocolate'), ['0-3, 3-6']);
  assert.deepEqual(getProductSizes(product, 'Beige'), ['0-3,3-6']);
  assert.deepEqual(getProductSizes(product, 'Milk'), ['0-3,3-6,6-9']);
  assert.equal(formatSizeLabel(getProductSizes(product, 'Beige')[0]), '0-3, 3-6');
  assert.equal(formatSizeLabel(getProductSizes(product, 'Milk')[0]), '0-3, 3-6, 6-9');
});

test('static catalog products keep their shared size list', () => {
  const product = { sizes: ['Единый размер'] };
  assert.deepEqual(getProductSizes(product, 'Beige'), product.sizes);
  assert.equal(formatSizeLabel(product.sizes[0]), 'Единый размер');
});
