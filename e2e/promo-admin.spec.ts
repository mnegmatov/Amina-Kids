import { expect, test } from '@playwright/test';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const adminUser = {
  id: ADMIN_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'admin@example.test',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00.000Z',
};

async function blockExternalRequests(page: import('@playwright/test').Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port === '4173') {
      return route.fallback();
    }
    return route.abort('blockedbyclient');
  });
}

type PromoRow = {
  id: string;
  code: string;
  discount_percentage: number | null;
  fixed_amount: number | null;
  minimum_subtotal: number;
  assigned_phone: string | null;
  is_active: boolean;
  expires_at: string | null;
  usage_limit: number | null;
  usage_count: number;
  created_at: string;
};

test('admin can create, edit, deactivate and delete a promo code using the current schema', async ({ page }) => {
  await blockExternalRequests(page);
  const rows: PromoRow[] = [];
  const requests: Array<{ method: string; url: string; body: unknown }> = [];
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  await page.route('http://127.0.0.1:4173/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/auth/') && !url.pathname.startsWith('/rest/v1/')) return route.continue();
    const body = request.method() === 'POST' || request.method() === 'PATCH'
      ? request.postDataJSON() as unknown
      : null;
    requests.push({ method: request.method(), url: request.url(), body });

    if (url.pathname === '/auth/v1/token') {
      await route.fulfill({ json: {
        access_token: 'local-test-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'local-test-refresh-token',
        user: adminUser,
      } });
      return;
    }
    if (url.pathname === '/auth/v1/user') {
      await route.fulfill({ json: adminUser });
      return;
    }
    if (url.pathname === '/rest/v1/admin_users') {
      await route.fulfill({ json: [{ user_id: ADMIN_ID }] });
      return;
    }
    if (request.method() === 'GET' && [
      '/rest/v1/products', '/rest/v1/product_variants', '/rest/v1/orders',
    ].includes(url.pathname)) {
      await route.fulfill({ json: [] });
      return;
    }
    if (url.pathname === '/rest/v1/promo_codes') {
      if (request.method() === 'GET') {
        await route.fulfill({ json: rows });
        return;
      }
      if (request.method() === 'POST') {
        const values = (Array.isArray(body) ? body[0] : body) as Omit<PromoRow, 'id' | 'usage_count' | 'created_at'>;
        rows.unshift({
          ...values,
          id: '22222222-2222-4222-8222-222222222222',
          usage_count: 0,
          created_at: '2026-12-12T00:00:00.000Z',
        });
        await route.fulfill({ status: 201, body: '' });
        return;
      }
      if (request.method() === 'PATCH') {
        const id = url.searchParams.get('id')?.replace(/^eq\./, '');
        const row = rows.find((item) => item.id === id);
        if (!row) return route.fulfill({ status: 404, json: { message: 'not found' } });
        Object.assign(row, body);
        await route.fulfill({ status: 200, json: row });
        return;
      }
      if (request.method() === 'DELETE') {
        const id = url.searchParams.get('id')?.replace(/^eq\./, '');
        const index = rows.findIndex((item) => item.id === id);
        const [deleted] = index >= 0 ? rows.splice(index, 1) : [];
        await route.fulfill({ status: 200, json: deleted ? { id: deleted.id } : null });
        return;
      }
    }
    await route.fulfill({ status: 404, json: { message: 'Unexpected local test request' } });
  });
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));

  await page.goto('/admin/promo-codes');
  await page.locator('input[type="email"]').fill('admin@example.test');
  await page.locator('input[type="password"]').fill('local-test-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  // Sign-in opens the admin dashboard. Enter the promo section from there.
  await page.getByRole('heading', { name: 'Промокоды', exact: true }).click();

  await page.getByRole('button', { name: 'Добавить промокод' }).click();
  await page.locator('#promo-code').fill('pw-percent');
  await page.locator('#promo-discount-value').fill('12');
  await page.locator('#promo-minimum').fill('100');
  await page.locator('#promo-phone').fill('+992 900 112233');
  await page.locator('#promo-expiry').fill('2030-01-02');
  await page.locator('#promo-limit').fill('5');
  await page.getByRole('button', { name: 'Создать промокод' }).click();
  await expect(page.getByText('PW-PERCENT', { exact: true }).filter({ visible: true })).toBeVisible();

  const insert = requests.find((entry) => entry.method === 'POST' && entry.url.includes('/rest/v1/promo_codes'));
  expect(insert?.body).toMatchObject({
    code: 'PW-PERCENT',
    discount_percentage: 12,
    fixed_amount: null,
    minimum_subtotal: 100,
    assigned_phone: '992900112233',
    usage_limit: 5,
  });
  expect(rows[0].expires_at).toMatch(/^2030-01-02T/);

  await page.getByRole('button', { name: 'Редактировать' }).click();
  await page.locator('#promo-discount-type').selectOption('fixed');
  await page.locator('#promo-discount-value').fill('25.50');
  await page.locator('#promo-minimum').fill('120');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByRole('row', { name: /PW-PERCENT.*25,5 сомони/ })).toBeVisible();
  const update = requests.find((entry) => entry.method === 'PATCH' && entry.url.includes('/rest/v1/promo_codes'));
  expect(update?.body).toMatchObject({
    discount_percentage: null,
    fixed_amount: 25.5,
    minimum_subtotal: 120,
    assigned_phone: '992900112233',
  });

  await page.getByRole('button', { name: 'Активен' }).click();
  await expect(page.getByRole('button', { name: 'Отключён' })).toBeVisible();
  expect(requests.some((entry) => entry.method === 'PATCH' && (entry.body as { is_active?: boolean })?.is_active === false)).toBe(true);

  await page.getByRole('button', { name: 'Удалить', exact: false }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByText('Промокодов пока нет')).toBeVisible();
  expect(requests.some((entry) => entry.method === 'DELETE' && entry.url.includes('/rest/v1/promo_codes'))).toBe(true);
  let collections: Array<{ id: string; name: string; cover_url: string }> = [];
  const collectionId = 'c0000000-0000-4000-8000-000000000010';
  await page.route('http://127.0.0.1:4173/rest/v1/product_collections**', (route) => {
    if (route.request().method() === 'POST') {
      const row = route.request().postDataJSON();
      collections = [{ id: collectionId, ...row }];
      return route.fulfill({ status: 201, body: '' });
    }
    return route.fulfill({ json: collections });
  });
  await page.route('http://127.0.0.1:4173/storage/v1/object/product-images/collections/**',
    (route) => route.fulfill({ status: 200, json: {} }));
  await page.route('http://127.0.0.1:4173/storage/v1/object/public/product-images/collections/**',
    (route) => route.fulfill({ status: 200, contentType: 'image/png', body: '' }));
  await page.route('http://127.0.0.1:4173/rest/v1/product_variants?**', (route) => route.fulfill({ json: [{
    id: 1, product_id: 'qa-product', color_name: 'Пудровый', color_hex: '#E2A69B', size: '98', stock_quantity: 5,
  }] }));
  let archived = false;
  await page.route('http://127.0.0.1:4173/rest/v1/products?**', (route) => route.fulfill({ json: [{
    id: 'qa-product', name: 'Тестовый товар', category_id: 'girls', subcategory: 'Платья', price: 100,
    in_stock: true, images: [], archived_at: archived ? '2026-12-13T00:00:00Z' : null,
  }] }));
  await page.route('http://127.0.0.1:4173/rest/v1/rpc/set_admin_product_archived', (route) => {
    const payload = route.request().postDataJSON();
    expect(payload).toEqual({ p_id: 'qa-product', p_archived: !archived });
    archived = payload.p_archived;
    return route.fulfill({ json: null });
  });
  await page.goto('/admin/products');
  await page.getByRole('button', { name: 'Архивировать', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Восстановить', exact: true })).toBeVisible();
  expect(archived).toBe(true);
  await page.getByRole('button', { name: 'Восстановить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Архивировать', exact: true })).toBeVisible();
  expect(archived).toBe(false);
  await page.getByText('Коллекции', { exact: true }).click();
  await page.getByLabel('Название', { exact: true }).fill('Летняя коллекция');
  await page.getByLabel('Обложка', { exact: true }).setInputFiles({
    name: 'cover.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO/QAAAAASUVORK5CYII=', 'base64'),
  });
  await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
  await expect(page.getByText('Коллекция сохранена.')).toBeVisible();
  expect(collections[0]?.cover_url).toContain('/product-images/collections/');

  await page.route('http://127.0.0.1:4173/rest/v1/rpc/save_admin_product_placement', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_id: 'qa-product', p_create: false,
      p_product: { show_on_home: false, show_in_catalog: false, collection_id: collectionId },
    });
    return route.fulfill({ json: null });
  });
  await page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await page.getByRole('checkbox', { name: 'На главной' }).uncheck();
  await page.getByRole('checkbox', { name: 'В общем каталоге' }).uncheck();
  await page.getByLabel('Коллекция', { exact: true }).selectOption(collectionId);
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByText('Изменения сохранены.')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('storefront shows the public notice and switches to the active order policy', async ({ page }) => {
  await blockExternalRequests(page);
  let published = false;
  await page.route('http://127.0.0.1:4173/rest/v1/**', (route) => route.fulfill({
    json: route.request().url().includes('/rpc/get_privacy_policy') && published
      ? [{ version: 'qa-checkout-policy', body: 'Тестовая политика для оформления заказов.' }]
      : [],
  }));
  await page.goto('/?page=privacy');
  await expect(page.getByText('Оформление заказов на сайте пока недоступно.', { exact: false })).toBeVisible();
  published = true;
  await page.reload();
  await expect(page.getByText('Версия qa-checkout-policy')).toBeVisible();
  await expect(page.getByText('Тестовая политика для оформления заказов.')).toBeVisible();
});

