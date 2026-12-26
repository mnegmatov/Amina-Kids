import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { matchesProductSearch } from '../lib/catalogOptions.ts';
import type { Product } from '../types.ts';

const baseProduct: Product = {
  id: 'test-1',
  name: 'Платье «Амина»',
  category: 'girls',
  subcategory: 'Платья',
  price: 280,
  rating: 0,
  reviewsCount: 0,
  colors: [
    { name: 'Молочный', hex: '#F7F1E5' },
    { name: 'Пыльная роза', hex: '#E2A69B' },
  ],
  sizes: ['98', '104'],
  images: ['/catalog/dress-amina.jpg'],
  description: '',
  composition: '',
  care: '',
  gender: 'girl',
  ageGroup: '2-5',
  inStock: true,
};

const babyProduct: Product = {
  ...baseProduct,
  id: 'test-2',
  name: 'Боди «Нежность»',
  category: 'babies',
  subcategory: 'Боди',
  gender: 'unisex',
  ageGroup: '0-2',
};

const boyProduct: Product = {
  ...baseProduct,
  id: 'test-3',
  name: 'Комплект «Шалфей»',
  category: 'boys',
  subcategory: 'Комплекты',
  gender: 'boy',
  colors: [{ name: 'Шалфей', hex: '#9CAF88' }],
};

const accessoryProduct: Product = {
  ...baseProduct,
  id: 'test-4',
  name: 'Шляпка «Солнце»',
  category: 'accessories',
  subcategory: 'Шляпки',
  gender: 'unisex',
};

describe('matchesProductSearch', () => {
  it('returns true for empty or whitespace queries', () => {
    assert.equal(matchesProductSearch(baseProduct, ''), true);
    assert.equal(matchesProductSearch(baseProduct, '   '), true);
  });

  it('matches product name, subcategory and English category key', () => {
    assert.equal(matchesProductSearch(baseProduct, 'амина'), true);
    assert.equal(matchesProductSearch(baseProduct, 'платье'), true);
    assert.equal(matchesProductSearch(baseProduct, 'girls'), true);
  });

  it('matches Russian category synonyms and normalizes ё to е', () => {
    assert.equal(matchesProductSearch(baseProduct, 'девочка'), true);
    assert.equal(matchesProductSearch(baseProduct, 'Для девочек'), true);
    assert.equal(matchesProductSearch(babyProduct, 'Для малышей'), true);
    assert.equal(matchesProductSearch(babyProduct, 'малыш'), true);
    assert.equal(matchesProductSearch(babyProduct, 'новорожденным'), true);
    assert.equal(matchesProductSearch(babyProduct, 'новорождённым'), true);
    assert.equal(matchesProductSearch(boyProduct, 'мальчикам'), true);
    assert.equal(matchesProductSearch(accessoryProduct, 'аксессуары'), true);
  });

  it('matches color names', () => {
    assert.equal(matchesProductSearch(baseProduct, 'пыльная роза'), true);
    assert.equal(matchesProductSearch(boyProduct, 'шалфей'), true);
  });

  it('returns false for unrelated queries', () => {
    assert.equal(matchesProductSearch(baseProduct, 'мальчикам'), false);
    assert.equal(matchesProductSearch(baseProduct, 'зимняя куртка'), false);
  });
});
