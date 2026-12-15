import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const REAL_E2E = process.env.REAL_SUPABASE_E2E === '1';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD || '';
const PROJECT_REF = 'nhmdwnhykufumesmfqpv';
if (REAL_E2E && (
  SUPABASE_URL !== `https://${PROJECT_REF}.supabase.co` ||
  process.env.PREVIEW_PROJECT_REF !== PROJECT_REF ||
  !SERVICE_KEY || !/^qa-stabilization-[a-z0-9]+@example\.test$/.test(ADMIN_EMAIL) || !ADMIN_PASSWORD
)) {
  throw new Error('Real E2E requires explicit Amina Kids Preview configuration and a disposable qa-stabilization-* test admin.');
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO/QAAAAASUVORK5CYII=',
  'base64',
);

function currentTotp(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = secret.replace(/=+$/, '').split('').map((char) =>
    alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

function restHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function rest(request: APIRequestContext, path: string, init: { method?: string; data?: unknown; headers?: Record<string, string> } = {}) {
  const response = await request.fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: init.method ?? 'GET',
    headers: restHeaders(init.headers),
    data: init.data === undefined ? undefined : JSON.stringify(init.data),
  });
  expect(response.ok(), `REST ${init.method ?? 'GET'} ${path} -> ${response.status()} ${await response.text().catch(() => '')}`).toBeTruthy();
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function dbQuery(sql: string, write = false): Array<Record<string, unknown>> {
  const output = execFileSync(
    'supabase',
    ['db', 'query', `--remote=${PROJECT_REF}`, ...(write ? ['--yes'] : ['--read-only']), '--output-format', 'json', sql],
    { encoding: 'utf8', env: process.env, maxBuffer: 10 * 1024 * 1024 },
  );
  const start = output.indexOf('{');
  const parsed = JSON.parse(output.slice(start)) as { rows?: Array<Record<string, unknown>> };
  return parsed.rows ?? [];
}

function storagePath(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = '/storage/v1/object/public/product-images/';
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
}

async function removeStorage(request: APIRequestContext, urls: Array<string | null | undefined>) {
  const prefixes = [...new Set(urls.map(storagePath).filter((value): value is string => Boolean(value)))];
  if (!prefixes.length) return;
  await request.delete(`${SUPABASE_URL}/storage/v1/object/product-images`, {
    headers: restHeaders(),
    data: JSON.stringify({ prefixes }),
  });
}

async function waitForObjectRemoved(_request: APIRequestContext, url: string) {
  const path = storagePath(url);
  if (!path) return;
  const escaped = path.replace(/'/g, "''");
  await expect
    .poll(
      () => Number(dbQuery(`select count(*)::int as n from storage.objects where bucket_id = 'product-images' and name = '${escaped}'`)[0]?.n ?? -1),
      { timeout: 20_000 },
    )
    .toBe(0);
}

async function uploadProductPhoto(page: Page, label: string, name: string) {
  await page.getByLabel(label).setInputFiles({ name, mimeType: 'image/png', buffer: PNG });
  await expect
    .poll(async () => {
      const values = await page.getByPlaceholder('Ссылка на фото').evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
      );
      return values.length > 0 && values.every((value) => value.startsWith(`${SUPABASE_URL}/storage/v1/object/public/product-images/`));
    }, { timeout: 30_000 })
    .toBe(true);
}

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('real preview Supabase admin lifecycle', () => {
  test.skip(!REAL_E2E, 'Set REAL_SUPABASE_E2E=1 with preview Supabase credentials to run');
  test.setTimeout(300_000);

  test('admin manages real products, collections, looks, reviews, promos and orders', async ({ page, request }) => {
    const suffix = Date.now().toString(36);
    const productName = `QA Real Dress ${suffix}`;
    const soldProductName = `QA Real Sold ${suffix}`;
    const collectionName = `QA Real Collection ${suffix}`;
    const lookTitle = `QA Real Look ${suffix}`;
    const promoCode = `QA${suffix.toUpperCase()}`;
    const soldProductId = `qa-real-sold-${suffix}`;
    const reviewId = `qa-real-review-${suffix}`;
    const cancelOrderId = crypto.randomUUID();
    const archiveOrderId = crypto.randomUUID();
    let productId = '';
    let firstPhotoUrl = '';
    let secondPhotoUrl = '';
    let coverUrl = '';
    let lookImageUrl = '';
    const uploadedUrls: string[] = [];
    const createdStorages: string[] = [];

    try {
      // 1. Login with real Supabase Auth.
      await page.goto('/admin/products');
      await page.locator('input[type="email"]').fill(ADMIN_EMAIL);
      await page.locator('input[type="password"]').fill(ADMIN_PASSWORD);
      await page.getByRole('button', { name: 'Войти' }).click();
      await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toBeVisible({ timeout: 20_000 });
      await page.goto('/admin/products');
      await expect(page.getByRole('heading', { name: 'Товары и коллекции' })).toBeVisible({ timeout: 20_000 });

      // 2. Create product with color/size/stock and a real Storage photo.
      await page.getByRole('button', { name: /Добавить товар|Продолжить черновик/ }).click();
      await page.getByLabel('Название товара').fill(productName);
      await page.getByLabel('Подкатегория').fill('Платья');
      await page.getByLabel('Цена, сомони', { exact: true }).fill('321');
      await page.getByLabel('Старая цена, сомони', { exact: true }).fill('350');
      await page.getByLabel('Скидка, %', { exact: true }).fill('5');
      await page.getByRole('button', { name: 'Цвета и остатки' }).click();
      await page.getByLabel('Название цвета', { exact: true }).fill('QA Молочный');
      await page.getByRole('button', { name: 'Добавить цвет' }).click();
      await page.getByLabel('Размер', { exact: true }).fill('98');
      await page.getByLabel('Остаток', { exact: true }).fill('7');
      await uploadProductPhoto(page, 'Загрузить несколько фото: QA Молочный', 'qa-real-1.png');
      firstPhotoUrl = await page.getByPlaceholder('Ссылка на фото').first().inputValue();
      uploadedUrls.push(firstPhotoUrl);
      await page.getByRole('button', { name: 'Создать товар' }).click();
      await expect(page.getByText('Товар успешно создан.')).toBeVisible({ timeout: 30_000 });
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Товары и коллекции' })).toBeVisible();
      const productRow = page.locator('tr', { hasText: productName });
      await expect(productRow).toBeVisible();
      productId = (await productRow.locator('p.font-mono').innerText()).trim();
      expect(productId.length).toBeGreaterThan(10);

      // 3. Edit product: price/stock, add second photo, remove first photo, verify cleanup.
      await productRow.getByRole('button', { name: 'Редактировать' }).click();
      await page.getByLabel('Цена, сомони', { exact: true }).fill('333');
      await page.getByRole('button', { name: 'Цвета и остатки' }).click();
      await page.getByLabel('Остаток', { exact: true }).fill('9');
      await uploadProductPhoto(page, 'Загрузить несколько фото: QA Молочный', 'qa-real-2.png');
      const photoInputs = page.getByPlaceholder('Ссылка на фото');
      await expect(photoInputs).toHaveCount(2);
      const photoValues = await photoInputs.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
      secondPhotoUrl = photoValues.find((url) => url !== firstPhotoUrl) ?? '';
      expect(secondPhotoUrl).toContain('/storage/v1/object/public/product-images/');
      uploadedUrls.push(secondPhotoUrl);
      await photoInputs.first()
        .locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
        .getByRole('button', { name: 'Удалить фото' })
        .click();
      await expect(photoInputs).toHaveCount(1);
      await expect(photoInputs.first()).toHaveValue(secondPhotoUrl);
      await page.getByRole('button', { name: 'Сохранить изменения' }).click();
      await expect(page.getByText('Изменения сохранены.')).toBeVisible({ timeout: 30_000 });
      await waitForObjectRemoved(request, firstPhotoUrl);
      await page.reload();
      const editedRow = page.locator('tr', { hasText: productName });
      await expect(editedRow).toContainText('333 с.');
      await expect(editedRow).toContainText('9 шт.');

      // 4. Collection without cover -> upload cover -> remove cover -> assign product -> delete collection.
      await page.getByText('Коллекции', { exact: true }).click();
      await page.getByLabel('Название', { exact: true }).fill(collectionName);
      await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
      await expect(page.getByText('Коллекция сохранена.')).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: collectionName }).click();
      await page.getByLabel('Обложка', { exact: true }).setInputFiles({ name: 'qa-cover.png', mimeType: 'image/png', buffer: PNG });
      await expect(page.getByText('Предпросмотр новой обложки (ещё не сохранено)')).toBeVisible();
      await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
      await expect(page.getByText('Коллекция сохранена.')).toBeVisible({ timeout: 20_000 });
      const coverImgs = await page.locator(`img[alt="${collectionName}"]`).evaluateAll((imgs) =>
        [...new Set(imgs.map((img) => (img as HTMLImageElement).src))],
      );
      coverUrl = coverImgs.find((src) => src.startsWith(`${SUPABASE_URL}/storage/`)) ?? '';
      expect(coverUrl).not.toBe('');
      uploadedUrls.push(coverUrl);
      await page.getByRole('button', { name: 'Удалить обложку' }).click();
      await page.getByRole('button', { name: 'Сохранить коллекцию' }).click();
      await expect(page.getByText('Коллекция сохранена.')).toBeVisible({ timeout: 20_000 });
      await waitForObjectRemoved(request, coverUrl);

      // Put product only in the collection (show_on_home=false, show_in_catalog=false).
      await editedRow.getByRole('button', { name: 'Редактировать' }).click();
      await page.getByRole('button', { name: 'Витрина', exact: true }).click();
      const catalogCheckbox = page.getByRole('checkbox', { name: 'В общем каталоге' });
      if (await catalogCheckbox.isChecked()) await catalogCheckbox.uncheck();
      const homeCheckbox = page.getByRole('checkbox', { name: 'На главной' });
      if (await homeCheckbox.isChecked()) await homeCheckbox.uncheck();
      await page.getByLabel('Коллекция', { exact: true }).selectOption({ label: collectionName });
      await page.getByRole('button', { name: 'Сохранить изменения' }).click();
      await expect(page.getByText('Изменения сохранены.')).toBeVisible({ timeout: 30_000 });
      await page.reload();
      await expect(page.locator('tr', { hasText: productName })).toContainText(collectionName);

      await page.getByText('Коллекции', { exact: true }).click();
      await page.getByRole('button', { name: collectionName }).click();
      await page.getByRole('button', { name: 'Удалить коллекцию' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить удаление' }).click();
      await expect(page.getByText(/Коллекция удалена/)).toBeVisible({ timeout: 20_000 });
      await page.reload();
      const detachedRow = page.locator('tr', { hasText: productName });
      await expect(detachedRow).toBeVisible();
      await expect(detachedRow).not.toContainText(collectionName);
      await expect(detachedRow).toContainText('Каталог');

      // 5. Shop the Look: create, pin product, verify storefront, delete with image cleanup.
      await page.goto('/admin/looks');
      await expect(page.getByRole('heading', { name: 'Образов пока нет' })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Создать образ' }).click();
      await page.getByLabel('Название образа').fill(lookTitle);
      await page.getByLabel('Фотография образа').setInputFiles({ name: 'qa-look.png', mimeType: 'image/png', buffer: PNG });
      const canvas = page.getByTestId('look-canvas');
      await expect(canvas).toBeVisible({ timeout: 20_000 });
      const box = (await canvas.boundingBox())!;
      await canvas.click({ position: { x: Math.round(box.width * 0.5), y: Math.round(box.height * 0.5) } });
      await expect(page.getByText('Точки образа (1)')).toBeVisible();
      await page.getByLabel('Товар из каталога').selectOption(productId);
      await page.getByRole('button', { name: 'Сохранить образ' }).click();
      await expect(page.getByText('Образ сохранён.')).toBeVisible({ timeout: 30_000 });
      const lookCard = page.locator('article', { hasText: lookTitle });
      await expect(lookCard).toBeVisible();
      lookImageUrl = (await lookCard.locator('img').first().getAttribute('src')) ?? '';
      expect(lookImageUrl).toContain('/storage/v1/object/public/product-images/');
      uploadedUrls.push(lookImageUrl);

      // Hiding an active look must also clear its active state via the hardened RPC.
      await lookCard.getByRole('button', { name: 'Скрыть' }).click();
      await expect(page.getByText('Образ скрыт с витрины.')).toBeVisible({ timeout: 20_000 });
      await expect(lookCard.getByRole('button', { name: 'Опубликовать' })).toBeVisible();
      await lookCard.getByRole('button', { name: 'Опубликовать' }).click();
      await expect(page.getByText('Образ опубликован.')).toBeVisible({ timeout: 20_000 });
      await lookCard.getByRole('button', { name: 'Сделать активным' }).click();
      await expect(page.getByText(/выбран активным/)).toBeVisible({ timeout: 20_000 });

      await page.goto('/');
      await expect(page.locator('#shop-the-look')).toContainText(lookTitle, { timeout: 20_000 });
      await expect(page.locator('[data-look-pin]').first()).toBeVisible({ timeout: 20_000 });
      await page.setViewportSize({ width: 375, height: 812 });
      await page.reload();
      await expect(page.locator('[data-look-pin]').first()).toBeVisible({ timeout: 20_000 });
      await page.setViewportSize({ width: 1280, height: 720 });

      await page.goto('/admin/looks');
      const deleteLookCard = page.locator('article', { hasText: lookTitle });
      await expect(deleteLookCard).toBeVisible({ timeout: 20_000 });
      await deleteLookCard.getByRole('button', { name: `Удалить образ ${lookTitle}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить удаление' }).click();
      await expect(page.getByText('Образ удалён.')).toBeVisible({ timeout: 20_000 });
      await waitForObjectRemoved(request, lookImageUrl);

      // 6. Reviews: pending -> approve updates real product rating -> delete restores it.
      await rest(request, 'product_reviews', {
        method: 'POST',
        data: {
          id: reviewId,
          product_id: productId,
          author: 'QA Проверка',
          rating: 5,
          comment: 'QA реальный отзыв',
          verified: false,
          purchase_verified: true,
          status: 'pending',
          review_date: new Date().toISOString().slice(0, 10),
          created_at: new Date().toISOString(),
        },
        headers: { Prefer: 'return=minimal' },
      });
      await page.goto('/admin/reviews');
      const reviewCard = page.locator('div', { hasText: 'QA реальный отзыв' }).filter({ has: page.getByRole('button', { name: 'Одобрить' }) }).last();
      await expect(reviewCard).toBeVisible({ timeout: 20_000 });
      await reviewCard.getByRole('button', { name: 'Одобрить' }).click();
      await expect(page.getByText('Отзыв опубликован.')).toBeVisible({ timeout: 20_000 });
      const ratedProducts = await rest(request, `products?id=eq.${encodeURIComponent(productId)}&select=rating,reviews_count`);
      expect(Number(ratedProducts[0].rating)).toBe(5);
      expect(Number(ratedProducts[0].reviews_count)).toBe(1);
      await page.getByRole('button', { name: 'Одобренные' }).click();
      const approvedCard = page.locator('div', { hasText: 'QA реальный отзыв' }).filter({ has: page.getByRole('button', { name: 'Удалить отзыв' }) }).last();
      await expect(approvedCard).toBeVisible();
      await approvedCard.getByRole('button', { name: 'Удалить отзыв' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
      await expect(page.getByText('Отзыв удалён.')).toBeVisible({ timeout: 20_000 });
      const unratedProducts = await rest(request, `products?id=eq.${encodeURIComponent(productId)}&select=rating,reviews_count`);
      expect(Number(unratedProducts[0].rating)).toBe(0);
      expect(Number(unratedProducts[0].reviews_count)).toBe(0);

      // 7. Promo code create/toggle/delete.
      await page.goto('/admin/promo-codes');
      await page.getByRole('button', { name: 'Добавить промокод' }).click();
      await page.locator('#promo-code').fill(promoCode.toLowerCase());
      await page.locator('#promo-discount-value').fill('12');
      await page.getByRole('button', { name: 'Создать промокод' }).click();
      await expect(page.getByText('Промокод создан.')).toBeVisible({ timeout: 20_000 });
      const promoRow = page.locator('tr', { hasText: promoCode });
      await expect(promoRow).toBeVisible();
      await promoRow.getByRole('button', { name: 'Активен' }).click();
      await expect(promoRow.getByRole('button', { name: 'Отключён' })).toBeVisible({ timeout: 20_000 });
      await promoRow.getByRole('button', { name: 'Удалить' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
      await expect(page.getByText('Промокод удалён.')).toBeVisible({ timeout: 20_000 });
      const promoLeft = await rest(request, `promo_codes?code=eq.${encodeURIComponent(promoCode)}&select=id`);
      expect(promoLeft).toHaveLength(0);

      // 8. Product with order history is archived instead of deleted; order history stays.
      await rest(request, 'products', {
        method: 'POST',
        data: {
          id: soldProductId,
          name: soldProductName,
          category_id: 'girls',
          subcategory: 'Платья',
          price: 150,
          in_stock: true,
          gender: 'girl',
          age_group: '2-5',
          rating: 0,
          reviews_count: 0,
          is_new: false,
          is_hit: false,
          show_on_home: false,
          show_in_catalog: true,
          images: [],
          catalog_details: {},
        },
        headers: { Prefer: 'return=minimal' },
      });
      await rest(request, 'product_variants', {
        method: 'POST',
        data: { product_id: soldProductId, color_name: 'QA', color_hex: '#123456', size: '98', stock_quantity: 2 },
        headers: { Prefer: 'return=minimal' },
      });
      await rest(request, 'orders', {
        method: 'POST',
        data: {
          id: archiveOrderId,
          full_name: 'QA Archive Buyer',
          phone: '+992900000002',
          city: 'Худжанд',
          delivery_method: 'showroom',
          payment_method: 'cash',
          subtotal: 150,
          discount_amount: 0,
          delivery_amount: 0,
          total_amount: 150,
          status: 'delivered',
        },
        headers: { Prefer: 'return=minimal' },
      });
      await rest(request, 'order_items', {
        method: 'POST',
        data: {
          order_id: archiveOrderId,
          product_id: soldProductId,
          product_name: soldProductName,
          color_name: 'QA',
          color_hex: '#123456',
          size: '98',
          quantity: 1,
          unit_price: 150,
          total_price: 150,
        },
        headers: { Prefer: 'return=minimal' },
      });
      await page.goto('/admin/products');
      const soldRow = page.locator('tr', { hasText: soldProductName });
      await expect(soldRow).toBeVisible({ timeout: 20_000 });
      await soldRow.getByRole('button', { name: 'Удалить' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
      await expect(page.getByText(/история продаж \(заказов: 1\).*перенесён в архив/)).toBeVisible({ timeout: 20_000 });
      const archived = await rest(request, `products?id=eq.${encodeURIComponent(soldProductId)}&select=archived_at`);
      expect(archived[0]?.archived_at).toBeTruthy();
      const historyItems = await rest(request, `order_items?product_id=eq.${encodeURIComponent(soldProductId)}&select=product_id`);
      expect(historyItems).toHaveLength(1);

      // 9. Cancelling an order restores real variant stock (reservation inserted via SQL fixture).
      await rest(request, 'orders', {
        method: 'POST',
        data: {
          id: cancelOrderId,
          full_name: 'QA Cancel Buyer',
          phone: '+992900000003',
          city: 'Худжанд',
          delivery_method: 'courier',
          payment_method: 'cash',
          subtotal: 333,
          discount_amount: 0,
          delivery_amount: 0,
          total_amount: 333,
          status: 'pending',
        },
        headers: { Prefer: 'return=minimal' },
      });
      dbQuery(`
        update public.product_variants set stock_quantity = stock_quantity - 1
        where product_id = '${productId}' and color_name = 'QA Молочный' and size = '98';
        insert into amina_checkout.order_reservations(order_id, product_id, color_name, color_hex, size, quantity)
        values ('${cancelOrderId}', '${productId}', 'QA Молочный', '#E2A69B', '98', 1);
      `, true);
      await page.goto('/admin/orders');
      await expect(page.getByRole('heading', { name: 'Заказы', exact: true })).toBeVisible({ timeout: 20_000 });
      await page.getByPlaceholder('Поиск по имени, телефону или ID...').fill('QA Cancel Buyer');
      await page.getByText('QA Cancel Buyer', { exact: true }).filter({ visible: true }).click();
      const orderDrawer = page.getByRole('dialog', { name: /^#/ });
      await orderDrawer.locator('select').selectOption('cancelled');
      await expect(page.getByRole('dialog', { name: /Отменить заказ/ })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: 'Отменить заказ' }).click();
      await expect(orderDrawer).toContainText('Отменён', { timeout: 20_000 });
      const afterCancel = dbQuery(`
        select o.status,
          (select stock_quantity from public.product_variants where product_id = '${productId}' and color_name = 'QA Молочный' and size = '98') as stock,
          (select count(*) from amina_checkout.order_reservations where order_id = '${cancelOrderId}') as reservations
        from public.orders o where o.id = '${cancelOrderId}';
      `);
      expect(afterCancel[0].status).toBe('cancelled');
      expect(Number(afterCancel[0].stock)).toBe(9);
      // Reservation rows are deliberately kept as the one-time return guard.
      expect(Number(afterCancel[0].reservations)).toBe(1);

      // 10. Clean product delete removes it and its remaining real Storage photo.
      await page.goto('/admin/products');
      const finalRow = page.locator('tr', { hasText: productName });
      await expect(finalRow).toBeVisible({ timeout: 20_000 });
      await finalRow.getByRole('button', { name: 'Удалить' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
      await expect(page.getByText('Товар удалён безвозвратно.')).toBeVisible({ timeout: 20_000 });
      const deletedProduct = await rest(request, `products?id=eq.${encodeURIComponent(productId)}&select=id`);
      expect(deletedProduct).toHaveLength(0);
      await waitForObjectRemoved(request, secondPhotoUrl);
      // Optional TOTP enrollment and subsequent challenge for the disposable admin.
      await page.goto('/admin');
      await page.getByRole('button', { name: 'Подключить приложение' }).click();
      const setup = page.getByText('Добавьте ключ', { exact: false }).locator('code');
      await expect(setup).toBeVisible();
      const secret = (await setup.textContent())!;
      await page.getByLabel('Код из приложения').fill(currentTotp(secret));
      await page.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(page.getByText('Двухэтапный вход подключён.')).toBeVisible();
      await page.getByRole('button', { name: 'Выйти', exact: true }).filter({ visible: true }).first().click();
      await page.locator('input[type=email]').fill(ADMIN_EMAIL);
      await page.locator('input[type=password]').fill(ADMIN_PASSWORD);
      await page.getByRole('button', { name: 'Войти', exact: true }).click();
      await expect(page.getByLabel('Код из приложения')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toHaveCount(0);
      // GoTrue rejects replaying the enrollment code. Wait for the next TOTP time step.
      await new Promise((resolve) => setTimeout(resolve, 30_000 - (Date.now() % 30_000) + 500));
      await page.getByLabel('Код из приложения').fill(currentTotp(secret));
      await page.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toBeVisible();
    } finally {
      // Cleanup synthetic preview data even if an assertion failed mid-way.
      const cleanupQueries = [
        `delete from public.order_items where order_id = '${archiveOrderId}' or order_id = '${cancelOrderId}' or product_id = '${soldProductId}'${productId ? ` or product_id = '${productId}'` : ''}`,
        `delete from public.orders where id = '${archiveOrderId}' or id = '${cancelOrderId}'`,
        `delete from public.shop_look_pins where product_id = '${soldProductId}'${productId ? ` or product_id = '${productId}'` : ''}`,
        `delete from public.product_reviews where id = '${reviewId}'`,
        `delete from public.product_variants where product_id = '${soldProductId}'${productId ? ` or product_id = '${productId}'` : ''}`,
        `delete from public.products where id = '${soldProductId}'${productId ? ` or id = '${productId}'` : ''}`,
        `delete from public.product_collections where name = '${collectionName.replace(/'/g, "''")}'`,
        `delete from public.shop_looks where title = '${lookTitle.replace(/'/g, "''")}'`,
        `delete from public.promo_codes where code = '${promoCode}'`,
      ];
      try {
        dbQuery(cleanupQueries.join(';'), true);
      } catch (error) {
        console.warn('Preview E2E DB cleanup warning:', error instanceof Error ? error.message : error);
      }
      await removeStorage(request, [...uploadedUrls, ...createdStorages]).catch(() => {});
    }
  });
});
