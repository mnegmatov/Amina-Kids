import { expect, test, type Page } from '@playwright/test';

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
const IMAGE_ORIGIN = 'http://127.0.0.1:4173';
const PUBLIC_IMAGES = `${IMAGE_ORIGIN}/storage/v1/object/public/product-images`;

function imageUrl(path: string) {
  return `${PUBLIC_IMAGES}/${path}`;
}

async function blockExternalRequests(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port === '4173') {
      return route.fallback();
    }
    return route.abort('blockedbyclient');
  });
}

async function mockAuth(page: Page, path: string) {
  await page.route(`${IMAGE_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    if (!pathname.startsWith('/auth/') && !pathname.startsWith('/rest/v1/') && !pathname.startsWith('/storage/v1/')) {
      return route.continue();
    }
    if (pathname === '/auth/v1/token') {
      return route.fulfill({
        json: {
          access_token: 'local-test-access-token',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: 'local-test-refresh-token',
          user: adminUser,
        },
      });
    }
    if (pathname === '/auth/v1/user') return route.fulfill({ json: adminUser });
    if (pathname === '/rest/v1/rpc/get_staff_session') return route.fulfill({ json: { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true } });
    if (pathname.startsWith('/storage/v1/object/public/product-images')) {
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO/QAAAAASUVORK5CYII=',
          'base64',
        ),
      });
    }
    return route.fallback();
  });

  await page.goto(path);
  await page.locator('input[type="email"]').fill('admin@example.test');
  await page.locator('input[type="password"]').fill('pw');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toBeVisible();
  if (path !== '/admin') {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toHaveCount(0);
  }
}

const productRow = (overrides: Record<string, unknown>): Record<string, any> => ({
  category_id: 'girls',
  subcategory: 'Платья',
  price: 100,
  in_stock: true,
  gender: 'girl',
  age_group: '2-5',
  rating: 0,
  reviews_count: 0,
  is_new: false,
  is_hit: false,
  show_on_home: true,
  show_in_catalog: true,
  collection_id: null,
  archived_at: null,
  images: [],
  ...overrides,
});

test('product deletion archives products with order history and only removes unused photos', async ({ page }) => {
  await blockExternalRequests(page);
  const soldImage = imageUrl('qa/sold.jpg');
  const ownImage = imageUrl('qa/own.jpg');
  const sharedImage = imageUrl('qa/shared.jpg');
  let products = [
    productRow({ id: 'qa-sold', name: 'Товар с историей', images: [soldImage] }),
    productRow({ id: 'qa-unsold', name: 'Товар без заказов', images: [ownImage, sharedImage] }),
  ];
  const variants = [
    { id: 1, product_id: 'qa-sold', color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 2 },
    { id: 2, product_id: 'qa-unsold', color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 2 },
  ];
  const storageDeletes: string[] = [];
  const deleteCalls: string[] = [];

  await mockAuth(page, '/admin/products');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/products**`, (route) => route.fulfill({ json: products }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_variants**`, (route) => route.fulfill({ json: variants }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_collections**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/storage/v1/object/product-images**`, (route) => {
    const body = route.request().postDataJSON() as { prefixes?: string[] } | null;
    storageDeletes.push(...(body?.prefixes ?? []));
    return route.fulfill({ status: 200, json: [] });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/is_storage_image_unused`, (route) => {
    const { p_url } = route.request().postDataJSON() as { p_url: string };
    return route.fulfill({ json: p_url !== sharedImage });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/delete_admin_product`, (route) => {
    const { p_id } = route.request().postDataJSON() as { p_id: string };
    deleteCalls.push(p_id);
    if (p_id === 'qa-sold') {
      products = products.map((product) =>
        product.id === p_id ? { ...product, archived_at: '2026-12-14T00:00:00Z' } : product,
      );
      return route.fulfill({
        json: { deleted: false, archived: true, reason: 'order_history', order_count: 2, active_orders: 0 },
      });
    }
    products = products.filter((product) => product.id !== p_id);
    return route.fulfill({
      json: { deleted: true, archived: false, reason: 'deleted', order_count: 0, active_orders: 0 },
    });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/set_admin_product_archived`, (route) => route.fulfill({ json: null }));

  await expect(page.getByRole('heading', { name: 'Товары и коллекции' })).toBeVisible();

  // Sold product: delete action safely archives it, success message explains why.
  await page.locator('tr', { hasText: 'Товар с историей' }).getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByRole('dialog')).toContainText('автоматически перейдёт в архив');
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByText(/история продаж \(заказов: 2\).*перенесён в архив/)).toBeVisible();
  await expect(page.locator('tr', { hasText: 'Товар с историей' })).toContainText('В архиве');
  expect(deleteCalls).toEqual(['qa-sold']);
  expect(storageDeletes).toEqual([]);

  // Unsold product: deleted, own photo removed, shared photo kept.
  await page.locator('tr', { hasText: 'Товар без заказов' }).getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByText('Товар удалён безвозвратно.')).toBeVisible();
  await expect.poll(() => storageDeletes.length).toBe(1);
  expect(storageDeletes[0]).toContain('qa/own.jpg');
  expect(storageDeletes.some((path) => path.includes('qa/shared.jpg'))).toBe(false);
  expect(deleteCalls).toEqual(['qa-sold', 'qa-unsold']);
});

test('editing a product removes only dropped photos confirmed unused', async ({ page }) => {
  await blockExternalRequests(page);
  const droppedImage = imageUrl('qa/dropped.jpg');
  const keptImage = imageUrl('qa/kept.jpg');
  const products = [
    productRow({
      id: 'qa-edit',
      name: 'Товар для правки фото',
      images: [],
      catalog_details: {
        defaultColor: 'Молочный',
        galleries: [{ color: 'Молочный', images: [droppedImage, keptImage] }],
        ageBands: ['0-6m', '11-14y'],
        sizeAges: [{ size: '98', age: '3-5y' }],
      },
    }),
  ];
  const variants = [
    { id: 11, product_id: 'qa-edit', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 4 },
  ];
  const storageDeletes: string[] = [];
  const savePayloads: unknown[] = [];

  await mockAuth(page, '/admin/products');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/products**`, (route) => route.fulfill({ json: products }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_variants**`, (route) => route.fulfill({ json: variants }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_collections**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/storage/v1/object/product-images**`, (route) => {
    const body = route.request().postDataJSON() as { prefixes?: string[] } | null;
    storageDeletes.push(...(body?.prefixes ?? []));
    return route.fulfill({ status: 200, json: [] });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/is_storage_image_unused`, (route) => {
    const { p_url } = route.request().postDataJSON() as { p_url: string };
    return route.fulfill({ json: p_url === droppedImage });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/save_admin_product_placement`, (route) => {
    savePayloads.push(route.request().postDataJSON());
    return route.fulfill({ json: null });
  });

  await expect(page.getByRole('heading', { name: 'Товары и коллекции' })).toBeVisible();
  await page.locator('tr', { hasText: 'Товар для правки фото' }).getByRole('button', { name: 'Редактировать' }).click();
  await page.getByRole('button', { name: 'Цвета и остатки' }).click();
  await page.getByRole('button', { name: 'Удалить фото' }).first().click();
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByText('Изменения сохранены.')).toBeVisible();
  expect(savePayloads).toHaveLength(1);
  expect(savePayloads[0]).toMatchObject({
    p_product: { catalog_details: {
      ageBands: ['0-6m', '11-14y'],
      sizeAges: [{ size: '98', age: '3-5y' }],
    } },
  });
  await expect.poll(() => storageDeletes.length).toBe(1);
  expect(storageDeletes[0]).toContain('qa/dropped.jpg');
  expect(storageDeletes.some((path) => path.includes('qa/kept.jpg'))).toBe(false);
});

test('collection cover removal and deletion explain missing SQL migrations and guard double submit', async ({ page }) => {
  await blockExternalRequests(page);
  let collection = {
    id: 'col-1',
    name: 'Коллекция с обложкой',
    cover_url: 'https://test.supabase.co/storage/v1/object/public/product-images/collections/cover.jpg',
  };
  let patchCount = 0;
  let deleteCount = 0;

  await mockAuth(page, '/admin/products');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/products**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_variants**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_collections**`, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: [collection] });
    if (request.method() === 'PATCH') {
      patchCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 120));
      return route.fulfill({
        status: 400,
        json: {
          code: '23502',
          message: 'null value in column "cover_url" of relation "product_collections" violates not-null constraint',
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: 'unexpected' } });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/delete_admin_product_collection`, async (route) => {
    deleteCount += 1;
    await new Promise((resolve) => setTimeout(resolve, 120));
    return route.fulfill({
      status: 404,
      json: {
        code: 'PGRST202',
        message: 'Could not find the function public.delete_admin_product_collection(p_id) in the schema cache',
      },
    });
  });

  await expect(page.getByRole('heading', { name: 'Товары и коллекции' })).toBeVisible();
  await page.getByText('Коллекции', { exact: true }).click();
  await page.getByRole('button', { name: 'Коллекция с обложкой' }).click();
  await page.getByRole('button', { name: 'Удалить обложку' }).click();
  // Two synchronous submit events simulate an accidental double click/double Enter.
  await page.getByRole('button', { name: 'Сохранить коллекцию' }).focus();
  await page.evaluate(() => {
    const form = document.querySelector('form');
    if (!form) throw new Error('Collection form not found');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('alert')).toContainText('cover_url');
  await expect(page.getByRole('alert')).toContainText('supabase-collections-management.sql');
  await expect(page.getByRole('alert')).not.toContainText('Не удалось сохранить коллекцию');
  expect(patchCount).toBe(1);

  // Deletion RPC missing in the database is reported concretely.
  await page.getByRole('button', { name: 'Удалить коллекцию' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить удаление' }).click();
  await expect(page.getByRole('alert')).toContainText('delete_admin_product_collection');
  await expect(page.getByRole('alert')).toContainText('SQL-миграцию');
  expect(deleteCount).toBe(1);
});

test('order cancellation requires confirmation and then updates the status', async ({ page }) => {
  await blockExternalRequests(page);
  const orderId = 'c0000000-0000-4000-8000-000000000001';
  let orderStatus = 'pending';
  const patches: Array<{ body: unknown; statusQuery: string | null }> = [];

  await mockAuth(page, '/admin/orders');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      return route.fulfill({
        json: [
          {
            id: orderId,
            full_name: 'Тестовый покупатель',
            phone: '+992900000001',
            city: 'Худжанд',
            delivery_method: 'courier',
            payment_method: 'cash',
            subtotal: 100,
            discount_amount: 0,
            delivery_amount: 0,
            total_amount: 100,
            status: orderStatus,
            created_at: '2026-12-14T00:00:00Z',
          },
        ],
      });
    }
    if (request.method() === 'PATCH') {
      patches.push({
        body: request.postDataJSON(),
        statusQuery: new URL(request.url()).searchParams.get('status'),
      });
      const body = request.postDataJSON() as { status: string };
      orderStatus = body.status;
      return route.fulfill({ json: { id: orderId } });
    }
    return route.fulfill({ status: 404, json: { message: 'unexpected' } });
  });
  await page.route(`${IMAGE_ORIGIN}/rest/v1/order_items**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/**`, (route) =>
    route.request().url().endsWith('/get_staff_session') ? route.fallback() : route.fulfill({ json: [] }));

  await expect(page.getByRole('heading', { name: 'Заказы', exact: true })).toBeVisible();
  await page.getByText('Тестовый покупатель', { exact: true }).filter({ visible: true }).click();
  const orderDialog = page.getByRole('dialog', { name: /C0000000/i });
  const statusSelect = orderDialog.locator('select');
  await statusSelect.selectOption('cancelled');

  // Dangerous cancellation opens a confirmation dialog and sends nothing yet.
  await expect(page.getByRole('dialog', { name: /Отменить заказ/ })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Не отменять' }).click();
  expect(patches).toEqual([]);

  await statusSelect.selectOption('cancelled');
  await page.getByRole('dialog').getByRole('button', { name: 'Отменить заказ' }).click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toEqual({ body: { status: 'cancelled' }, statusQuery: 'eq.pending' });
  await expect(page.getByRole('dialog', { name: /Отменить заказ/ })).toHaveCount(0);
  await expect(orderDialog).toContainText('Отменён');
});

test('look editor shows archived and deleted products and blocks saving a missing pin', async ({ page }) => {
  await blockExternalRequests(page);

  const activeProduct = productRow({
    id: 'qa-active',
    name: 'Активный товар',
    images: ['/catalog/active.jpg'],
    catalog_details: { defaultColor: 'QA', galleries: [{ color: 'QA', images: ['/catalog/active.jpg'] }] },
  });
  const archivedProduct = productRow({
    id: 'qa-archived',
    name: 'Архивный товар',
    archived_at: '2026-12-01T00:00:00Z',
    images: ['/catalog/archived.jpg'],
    catalog_details: { defaultColor: 'QA', galleries: [{ color: 'QA', images: ['/catalog/archived.jpg'] }] },
  });
  let looks: Array<Record<string, any>> = [
    {
      id: 'look-1',
      title: 'Образ с проблемной точкой',
      subtitle: null,
      image_url: '/catalog/look-main.jpg',
      image_width: 1408,
      image_height: 768,
      is_published: true,
      is_active: true,
      sort_order: 0,
    },
  ];
  let pins: Array<Record<string, any>> = [
    {
      id: 'pin-1',
      look_id: 'look-1',
      product_id: 'qa-missing',
      color_name: null,
      label: 'Удалённый товар',
      x_percent: 50,
      y_percent: 50,
      sort_order: 1,
    },
  ];
  const saves: unknown[] = [];

  await mockAuth(page, '/admin/looks');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/products**`, (route) =>
    route.fulfill({ json: [activeProduct, archivedProduct] }),
  );
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_variants**`, (route) =>
    route.fulfill({
      json: [
        { id: 1, product_id: 'qa-active', color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 2 },
        { id: 2, product_id: 'qa-archived', color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 2 },
      ],
    }),
  );
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_collections**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/shop_looks**`, (route) => route.fulfill({ json: looks }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/shop_look_pins**`, (route) => route.fulfill({ json: pins }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/save_admin_shop_look`, (route) => {
    const body = route.request().postDataJSON() as {
      p_id: string | null;
      p_look: Record<string, unknown>;
      p_pins: Array<Record<string, unknown>>;
    };
    saves.push(body);
    const id = body.p_id || 'look-new';
    looks = [{ id, ...body.p_look }];
    pins = body.p_pins.map((pin, index) => ({
      id: pin.id || `pin-${index}`,
      look_id: id,
      ...pin,
    }));
    return route.fulfill({ json: id });
  });

  await expect(page.getByRole('button', { name: 'Создать образ' })).toBeVisible();
  await page.getByRole('button', { name: 'Редактировать' }).click();
  await expect(page.getByText('Товар этой точки удалён из каталога')).toBeVisible();
  await expect(page.locator('select').filter({ has: page.getByRole('option', { name: /Архивный товар \(в архиве\)/ }) })).toBeVisible();

  await page.getByRole('button', { name: 'Сохранить образ' }).click();
  await expect(page.getByText(/привязанный к точке, удалён из каталога/)).toBeVisible();
  expect(saves).toHaveLength(0);

  await page.getByLabel('Товар из каталога').selectOption('qa-active');
  await page.getByRole('button', { name: 'Сохранить образ' }).click();
  await expect(page.getByText('Образ сохранён.')).toBeVisible();
  expect(saves).toHaveLength(1);
  expect((saves[0] as { p_pins: Array<{ product_id: string }> }).p_pins[0].product_id).toBe('qa-active');
});

test('admin products page fits mobile viewport without horizontal overflow', async ({ page }) => {
  await blockExternalRequests(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAuth(page, '/admin/products');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/products**`, (route) =>
    route.fulfill({
      json: [
        productRow({
          id: 'qa-mobile',
          name: 'Мобильный товар',
          images: ['/catalog/mobile.jpg'],
        }),
      ],
    }),
  );
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_variants**`, (route) =>
    route.fulfill({
      json: [{ id: 1, product_id: 'qa-mobile', color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 3 }],
    }),
  );
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_collections**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, (route) => route.fulfill({ json: [] }));

  await expect(page.getByRole('heading', { name: 'Товары и коллекции' })).toBeVisible();
  await expect(page.getByText('Мобильный товар').filter({ visible: true }).first()).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    bodyWidth: document.body.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.bodyWidth).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
});

test('admin delete confirmation traps focus and closes with Escape', async ({ page }) => {
  await blockExternalRequests(page);
  await mockAuth(page, '/admin/products');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/products**`, (route) =>
    route.fulfill({
      json: [productRow({ id: 'qa-focus', name: 'Товар для фокуса', images: [] })],
    }),
  );
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_variants**`, (route) =>
    route.fulfill({
      json: [{ id: 1, product_id: 'qa-focus', color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 1 }],
    }),
  );
  await page.route(`${IMAGE_ORIGIN}/rest/v1/product_collections**`, (route) => route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, (route) => route.fulfill({ json: [] }));

  const deleteButton = page.locator('tr', { hasText: 'Товар для фокуса' }).getByRole('button', { name: 'Удалить' });
  await deleteButton.click();
  const dialog = page.getByRole('dialog', { name: 'Удалить товар?' });
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
  for (let index = 0; index < 4; index += 1) {
    await page.keyboard.press('Tab');
    const confined = await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
    expect(confined).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(deleteButton).toBeFocused();
});

test('orders continue beyond the first batch and linked purchases form a customer history', async ({page}) => {
  await blockExternalRequests(page);
  await mockAuth(page, '/admin/orders');
  await page.route(`${IMAGE_ORIGIN}/rest/v1/rpc/**`, route =>
    route.request().url().endsWith('/get_staff_session') ? route.fallback() : route.fulfill({ json: [] }));
  await page.route(`${IMAGE_ORIGIN}/rest/v1/orders**`, route => {
    const next = new URL(route.request().url()).searchParams.has('or');
    return route.fulfill({json:Array.from({length:next ? 1 : 250},(_,i)=>({
      id: String(next ? 0 : 250-i).padStart(8,'0') + '-0000-4000-8000-000000000001',
      customer_id:next || i===0 ? 'family' : null,
      full_name:next ? 'Старый заказ' : 'Покупатель '+i, phone:'123', status:'delivered',
      total_amount:100, created_at:'2026-03-01T10:00:00Z',
    }))});
  });
  await expect(page.getByText('Скачать CSV · 251')).toBeVisible();
  await page.getByPlaceholder('Поиск по имени, телефону или ID...').fill('Старый заказ');
  await expect(page.getByText('Скачать CSV · 1')).toBeVisible();
  await page.getByRole('button',{name:'Клиенты',exact:true}).click();
  await expect(page.locator('summary').filter({hasText:'Покупатель 0'})).toContainText('Заказов 2');
});
