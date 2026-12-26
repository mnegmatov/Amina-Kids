import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const storefrontCsp = readFileSync('public/_headers', 'utf8')
  .match(/^  Content-Security-Policy: (.+)$/m)![1];

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO/QAAAAASUVORK5CYII=',
  'base64',
);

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

test('admin can preview, cancel, omit, replace and delete collection covers and safely delete a collection', async ({ page }) => {
  await blockExternalRequests(page);

  let collections: Array<{ id: string; name: string; cover_url: string | null }> = [];
  let products = [
    {
      id: 'qa-prod-1',
      name: 'Платье из коллекции',
      category_id: 'girls',
      subcategory: 'Платья',
      price: 250,
      in_stock: true,
      show_on_home: false,
      show_in_catalog: false,
      collection_id: 'c-1',
      images: ['/catalog/dress-amina.jpg'],
      archived_at: null,
    },
  ];
  let uploadedCount = 0;
  let storageDeletePaths: string[] = [];

  await page.route('http://127.0.0.1:4173/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;

    if (!path.startsWith('/auth/') && !path.startsWith('/rest/v1/') && !path.startsWith('/storage/v1/')) {
      if (!req.isNavigationRequest()) return route.continue();
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: { ...response.headers(), 'content-security-policy': storefrontCsp },
      });
    }
    if (path === '/auth/v1/token') {
      return route.fulfill({
        json: {
          access_token: 'tok',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: 'ref',
          user: adminUser,
        },
      });
    }
    if (path === '/auth/v1/user') return route.fulfill({ json: adminUser });
    if (path === '/rest/v1/rpc/get_staff_session') return route.fulfill({ json: { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true } });

    if (path.startsWith('/storage/v1/object/product-images')) {
      if (req.method() === 'DELETE') {
        const body = req.postDataJSON() as { prefixes?: string[] };
        storageDeletePaths.push(...(body?.prefixes ?? []));
        return route.fulfill({ status: 200, json: [] });
      }
      if (req.method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 });
      }
      uploadedCount += 1;
      return route.fulfill({ status: 200, json: { Key: path } });
    }

    if (path === '/rest/v1/products') return route.fulfill({ json: products });
    if (path === '/rest/v1/product_variants') {
      return route.fulfill({
        json: [{ id: 1, product_id: 'qa-prod-1', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 3 }],
      });
    }
    if (path === '/rest/v1/orders') return route.fulfill({ json: [] });

    if (path === '/rest/v1/product_collections') {
      if (req.method() === 'POST') {
        const row = req.postDataJSON() as { name: string; cover_url: string | null };
        collections = [{ id: 'c-1', name: row.name, cover_url: row.cover_url ?? null }];
        return route.fulfill({ status: 201, body: '' });
      }
      if (req.method() === 'PATCH') {
        const row = req.postDataJSON() as { name: string; cover_url: string | null };
        collections = collections.map((c) => (c.id === 'c-1' ? { ...c, ...row } : c));
        return route.fulfill({ status: 200, json: collections[0] });
      }
      return route.fulfill({ json: collections });
    }

    if (path === '/rest/v1/rpc/is_storage_image_unused') {
      const { p_url } = req.postDataJSON() as { p_url: string };
      const stillUsed = collections.some((c) => c.cover_url === p_url);
      return route.fulfill({ json: !stillUsed });
    }

    if (path === '/rest/v1/rpc/delete_admin_product_collection') {
      const { p_id } = req.postDataJSON() as { p_id: string };
      const target = collections.find((c) => c.id === p_id);
      collections = collections.filter((c) => c.id !== p_id);
      products = products.map((p) =>
        p.collection_id === p_id ? { ...p, collection_id: null, show_in_catalog: true } : p,
      );
      return route.fulfill({
        json: {
          deleted: Boolean(target),
          detached_products: 1,
          moved_to_catalog: 1,
          removed_cover_url: target?.cover_url ?? null,
        },
      });
    }

    return route.fulfill({ json: [] });
  });

  await page.goto('/admin/products');
  await page.locator('input[type="email"]').fill('admin@example.test');
  await page.locator('input[type="password"]').fill('pw');
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.getByRole('heading', { name: 'Товары', exact: true }).click();

  await page.getByText('Коллекции', { exact: true }).click();
  await page.getByLabel('Название', { exact: true }).fill('Капсула без фото');

  // 1. Select file -> instant preview -> cancel before save -> zero upload
  await page.getByLabel('Обложка', { exact: true }).setInputFiles({
    name: 'temp.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  });
  await expect(page.getByText('Предпросмотр новой обложки (ещё не сохранено)')).toBeVisible();
  await page.getByRole('button', { name: 'Отменить выбор' }).click();
  await expect(page.getByText('Предпросмотр новой обложки (ещё не сохранено)')).toHaveCount(0);
  expect(uploadedCount).toBe(0);

  // 2. Save collection WITHOUT cover image
  await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
  await expect(page.getByText('Коллекция сохранена.')).toBeVisible();
  expect(collections[0]).toMatchObject({ name: 'Капсула без фото', cover_url: null });

  // 3. Select existing collection, upload cover, then delete cover cleanly
  await page.getByRole('button', { name: 'Капсула без фото' }).click();
  await page.getByLabel('Обложка', { exact: true }).setInputFiles({
    name: 'cover-1.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  });
  await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
  await expect(page.getByText('Коллекция сохранена.')).toBeVisible();
  expect(uploadedCount).toBe(1);
  const firstCoverUrl = collections[0].cover_url!;

  await page.getByLabel('Обложка', { exact: true }).setInputFiles({
    name: 'cover-2.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  });
  const image = page.locator('img[src^="blob:"]');
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
  await expect(page.getByText('Коллекция сохранена.')).toBeVisible();
  expect(uploadedCount).toBe(2);
  expect(collections[0].cover_url).not.toBe(firstCoverUrl);
  expect(storageDeletePaths.some((path) => firstCoverUrl.endsWith(path))).toBe(true);
  const replacementUrl = collections[0].cover_url!;

  // Remove cover from existing collection
  await page.getByRole('button', { name: 'Удалить обложку' }).click();
  await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
  await expect(page.getByText('Коллекция сохранена.')).toBeVisible();
  expect(collections[0].cover_url).toBeNull();
  expect(storageDeletePaths.some((path) => replacementUrl.endsWith(path))).toBe(true);

  // 4. Delete collection with confirmation -> product preserved & moved to catalog
  await page.getByRole('button', { name: 'Удалить коллекцию' }).click();
  await expect(page.getByRole('dialog')).toContainText('товары, их фотографии, заказы и история продаж останутся нетронутыми');
  await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить удаление' }).click();
  await expect(page.getByText(/Коллекция удалена/)).toBeVisible();
  expect(collections).toHaveLength(0);
  await expect(page.getByText('Платье из коллекции').filter({ visible: true })).toBeVisible();
});

test('admin creates and edits Shop the Look with pin placement & storefront renders accurate pins across mobile and desktop', async ({ page }) => {
  await blockExternalRequests(page);

  const catalogProducts = [
    {
      id: 'dress-1',
      name: 'Платье «Нежность»',
      category_id: 'girls',
      subcategory: 'Платья',
      price: 320,
      in_stock: true,
      images: ['/catalog/dress-amina.jpg'],
      catalog_details: {
        defaultColor: 'Молочный',
        galleries: [
          { color: 'Молочный', images: ['/catalog/dress-amina.jpg'] },
          { color: 'Пыльная роза', images: ['/catalog/dress-oblako.jpg'] },
        ],
      },
      archived_at: null,
    },
    {
      id: 'hat-1',
      name: 'Шляпка «Лето»',
      category_id: 'accessories',
      subcategory: 'Шляпки',
      price: 210,
      in_stock: false,
      images: ['/catalog/hat-solntse.jpg'],
      archived_at: null,
    },
    {
      id: 'cardigan-2',
      name: 'Кардиган «Уют»',
      category_id: 'boys',
      subcategory: 'Кардиганы',
      price: 390,
      in_stock: true,
      images: ['/catalog/cardigan-shalfei.jpg'],
      archived_at: null,
    },
  ];
  const catalogVariants = [
    { id: 1, product_id: 'dress-1', color_name: 'Молочный', color_hex: '#F5EFE6', size: '92', stock_quantity: 0 },
    { id: 2, product_id: 'dress-1', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 3 },
    { id: 3, product_id: 'dress-1', color_name: 'Пыльная роза', color_hex: '#E2A69B', size: '104', stock_quantity: 2 },
    { id: 4, product_id: 'hat-1', color_name: 'Песочный', color_hex: '#D6B892', size: 'Единый', stock_quantity: 0 },
    { id: 5, product_id: 'cardigan-2', color_name: 'Шалфей', color_hex: '#8C9B8E', size: '104', stock_quantity: 4 },
  ];

  let looks: Array<Record<string, unknown>> = [
    {
      id: 'look-2',
      title: 'Второй образ',
      subtitle: 'Уютный кардиган',
      image_url: '/catalog/cardigan-shalfei.jpg',
      image_width: 1024,
      image_height: 1024,
      is_published: true,
      is_active: false,
      sort_order: 2,
    },
  ];
  let pins: Array<Record<string, unknown>> = [
    { id: 'pin-201', look_id: 'look-2', product_id: 'cardigan-2', color_name: 'Шалфей', label: 'Кардиган', x_percent: 50, y_percent: 50, sort_order: 1 },
  ];

  await page.route('http://127.0.0.1:4173/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (!path.startsWith('/auth/') && !path.startsWith('/rest/v1/') && !path.startsWith('/storage/v1/')) {
      if (!req.isNavigationRequest()) return route.continue();
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: { ...response.headers(), 'content-security-policy': storefrontCsp },
      });
    }
    if (path === '/auth/v1/token') {
      return route.fulfill({
        json: {
          access_token: 'tok',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: 'ref',
          user: adminUser,
        },
      });
    }
    if (path === '/auth/v1/user') return route.fulfill({ json: adminUser });
    if (path === '/rest/v1/rpc/get_staff_session') return route.fulfill({ json: { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true } });
    if (path === '/rest/v1/products') return route.fulfill({ json: catalogProducts });
    if (path === '/rest/v1/product_variants') return route.fulfill({ json: catalogVariants });
    if (path === '/rest/v1/orders' || path === '/rest/v1/product_collections') return route.fulfill({ json: [] });

    if (path === '/rest/v1/shop_looks') {
      const pubOnly = url.searchParams.get('is_published') === 'eq.true';
      return route.fulfill({ json: pubOnly ? looks.filter((l) => l.is_published) : looks });
    }
    if (path === '/rest/v1/shop_look_pins') return route.fulfill({ json: pins });

    if (path === '/rest/v1/rpc/set_active_shop_look') {
      const { p_id } = req.postDataJSON();
      looks = looks.map((look) => ({ ...look, is_active: look.id === p_id }));
      return route.fulfill({ json: null });
    }

    if (path === '/rest/v1/rpc/save_admin_shop_look') {
      const body = req.postDataJSON() as {
        p_id: string | null;
        p_look: Record<string, unknown>;
        p_pins: Array<Record<string, unknown>>;
      };
      const id = body.p_id || 'look-1';
      if (body.p_look.is_active) {
        looks = looks.map((l) => (l.id === id ? l : { ...l, is_active: false }));
      }
      const saved = { id, ...body.p_look };
      looks = looks.some((l) => l.id === id) ? looks.map((l) => (l.id === id ? saved : l)) : [saved, ...looks];
      pins = [
        ...pins.filter((p) => p.look_id !== id),
        ...body.p_pins.map((p, idx) => ({ id: `pin-${idx + 1}`, look_id: id, ...p })),
      ];
      return route.fulfill({ json: id });
    }

    if (path.startsWith('/storage/v1/object/product-images')) {
      if (req.method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 });
      }
      return route.fulfill({ status: 200, json: { Key: path } });
    }

    return route.fulfill({ json: [] });
  });

  // 1. Admin creates a look, places pin by clicking canvas, binds product & color, previews mobile & desktop, saves & reloads
  await page.goto('/admin/looks');
  await page.locator('input[type="email"]').fill('admin@example.test');
  await page.locator('input[type="password"]').fill('pw');
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.getByRole('heading', { name: 'Образы', exact: true }).click();

  await page.getByRole('button', { name: 'Создать образ' }).click();
  await page.getByLabel('Название образа').fill('Весенний образ');
  await page.getByLabel('Фотография образа').setInputFiles({
    name: 'look.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  });

  const canvas = page.getByTestId('look-canvas');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => canvas.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: Math.round(box.width * 0.4), y: Math.round(box.height * 0.55) } });

  await expect(page.getByText('Точки образа (1)')).toBeVisible();
  await page.getByLabel('Товар из каталога').selectOption('dress-1');
  await page.getByLabel('Цвет товара по умолчанию').selectOption('Пыльная роза');

  // Drag the placed pin smoothly to ~62% horizontally
  const editorPin = page.locator('[data-editor-pin]').first();
  const pinBox = (await editorPin.boundingBox())!;
  await page.mouse.move(pinBox.x + pinBox.width / 2, pinBox.y + pinBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.48, { steps: 6 });
  await page.mouse.up();
  const movedX = Number(await page.getByLabel('Позиция X, %').inputValue());
  expect(movedX).toBeGreaterThan(55);

  // Verify live previews inside admin studio
  await page.getByRole('button', { name: 'Превью: Телефон' }).click();
  await expect(page.locator('#shop-the-look')).toBeVisible();
  await page.getByRole('button', { name: 'Превью: Компьютер' }).click();
  await expect(page.locator('#shop-the-look')).toBeVisible();
  await page.getByRole('button', { name: 'Редактор', exact: true }).click();

  await page.getByRole('button', { name: 'Сохранить образ' }).click();
  await expect(page.getByText('Образ сохранён.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Весенний образ' })).toBeVisible();
  const savedLook = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Весенний образ' }) });
  await savedLook.getByRole('button', { name: 'Сделать активным' }).click();
  await expect(page.getByText('Образ «Весенний образ» выбран активным на главной.')).toBeVisible();
  expect(looks.filter((look) => look.is_active).map((look) => look.id)).toEqual(['look-1']);

  // Swap look-1 image to real /catalog/look-main.jpg (1408x768) + add a missing-product pin + unavailable pin for storefront geometry & UX test
  looks = looks.map((l) =>
    l.id === 'look-1' ? { ...l, image_url: '/catalog/look-main.jpg', image_width: 1408, image_height: 768 } : l,
  );
  pins = [
    { id: 'pin-valid', look_id: 'look-1', product_id: 'dress-1', color_name: 'Молочный', label: 'Платье', x_percent: 35, y_percent: 50, sort_order: 1 },
    { id: 'pin-oos', look_id: 'look-1', product_id: 'hat-1', color_name: 'Песочный', label: 'Шляпка', x_percent: 65, y_percent: 25, sort_order: 2 },
    { id: 'pin-missing', look_id: 'look-1', product_id: 'deleted-product-xyz', color_name: null, label: 'Исчезнувший', x_percent: 20, y_percent: 20, sort_order: 3 },
    { id: 'pin-201', look_id: 'look-2', product_id: 'cardigan-2', color_name: 'Шалфей', label: 'Кардиган', x_percent: 50, y_percent: 50, sort_order: 1 },
  ];

  // 2. Storefront desktop (1440x900): pin accuracy, hidden missing pin, explicit size required, color photo switching, look carousel
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByText('Весенний образ')).toBeVisible();
  await expect(page.locator('[data-look-pin="pin-missing"]')).toHaveCount(0);

  const checkPinGeometry = async () => {
    const pos = await page.locator('[data-look-pin="pin-valid"]').evaluate((el) => {
      const parent = el.parentElement!.getBoundingClientRect();
      const pinRect = el.getBoundingClientRect();
      return {
        pinCenterX: pinRect.left + pinRect.width / 2 - parent.left,
        parentW: parent.width,
        parentH: parent.height,
      };
    });
    // For 1408x768 natural inside desktop 2:1 container (912x456): scale=912/1408 -> width matches 100%, x should be ~35%
    expect(Math.abs((pos.pinCenterX / pos.parentW) * 100 - 35)).toBeLessThan(1.2);
  };
  await checkPinGeometry();

  // Explicit size requirement & color gallery switching
  const lookSection = page.locator('#shop-the-look');
  const addBtn = lookSection.getByRole('button', { name: 'В корзину' }).first();
  await expect(addBtn).toBeDisabled(); // Never auto-adds first size!
  await expect(lookSection.locator('img[src="/catalog/dress-amina.jpg"]').filter({ visible: true }).first()).toBeVisible();

  // Switch color to Dusty Rose -> gallery switches & size stays required
  await lookSection.getByRole('button', { name: 'Выбрать цвет: Пыльная роза' }).filter({ visible: true }).first().click();
  await expect(lookSection.locator('img[src="/catalog/dress-oblako.jpg"]').filter({ visible: true }).first()).toBeVisible();
  await expect(addBtn).toBeDisabled();

  // Pick size 104 -> Add button enables and adds to cart
  await lookSection.getByRole('button', { name: '104', exact: true }).first().click();
  await expect(addBtn).toBeEnabled();
  await addBtn.click();

  // Out-of-stock pin shows status and stays disabled
  await page.locator('[data-look-pin="pin-oos"]').click();
  await expect(lookSection.getByText('Нет в наличии').first()).toBeVisible();

  // Switch to second published look
  await page.getByRole('button', { name: 'Следующий образ' }).click();
  await expect(page.getByText('Второй образ')).toBeVisible();
  await page.getByRole('button', { name: 'Предыдущий образ' }).click();
  await expect(page.getByText('Весенний образ')).toBeVisible();

  // 3. Mobile viewport (375x812): verify horizontal crop compensation keeps pin glued accurately even after reload
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  const mobilePos = await page.locator('[data-look-pin="pin-valid"]').evaluate((el) => {
    const parent = el.parentElement!.getBoundingClientRect();
    const pinRect = el.getBoundingClientRect();
    return {
      actualXPct: ((pinRect.left + pinRect.width / 2 - parent.left) / parent.width) * 100,
      parentW: parent.width,
      parentH: parent.height,
    };
  });
  // For 1408x768 natural in 16:10 mobile box (343x214): renW = 214*(1408/768)=392.3, offsetX = (343-392.3)/2 = -24.65
  // Expected x% = (-24.65 + 0.35 * 392.3) / 343 * 100 ≈ 32.8% (compensated inward vs raw 35%!)
  const renW = mobilePos.parentH * (1408 / 768);
  const offsetX = (mobilePos.parentW - renW) / 2;
  const expectedMobileXPct = ((offsetX + 0.35 * renW) / mobilePos.parentW) * 100;
  expect(Math.abs(mobilePos.actualXPct - expectedMobileXPct)).toBeLessThan(1.5);
});
