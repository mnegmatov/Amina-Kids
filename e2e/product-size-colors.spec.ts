import { expect, test } from '@playwright/test';

test('ak-004 only shows the selected color’s size and keeps the original cart key', async ({ page }) => {
  const product = {
    id: 'ak-004', name: 'Тестовый комбинезон', category_id: 'babies',
    subcategory: 'Комбинезоны', price: 200, old_price: null, rating: 0,
    gender: 'baby', age_group: '0-2', in_stock: true, images: [],
  };
  const variants = [
    { id: 1, product_id: product.id, color_name: 'Глубокий шоколад', color_hex: '#422710', size: '0-3, 3-6', stock_quantity: 1 },
    { id: 2, product_id: product.id, color_name: 'Бежевый', color_hex: '#dcc399', size: '0-3,3-6', stock_quantity: 1 },
    { id: 3, product_id: product.id, color_name: 'Молочный', color_hex: '#f5eede', size: '0-3,3-6,6-9', stock_quantity: 1 },
  ];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname === '/rest/v1/products') return route.fulfill({ json: [product] });
    if (url.pathname === '/rest/v1/product_variants') return route.fulfill({ json: variants });
    if (url.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
    return route.continue();
  });
  await page.goto('/?product=ak-004');
  await expect(page.getByRole('heading', { name: product.name, exact: true })).toBeVisible();

  const short = page.getByRole('button', { name: '0-3, 3-6', exact: true });
  const long = page.getByRole('button', { name: '0-3, 3-6, 6-9', exact: true });
  await expect(short).toHaveCount(1);
  await expect(short).toHaveAttribute('aria-pressed', 'true');
  await expect(long).toHaveCount(0);

  await page.getByRole('button', { name: 'Молочный', exact: true }).click();
  await expect(long).toHaveAttribute('aria-pressed', 'true');
  await expect(short).toHaveCount(0);

  await page.getByRole('button', { name: 'Бежевый', exact: true }).click();
  await expect(short).toHaveAttribute('aria-pressed', 'true');
  await expect(long).toHaveCount(0);
  await page.getByRole('button', { name: 'Добавить в корзину', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('amina_cart') ?? '[]')))
    .toMatchObject([{ selectedColor: { name: 'Бежевый' }, selectedSize: '0-3,3-6' }]);
});
