import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cartChanges, normalizeStoredCart, reconcileCartWithProducts } from '../lib/cartStorage.ts';
import { imagesForColor } from '../lib/catalogOptions.ts';
import type { Product } from '../types.ts';

const product: Product = {
  id: 'qa-1', name: 'Платье', category: 'girls', subcategory: 'Платья', price: 100,
  rating: 0, reviewsCount: 0, colors: [{ name: 'Синий', hex: '#0000ff' }], sizes: ['98'],
  images: ['/catalog/main.jpg'], description: '', composition: '', care: '',
  gender: 'girl', ageGroup: '2-5', inStock: true,
  variants: [{ color: 'Синий', size: '98', stock: 3 }],
};

describe('cart persistence safety', () => {
  it('drops malformed stored items instead of crashing render', () => {
    assert.deepEqual(normalizeStoredCart(null), []);
    assert.deepEqual(normalizeStoredCart([{ id: 'x' }]), []);
    assert.deepEqual(normalizeStoredCart([
      { id: 'ok', product, selectedColor: { name: 'Синий', hex: '#0000ff' }, selectedSize: '98', quantity: 200 },
    ]).map((item) => item.quantity), [100]);
  });

  it('updates product data and reconciles a renamed color by hex', () => {
    const updated = { ...product, colors: [{ name: 'Голубой', hex: '#0000FF' }], price: 120 };
    const [item] = reconcileCartWithProducts([{
      id: 'qa-1-Синий-98', product, selectedColor: { name: 'Синий', hex: '#0000ff' }, selectedSize: '98', quantity: 1,
    }], [updated]);
    assert.equal(item.product.price, 120);
    assert.equal(item.selectedColor.name, 'Голубой');
  });

  it('keeps shared legacy photos for products without per-color galleries', () => {
    const color = { name: 'Роза', hex: '#E2A69B' };
    const legacy = { ...product, colors: [{ name: 'Молочный', hex: '#fff' }, color] };
    assert.deepEqual(imagesForColor(legacy, color), ['/catalog/main.jpg']);
  });
});

it('explains changed prices, sizes and removals', () => {
  const cart = normalizeStoredCart([{id:'qa',product,selectedColor:product.colors[0],selectedSize:'98',quantity:1}]);
  const changes = cartChanges(cart,[{...product,price:150,variants:[{color:'Синий',size:'104',stock:1}]}]);
  assert.match(changes[0], /100 до 150/);
  assert.match(changes[1], /104/);
  assert.match(cartChanges(cart,[])[0], /убран/);
});
