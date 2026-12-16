import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';
const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const adminUser = {
  id: ADMIN_ID, aud: 'authenticated', role: 'authenticated', email: 'admin@example.test',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {},
  created_at: '2026-01-01T00:00:00.000Z',
};

const baseProduct = {
  id: 'qa-audit-1', name: 'Платье SEO', category_id: 'girls', subcategory: 'Платья', price: 120,
  in_stock: true, gender: 'girl', age_group: '2-5', rating: 0, reviews_count: 0,
  is_new: false, is_hit: false, show_on_home: true, show_in_catalog: true,
  collection_id: null, archived_at: null, images: ['/catalog/dress-amina.jpg'],
  description: 'Нежное платье для проверки.',
};

async function blockExternal(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port === '4173') return route.fallback();
    return route.abort('blockedbyclient');
  });
}

async function mockAdmin(page: Page, looks: Array<Record<string, unknown>>, onPublish?: (id: string, published: boolean) => void) {
  await page.route(`${ORIGIN}/**`, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (!path.startsWith('/auth/') && !path.startsWith('/rest/v1/') && !path.startsWith('/storage/v1/')) return route.continue();
    if (path === '/auth/v1/token') return route.fulfill({ json: {
      access_token: 'tok', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: 'ref', user: adminUser,
    } });
    if (path === '/auth/v1/user') return route.fulfill({ json: adminUser });
    if (path === '/rest/v1/rpc/get_staff_session') return route.fulfill({ json: { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true } });
    if (path === '/rest/v1/products') return route.fulfill({ json: [baseProduct] });
    if (path === '/rest/v1/product_variants') return route.fulfill({ json: [
      { id: 1, product_id: baseProduct.id, color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 2 },
    ] });
    if (path === '/rest/v1/orders' || path === '/rest/v1/product_collections') return route.fulfill({ json: [] });
    if (path === '/rest/v1/shop_looks') return route.fulfill({ json: looks });
    if (path === '/rest/v1/shop_look_pins') return route.fulfill({ json: [] });
    if (path === '/rest/v1/rpc/set_admin_shop_look_published') {
      const body = request.postDataJSON() as { p_id: string; p_is_published: boolean };
      onPublish?.(body.p_id, body.p_is_published);
      return route.fulfill({ json: null });
    }
    return route.fulfill({ json: [] });
  });
}

