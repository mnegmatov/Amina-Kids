import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageBandsForRange, ageRangeForBands, formatAge, matchesCatalogVariant, LEGACY_AGES } from '../lib/catalogOptions.ts';
import type { Product } from '../types';

test('age range keeps legacy bounds and uses months below two years', () => {
  assert.deepEqual(ageRangeForBands(LEGACY_AGES['0-2']), [0, 24]);
  assert.deepEqual(ageRangeForBands(['11-14y']), [132, 168]);
  assert.deepEqual(ageBandsForRange([132, 192]), ['11-14y', '14-16y']);
  assert.deepEqual(ageBandsForRange([144, 168]), ['12-14y']);
  assert.equal(formatAge(18), '18 месяцев');
  assert.equal(formatAge(24), '2 года');
  assert.equal(formatAge(132), '11 лет');
});

test('age, size and color must match the same in-stock SKU', () => {
  const product = {
    ageGroup: '2-5',
    sizes: ['98', '104'],
    colors: [{ name: 'Синий', hex: '#00f' }, { name: 'Розовый', hex: '#f0f' }],
    catalogDetails: { ageBands: ['3-5y'], sizeAges: [{ size: '98', age: '2-3y' }] },
    variants: [
      { size: '98', color: 'Синий', stock: 0 },
      { size: '104', color: 'Синий', stock: 2 },
      { size: '98', color: 'Розовый', stock: 3 },
    ],
  } as Product;
  assert.equal(matchesCatalogVariant(product, ['98'], ['#00f'], [24, 36]), false);
  assert.equal(matchesCatalogVariant(product, ['104'], ['#00f'], [24, 36]), false);
  assert.equal(matchesCatalogVariant(product, ['98'], ['#f0f'], [24, 36]), true);
  assert.equal(matchesCatalogVariant(product, ['104'], ['#00f'], [36, 48]), true);
});