test('storefront fits mobile and desktop viewports without horizontal overflow', async ({ page }, testInfo) => {
  await blockExternalRequests(page);
  await page.route('http://127.0.0.1:4173/rest/v1/**', (route) => route.fulfill({ json: [] }));
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto('/');

  for (const viewport of [
    { name: 'mobile', width: 375, height: 812 },
    { name: 'desktop', width: 1440, height: 900 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.locator('body')).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      bodyWidth: document.body.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(dimensions.bodyWidth).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
    await page.screenshot({ path: testInfo.outputPath(`storefront-${viewport.name}.png`), fullPage: true });
  }
});

test('storefront separates home, catalog and collection placements', async ({ page }) => {
  await blockExternalRequests(page);
  const items = [
    { id: 'qa-home', name: 'Только главная', show_on_home: true, show_in_catalog: false },
    { id: 'qa-catalog', name: 'Только каталог', show_on_home: false, show_in_catalog: true },
    { id: 'qa-album', name: 'Только подборка', show_on_home: false, show_in_catalog: false, collection_id: 'qa-collection' },
  ].map((item) => ({ ...item, category_id: 'girls', subcategory: 'Платья', price: 100, in_stock: true, images: ['/catalog/look-main.jpg'] }));
  await page.route('http://127.0.0.1:4173/rest/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith('/products') ? items : path.endsWith('/product_collections')
      ? [{ id: 'qa-collection', name: 'Летняя подборка', cover_url: '/catalog/look-main.jpg' }]
      : [] });
  });
  const card = (name: string) => page.getByRole('button', { name: new RegExp('Товар: ' + name) });
  await page.goto('/');
  await expect(card('Только главная')).toBeVisible();
  await expect(card('Только подборка')).toHaveCount(0);
  await page.goto('/?page=catalog');
  await expect(card('Только каталог')).toBeVisible();
  await expect(card('Только главная')).toHaveCount(0);
  await expect(card('Только подборка')).toHaveCount(0);
  await page.getByRole('button', { name: 'Летняя подборка' }).click();
  await expect(card('Только подборка')).toBeVisible();
  await expect(card('Только каталог')).toHaveCount(0);
  await page.getByRole('button', { name: 'Весь каталог' }).click();
  await expect(card('Только каталог')).toBeVisible();
});
