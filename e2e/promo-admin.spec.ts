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
    if (url.pathname === '/rest/v1/rpc/get_staff_session') {
      await route.fulfill({ json: { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true } });
      return;
    }
    if (request.method() === 'GET' && [
      '/rest/v1/products', '/rest/v1/product_variants', '/rest/v1/orders',
    ].includes(url.pathname)) {
      await route.fulfill({ json: [] });
      return;
    }
    if (url.pathname === '/rest/v1/rpc/get_record_staff_history') {
      return route.fulfill({ json: { creator: null, last_change: null, rows: [] } });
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
      p_variants: [{ color_name: 'Пудровый', size: '98', stock_quantity: 5 }, { color_name: 'Жёлтый', size: '98', stock_quantity: 0 }],
      p_product: {
        show_on_home: false, show_in_catalog: false, collection_id: collectionId,
        catalog_details: {
          country: 'Таджикистан', packageContents: 'Платье и пояс',
          ageBands: expect.arrayContaining(['12-14y']),
          sizeAges: [{ size: '98', age: '2-3y' }],
          galleries: [{ color: 'Пудровый', images: ['/logo-bear.png'] }],
        },
      },
    });
    return route.fulfill({ json: null });
  });
  await page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await page.getByLabel('Страна производства').fill('Таджикистан');
  await page.getByLabel('Комплектация').fill('Платье и пояс');
  await page.getByRole('button', { name: 'Цвета и остатки' }).click();
  await page.getByLabel('Скопировать размеры из').selectOption('Пудровый');
  await page.getByLabel('Название цвета', { exact: true }).fill('Жёлтый');
  await page.getByRole('button', { name: 'Добавить цвет' }).click();
  await page.getByRole('button', { name: /Пудровый ·/ }).click();
  await page.getByLabel('Рекомендуемый возраст').selectOption('2-3y');
  await page.getByRole('button', { name: 'Добавить фото', exact: true }).click();
  await page.getByPlaceholder('Ссылка на фото').fill('/logo-bear.png');
  await page.getByRole('button', { name: 'Витрина', exact: true }).click();
  await page.getByRole('checkbox', { name: 'На главной' }).uncheck();
  await page.getByRole('checkbox', { name: 'В общем каталоге' }).uncheck();
  await page.getByLabel('Коллекция', { exact: true }).selectOption(collectionId);
  const minAge = page.getByRole('slider', { name: 'Минимальный возраст' });
  const maxAge = page.getByRole('slider', { name: 'Максимальный возраст' });
  await maxAge.press('End');
  await minAge.press('End');
  await minAge.press('ArrowLeft');
  await maxAge.press('ArrowLeft');
  await expect(minAge).toHaveAttribute('aria-valuetext', '12 лет');
  await expect(maxAge).toHaveAttribute('aria-valuetext', '14 лет');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByText('Изменения сохранены.')).toBeVisible();

  await page.getByRole('button', { name: 'Остатки', exact: true }).click();
  await page.route('http://127.0.0.1:4173/rest/v1/rpc/set_admin_variant_stock', (route) => {
    expect(route.request().postDataJSON()).toEqual({
      p_product_id: 'qa-product', p_variant_id: 1, p_expected: 5, p_stock: 8,
    });
    return route.fulfill({ json: null });
  });
  await page.getByRole('spinbutton', { name: 'Пудровый · 98' }).fill('8');
  await page.getByRole('button', { name: 'Сохранить остаток' }).click();
  await expect(page.getByText('Остаток сохранён.')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть остатки' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO/QAAAAASUVORK5CYII=', 'base64');
  await page.route('http://127.0.0.1:4173/storage/v1/object/product-images/**',
    (route) => route.fulfill({ status: 200, json: {} }));
  await page.route('http://127.0.0.1:4173/storage/v1/object/public/product-images/**',
    (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
  await page.getByRole('button', { name: 'Добавить товар' }).click();
  await page.getByLabel('Название товара').fill('Черновик платья');
  await page.getByLabel('Цена, сомони', { exact: true }).fill('120');
  await page.getByRole('button', { name: 'Цвета и остатки' }).click();
  await page.getByLabel('Название цвета', { exact: true }).fill('Красный');
  await page.getByRole('button', { name: 'Добавить цвет' }).click();
  await page.getByLabel('Размер', { exact: true }).fill('104');
  await page.getByLabel('Остаток', { exact: true }).fill('3');
  await page.getByLabel('Загрузить несколько фото: Красный').setInputFiles([
    { name: 'dress.png', mimeType: 'image/png', buffer: png },
    { name: 'dress-back.png', mimeType: 'image/png', buffer: png },
  ]);
  const imageField = page.getByPlaceholder('Ссылка на фото');
  await expect(imageField).toHaveCount(2);
  const photoUrl = await imageField.first().inputValue();
  await page.getByLabel('Скопировать размеры из').selectOption('Красный');
  await page.getByLabel('Название цвета', { exact: true }).fill('Синий');
  await page.getByRole('button', { name: 'Добавить цвет' }).click();
  await expect(page.getByLabel('Размер', { exact: true })).toHaveValue('104');
  await expect(page.getByLabel('Остаток', { exact: true })).toHaveValue('0');
  await page.getByLabel('Загрузить несколько фото: Синий').setInputFiles([
    { name: 'blue.png', mimeType: 'image/png', buffer: png },
    { name: 'blue-back.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(imageField).toHaveCount(2);
  const blueUrl = await imageField.nth(1).inputValue();
  await page.getByRole('button', { name: 'Сделать обложкой' }).click();
  await expect(imageField.first()).toHaveValue(blueUrl);
  await page.getByRole('button', { name: 'Закрыть редактор' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Продолжить черновик' }).click();
  await expect(page.getByLabel('Название товара')).toHaveValue('Черновик платья');
  await expect(page.getByLabel('Цена, сомони', { exact: true })).toHaveValue('120');
  await page.getByRole('button', { name: 'Цвета и остатки' }).click();
  await expect(page.getByLabel('Размер', { exact: true })).toHaveValue('104');
  await expect(page.getByLabel('Остаток', { exact: true })).toHaveValue('3');
  await expect(imageField.first()).toHaveValue(photoUrl);
  await page.getByRole('button', { name: /Синий ·/ }).click();
  await expect(imageField.first()).toHaveValue(blueUrl);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Сбросить черновик' }).click();
  await page.getByRole('button', { name: 'Основное' }).click();
  await expect(page.getByLabel('Название товара')).toHaveValue('');

  const orderId = 'c0000000-0000-4000-8000-000000000001';
  const reviewToken = 'c0000000-0000-4000-8000-000000000010';
  let orderStatus = 'pending';
  const nextStatus: Record<string, string> = { pending: 'confirmed', confirmed: 'packing', packing: 'shipped', shipped: 'delivered' };
  await page.route('http://127.0.0.1:4173/rest/v1/orders?**', (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      expect(new URL(request.url()).searchParams.get('status')).toBe(`eq.${orderStatus}`);
      expect(request.postDataJSON()).toEqual({ status: nextStatus[orderStatus] });
      orderStatus = nextStatus[orderStatus];
      return route.fulfill({ json: { id: orderId } });
    }
    return route.fulfill({ json: [{ id: orderId, full_name: 'Тестовый покупатель', total_amount: 120,
      status: orderStatus, delivery_method: 'courier', created_at: '2026-12-14T00:00:00Z' }] });
  });
  await page.route('http://127.0.0.1:4173/rest/v1/order_items?**', (route) => route.fulfill({ json: [] }));
  await page.goto('/admin/orders');
  await page.getByText('Тестовый покупатель', { exact: true }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Подтвердить заказ' }).click();
  await expect(page.getByRole('button', { name: 'Создать ссылку для отзыва' })).toHaveCount(0);
  for (const action of ['Начать сборку', 'Отметить отправленным', 'Отметить полученным']) {
    await page.getByRole('button', { name: action }).click();
  }
  await page.route('http://127.0.0.1:4173/rest/v1/rpc/issue_review_invite', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_order_id: orderId });
    return route.fulfill({ json: reviewToken });
  });
  await page.getByRole('button', { name: 'Создать ссылку для отзыва' }).click();
  await expect(page.getByLabel('Ссылка для отзыва')).toHaveValue(`http://127.0.0.1:4173/review#${reviewToken}`);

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
  const card = (name: string) => page.getByRole('article', { name: new RegExp('Товар: ' + name) });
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

test.describe('Touch filters', () => {
  test.use({ hasTouch: true });

  test('color galleries, SKU stock and age range filtering work together on the storefront', async ({ page }) => {
    await blockExternalRequests(page);
    await page.setViewportSize({ width: 390, height: 844 });
    let catalogReads = 0;
    const product = {
      id: 'qa-dress', name: 'Платье с вариантами', category_id: 'girls', subcategory: 'Платья', price: 100,
      in_stock: true, images: ['/catalog/main.jpg'], age_group: '2-5',
      catalog_details: {
        country: 'Таджикистан', packageContents: 'Платье и пояс',
        ageBands: ['3-5y'], sizeAges: [{ size: '98', age: '2-3y' }],
        defaultColor: 'Красный', galleries: [
          { color: 'Жёлтый', images: ['/catalog/yellow.jpg'] },
          { color: 'Красный', images: ['/catalog/red.jpg', '/catalog/red-back.jpg'] },
        ],
      },
    };
    await page.route('http://127.0.0.1:4173/rest/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/products')) {
        catalogReads++;
        return route.fulfill({ json: [product] });
      }
      return route.fulfill({ json: path.endsWith('/product_variants') ? [
        { product_id: product.id, color_name: 'Жёлтый', color_hex: '#ffcc00', size: '98', stock_quantity: 0 },
        { product_id: product.id, color_name: 'Жёлтый', color_hex: '#ffcc00', size: '104', stock_quantity: 1 },
        { product_id: product.id, color_name: 'Красный', color_hex: '#cc0000', size: '98', stock_quantity: 2 },
      ] : [] });
    });
    await page.goto('/?page=product&product=qa-dress');
    const mainPhoto = page.getByRole('img', { name: product.name, exact: true }).first();
    await expect(mainPhoto).toHaveAttribute('src', '/catalog/red.jpg');
    await page.getByRole('button', { name: 'Следующее фото' }).click();
    await expect(mainPhoto).toHaveAttribute('src', '/catalog/red-back.jpg');
    await page.getByRole('button', { name: 'Жёлтый', exact: true }).click();
    await expect(mainPhoto).toHaveAttribute('src', '/catalog/yellow.jpg');
    await expect(page.getByRole('button', { name: /98.*2–3 года/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Добавить в корзину' }).first()).toBeDisabled();
    await page.getByRole('button', { name: '104', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Добавить в корзину' }).first()).toBeEnabled();
    await expect(page.getByText('Платье и пояс')).toBeVisible();
    await expect(page.getByText('Таджикистан', { exact: true }).first()).toBeVisible();

    await page.goto('/?page=catalog');
    await page.getByRole('button', { name: 'Фильтры', exact: false }).first().click();
    const ages = page.getByRole('group', { name: 'Возраст', exact: true }).filter({ visible: true });
    const min = ages.getByRole('slider', { name: 'Минимальный возраст' });
    const max = ages.getByRole('slider', { name: 'Максимальный возраст' });
    await expect(min).toHaveAttribute('aria-valuetext', '0 месяцев');
    await expect(max).toHaveAttribute('aria-valuetext', '16 лет');
    const track = ages.locator('[data-age-track]');
    const trackWidth = (await track.boundingBox())!.width;
    const position = { x: trackWidth * 6 / 17, y: 1 };
    await track.tap({ position });
    await expect(min).toHaveAttribute('aria-valuetext', '2 года');
    await max.press('Home');
    await expect(max).toHaveAttribute('aria-valuetext', '3 года');
    await page.getByRole('button', { name: /Показать/ }).last().click();
    await expect(page.getByRole('article', { name: /Товар: Платье с вариантами/ })).toBeVisible();

    const before = catalogReads;
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      const start = new Event('touchstart');
      Object.defineProperty(start, 'touches', { value: [{ clientX: 100, clientY: 70 }] });
      const end = new Event('touchend');
      Object.defineProperty(end, 'changedTouches', { value: [{ clientX: 100, clientY: 180 }] });
      window.dispatchEvent(start);
      window.dispatchEvent(end);
    });
    await expect.poll(() => catalogReads).toBeGreaterThan(before);
  });
});

test('a guest submits a review from a purchase invitation', async ({ page }) => {
  await blockExternalRequests(page);
  const token = 'c0000000-0000-4000-8000-000000000010';
  await page.route('http://127.0.0.1:4173/rest/v1/rpc/**', (route) => {
    const request = route.request();
    expect(request.postDataJSON().p_token).toBe(token);
    if (request.url().endsWith('get_review_invite_products')) {
      return route.fulfill({ json: [{ product_id: 'qa-dress', product_name: 'Платье из заказа' }] });
    }
    expect(request.url()).toContain('submit_purchase_review');
    expect(request.postDataJSON()).toMatchObject({ p_product_id: 'qa-dress', p_author: 'Малика', p_rating: 4, p_comment: '' });
    return route.fulfill({ status: 204 });
  });
  await page.goto('/review#' + token);
  await expect(page.getByLabel('Товар')).toHaveValue('qa-dress');
  await page.getByLabel('Имя для публикации').fill('Малика');
  const fourStars = page.getByRole('radio', { name: '4 из 5' });
  await fourStars.focus();
  await fourStars.press('Space');
  await expect(fourStars).toBeChecked();
  await expect(page.getByLabel('Отзыв (необязательно)')).toBeEmpty();
  await page.getByRole('button', { name: 'Отправить отзыв' }).click();
  await expect(page.getByText('Спасибо! Отзыв отправлен на модерацию.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отправить отзыв' })).toHaveCount(0);
});

test('catalog sorts by the server rating and shows matching rating in product details', async ({ page }) => {
  await blockExternalRequests(page);
  const items = [
    { id: 'qa-good', name: 'Платье с оценкой четыре', rating: 4, reviews_count: 7 },
    { id: 'qa-best', name: 'Платье с оценкой пять', rating: 5, reviews_count: 2 },
    { id: 'qa-no-rating', name: 'Платье без оценок', rating: 0, reviews_count: 0 },
  ].map((item) => ({ ...item, category_id: 'girls', subcategory: 'Платья', price: 100, in_stock: true, images: ['/catalog/main.jpg'] }));
  await page.route('http://127.0.0.1:4173/rest/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith('/products') ? items : [] });
  });
  await page.goto('/?page=catalog');
  await page.locator('select').filter({ has: page.getByRole('option', { name: 'По рейтингу' }) }).selectOption('rating');
  await expect(page.getByRole('article', { name: /^Товар:/ }).first()).toHaveAccessibleName(/Платье с оценкой пять/);
  const productCard = page.getByRole('article', { name: /Товар: Платье с оценкой пять/ });
  await expect(productCard.getByText('Рейтинг 5,0 из 5. Количество оценок: 2.')).toHaveCount(1);
  await expect(page.getByRole('article', { name: /Товар: Платье без оценок/ }).getByText(/Рейтинг/)).toHaveCount(0);
  await productCard.getByRole('button', { name: /Открыть товар/ }).click();
  await expect(page.getByRole('heading', { name: 'Платье с оценкой пять', level: 1 })).toBeVisible();
  await expect(page.getByText('Рейтинг 5,0 из 5. Количество оценок: 2.')).toHaveCount(1);
});

test('catalog color choice never shows a different gallery and filters match a single SKU', async ({ page }) => {
  await blockExternalRequests(page);
  const product = {
    id: 'qa-photo', name: 'Модель с галереями', category_id: 'girls', subcategory: 'Платья', price: 100,
    in_stock: true, age_group: '2-5', images: ['/catalog/general.jpg'],
    catalog_details: {
      defaultColor: 'Синий',
      galleries: [
        { color: 'Синий', images: ['/catalog/blue.jpg', '/catalog/blue-back.jpg'] },
        { color: 'Жёлтый', images: ['/catalog/yellow.jpg', '/catalog/yellow-back.jpg'] },
      ],
      sizeAges: [{ size: '98', age: '2-3y' }, { size: '104', age: '4-5y' }],
    },
  };
  await page.route('http://127.0.0.1:4173/rest/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith('/products') ? [product] : path.endsWith('/product_variants') ? [
      { product_id: product.id, color_name: 'Синий', color_hex: '#0000ff', size: '98', stock_quantity: 2 },
      { product_id: product.id, color_name: 'Жёлтый', color_hex: '#ffff00', size: '104', stock_quantity: 3 },
      { product_id: product.id, color_name: 'Белый', color_hex: '#ffffff', size: '104', stock_quantity: 1 },
    ] : path.endsWith('/product_collections') ? [{
      id: 'qa-slider', name: 'Подборка', home_title: 'Наша карусель', home_visible: true, home_product_ids: [product.id],
    }] : [] });
  });
  await page.goto('/?page=catalog');
  const card = page.getByRole('article', { name: /Товар: Модель с галереями/ });
  const image = card.getByRole('img', { name: product.name });
  await expect(image).toHaveAttribute('src', '/catalog/blue.jpg');
  await card.getByRole('button', { name: 'Выбрать цвет: Жёлтый', exact: true }).click();
  await expect(image).toHaveAttribute('src', '/catalog/yellow.jpg');
  await card.getByRole('button', { name: 'Выбрать цвет: Белый', exact: true }).click();
  await expect(image).toHaveAttribute('src', '/editorial/photo-pending.png');
  if (page.viewportSize()!.width < 1024) await page.getByRole('button', { name: 'Фильтры', exact: false }).first().click();
  await page.getByRole('checkbox', { name: '98', exact: true }).filter({ visible: true }).check();
  await page.getByRole('button', { name: 'Жёлтый', exact: true }).filter({ visible: true }).click();
  await expect(card).toHaveCount(0);
  const ages = page.getByRole('group', { name: 'Возраст', exact: true }).filter({ visible: true });
  const min = ages.getByRole('slider', { name: 'Минимальный возраст' });
  const max = ages.getByRole('slider', { name: 'Максимальный возраст' });
  for (let i = 0; i < 6; i++) await min.press('ArrowRight');
  await max.press('Home');
  await page.getByRole('checkbox', { name: '98', exact: true }).filter({ visible: true }).uncheck();
  await page.getByRole('checkbox', { name: '104', exact: true }).filter({ visible: true }).check();
  await expect(card).toHaveCount(0);
  await ages.getByRole('button', { name: 'Сбросить возраст' }).click();
  await expect(card).toBeVisible();
  const track = ages.locator('[data-age-track]');
  const trackBox = (await track.boundingBox())!;
  const maxBox = (await max.boundingBox())!;
  await page.mouse.move(maxBox.x + maxBox.width / 2, maxBox.y + maxBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(trackBox.x + trackBox.width * 7 / 17, trackBox.y + 2, { steps: 6 });
  await page.mouse.up();
  await expect(max).toHaveAttribute('aria-valuetext', '3 года');
  await expect(min).toHaveAttribute('aria-valuetext', '0 месяцев');
  await expect(card).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Наша карусель' }).getByRole('article', { name: /Товар: Модель с галереями/ })).toBeVisible();
});