test('homepage keeps the Shop the Look heading and fallback when no looks are published', async ({ page }) => {
  await blockExternal(page);
  await page.route(`${ORIGIN}/rest/v1/**`, (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Собери образ', level: 1 })).toBeVisible();
  await expect(page.locator('#shop-the-look')).toBeVisible();
});

test('unknown page URL falls back safely and catalog category stays in sync with URL and footer', async ({ page }) => {
  await blockExternal(page);
  const products = [
    { ...baseProduct, id: 'qa-girl', name: 'Платье для девочки', category_id: 'girls' },
    { ...baseProduct, id: 'qa-boy', name: 'Комплект для мальчика', category_id: 'boys' },
  ];
  await page.route(`${ORIGIN}/rest/v1/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/rest/v1/products') return route.fulfill({ json: products });
    if (path === '/rest/v1/product_variants') return route.fulfill({ json: [
      { id: 1, product_id: 'qa-girl', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 2 },
      { id: 2, product_id: 'qa-boy', color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 2 },
    ] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/?page=unknown');
  await expect(page.getByRole('heading', { name: 'Собери образ', level: 1 })).toBeVisible();
  await page.goto('/?page=catalog');
  await expect(page.getByRole('article', { name: /Товар: Платье для девочки/ })).toBeVisible();
  await page.locator('footer').getByRole('button', { name: 'Мальчикам' }).click();
  await expect(page).toHaveURL(/cat=boys/);
  await expect(page.getByRole('article', { name: /Товар: Комплект для мальчика/ })).toBeVisible();
  await expect(page.getByRole('article', { name: /Товар: Платье для девочки/ })).toHaveCount(0);
  await page.locator('aside').getByRole('button', { name: /Девочкам/ }).click();
  await expect(page).toHaveURL(/cat=girls/);
  await expect(page.getByRole('article', { name: /Товар: Платье для девочки/ })).toBeVisible();
});

test('direct product link back navigation, stock badge, review retry and product SEO metadata work', async ({ page }) => {
  await blockExternal(page);
  let reviewsFail = true;
  const product = { ...baseProduct, id: 'qa-stock', name: 'Платье SEO', images: ['/catalog/dress-amina.jpg'] };
  await page.route(`${ORIGIN}/rest/v1/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/rest/v1/products') return route.fulfill({ json: [product] });
    if (path === '/rest/v1/product_variants') return route.fulfill({ json: [
      { id: 1, product_id: product.id, color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 0 },
    ] });
    if (path === '/rest/v1/product_reviews' && reviewsFail) return route.fulfill({ status: 500, json: { message: 'fail' } });
    if (path === '/rest/v1/product_reviews') return route.fulfill({ json: [{
      id: 'r1', product_id: product.id, author: 'Малика', rating: 5, review_date: '2026-12-14', comment: 'Отлично', purchase_verified: true, status: 'approved',
    }] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/?product=qa-stock');
  await expect(page.getByRole('heading', { name: 'Платье SEO', level: 1 })).toBeVisible();
  await expect(page.getByText('Нет в наличии', { exact: true }).first()).toBeVisible();
  await expect(page).toHaveTitle('Платье SEO — AMINA KIDS');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://amina-kids.mnegmatov0211.workers.dev/?product=qa-stock');
  const jsonLd = await page.locator('#page-jsonld').evaluate((element) => element.textContent ?? '');
  expect(jsonLd).toContain('"@type":"Product"');
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page).toHaveURL(/page=catalog/);
  await page.goto('/?product=qa-stock');
  await page.getByRole('button', { name: /Отзывы \(0\)/ }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить отзывы.');
  reviewsFail = false;
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByText('Отлично', { exact: true })).toBeVisible();
});

test('checkout stepper blocks payment step until delivery data is filled', async ({ page }) => {
  await blockExternal(page);
  const product = { id: 'qa-checkout', name: 'Платье', category_id: 'girls', subcategory: 'Платья', price: 100, in_stock: true, images: ['/catalog/dress-amina.jpg'] };
  const cartItem = [{
    id: 'qa-checkout-Молочный-98', product: {
      id: 'qa-checkout', name: 'Платье', category: 'girls', subcategory: 'Платья', price: 100,
      rating: 0, reviewsCount: 0, colors: [{ name: 'Молочный', hex: '#F5EFE6' }], sizes: ['98'],
      images: ['/catalog/dress-amina.jpg'], description: '', composition: '', care: '',
      gender: 'girl', ageGroup: '2-5', inStock: true, variants: [{ color: 'Молочный', size: '98', stock: 2 }],
    },
    selectedColor: { name: 'Молочный', hex: '#F5EFE6' }, selectedSize: '98', quantity: 1,
  }];
  await page.addInitScript((item) => localStorage.setItem('amina_cart', JSON.stringify(item)), cartItem);
  await page.route(`${ORIGIN}/rest/v1/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/rest/v1/products') return route.fulfill({ json: [product] });
    if (path === '/rest/v1/product_variants') return route.fulfill({ json: [
      { id: 1, product_id: product.id, color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 2 },
    ] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/?page=checkout');
  await page.getByLabel('Имя и Фамилия *').fill('Тест Тестов');
  await page.getByLabel('Телефон *').fill('+992 900 00 00 00');
  await page.getByLabel('Email для чека *').fill('test@example.test');
  await page.getByRole('button', { name: 'Далее к доставке' }).click();
  await expect(page.getByRole('heading', { name: '2. Способ доставки' })).toBeVisible();
  await page.getByRole('button', { name: /Оплата/ }).click();
  await expect(page.getByRole('heading', { name: '2. Способ доставки' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Укажите город или населённый пункт доставки');
});

test('malformed stored cart does not crash the storefront', async ({ page }) => {
  await blockExternal(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('amina_cart', '[{"id":"broken"}]');
    localStorage.setItem('amina_wishlist', 'not-json');
  });
  await page.route(`${ORIGIN}/rest/v1/**`, (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Собери образ', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Корзина, товаров: 0/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('admin unpublishes an active look through the hardened RPC', async ({ page }) => {
  await blockExternal(page);
  const look = {
    id: 'look-active', title: 'Активный образ', subtitle: null, image_url: '/catalog/look-main.jpg',
    image_width: 1408, image_height: 768, is_published: true, is_active: true, sort_order: 0,
  };
  const calls: Array<{ p_id: string; p_is_published: boolean }> = [];
  await mockAdmin(page, [look], (id, published) => {
    calls.push({ p_id: id, p_is_published: published });
    look.is_published = published;
    if (!published) look.is_active = false;
  });
  await page.goto('/admin/looks');
  await page.locator('input[type="email"]').fill('admin@example.test');
  await page.locator('input[type="password"]').fill('pw');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toBeVisible();
  await page.goto('/admin/looks');
  await expect(page.getByRole('heading', { name: /^Образы/ })).toBeVisible();
  await page.getByRole('button', { name: 'Скрыть' }).click();
  await expect.poll(() => calls).toEqual([{ p_id: 'look-active', p_is_published: false }]);
  await expect(page.getByText('Образ скрыт с витрины.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Опубликовать' })).toBeVisible();
});

test('product cards use a labelled article with non-nested controls', async ({ page }) => {
  await blockExternal(page);
  await page.route(`${ORIGIN}/rest/v1/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/rest/v1/products') return route.fulfill({ json: [baseProduct] });
    if (path === '/rest/v1/product_variants') return route.fulfill({ json: [
      { id: 1, product_id: baseProduct.id, color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 2 },
    ] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/?page=catalog');
  const card = page.getByRole('article', { name: /Товар: Платье SEO/ });
  await expect(card).toBeVisible();
  await expect(card.locator('button button')).toHaveCount(0);
  const openButton = card.getByRole('button', { name: 'Открыть товар: Платье SEO' });
  await expect(openButton).toBeVisible();
  await expect(card.getByRole('img', { name: 'Платье SEO' })).toHaveAttribute('width', '900');
  await openButton.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Платье SEO', level: 1 })).toBeVisible();
});

test('owner can cancel or confirm removal and keep the former employee in the journal filter', async ({page}) => {
  await page.setViewportSize({width:320,height:800});
  await blockExternal(page);
  await mockAdmin(page, []);
  const employee = { user_id: 'qa-manager', display_name: 'А'.repeat(65), email: 'manager@example.test', role: 'manager' };
  let removals = 0;
  await page.route('**/rpc/list_staff', route => route.fulfill({ json: [
    {user_id:ADMIN_ID, display_name:'Владелец', role:'owner', email:adminUser.email},
    {...employee, removed_at: removals ? '2026-12-16' : null},
  ] }));
  await page.route('**/rpc/remove_staff', route => {
    expect(route.request().postDataJSON()).toEqual({ p_user: employee.user_id });
    removals++;
    return route.fulfill({ status:204 });
  });
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(adminUser.email);
  await page.getByLabel('Пароль').fill('pw');
  await page.getByRole('button',{name:'Войти'}).click();
  await page.waitForURL('**/admin');
  await page.goto('/admin/staff');
  const remove = page.getByRole('button',{name:'Удалить сотрудника'});
  await expect(remove).toHaveCount(1);
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBe(320);
  await remove.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button',{name:'Отмена'})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(removals).toBe(0);
  await remove.click();
  await dialog.getByRole('button',{name:'Удалить',exact:true}).click();
  await expect(page.getByText('Сотрудник удалён. Доступ закрыт.')).toBeVisible();
  await expect(remove).toHaveCount(0);
  await expect(page.locator('option[value="qa-manager"]')).toContainText('удалён');
  expect(removals).toBe(1);
});
