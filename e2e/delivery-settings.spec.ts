import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';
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

async function blockExternal(page: Page) {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port === '4173') {
      return route.fallback();
    }
    return route.abort('blockedbyclient');
  });
}

test('admin manages delivery settings & zones and storefront calculates dynamic city fees', async ({ page }) => {
  await blockExternal(page);

  let settings = {
    id: 1,
    free_shipping_enabled: true,
    free_shipping_threshold: 500,
    default_courier_fee: 35,
    default_pickup_fee: 25,
    showroom_enabled: true,
    showroom_city: 'Худжанд',
  };

  let zones = [
    {
      id: 'zone-kh',
      name: 'Худжанд',
      city_aliases: ['худжанд', 'khujand'],
      courier_fee: 20,
      pickup_fee: 15,
      free_shipping_threshold: null,
      estimated_days: 'В день заказа · 2–4 ч',
      is_active: true,
      sort_order: 10,
    },
    {
      id: 'zone-ds',
      name: 'Душанбе',
      city_aliases: ['душанбе'],
      courier_fee: 40,
      pickup_fee: 30,
      free_shipping_threshold: null,
      estimated_days: '1–2 дня',
      is_active: true,
      sort_order: 20,
    },
  ];

  const product = {
    id: 'qa-del-dress',
    name: 'Платье для доставки',
    category_id: 'girls',
    subcategory: 'Платья',
    price: 260,
    in_stock: true,
    show_on_home: true,
    show_in_catalog: true,
    archived_at: null,
    images: ['/catalog/dress-amina.jpg'],
  };

  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (!path.startsWith('/auth/') && !path.startsWith('/rest/v1/')) return route.continue();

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
    if (path === '/rest/v1/admin_users') return route.fulfill({ json: [{ user_id: ADMIN_ID }] });
    if (path === '/rest/v1/products') return route.fulfill({ json: [product] });
    if (path === '/rest/v1/product_variants') {
      return route.fulfill({
        json: [{ id: 1, product_id: product.id, color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 5 }],
      });
    }
    if (path === '/rest/v1/delivery_settings') {
      if (req.method() === 'POST' || req.method() === 'PATCH') {
        settings = { ...settings, ...(req.postDataJSON() as typeof settings) };
        return route.fulfill({ json: settings });
      }
      return route.fulfill({ json: settings });
    }
    if (path === '/rest/v1/delivery_zones') {
      if (req.method() === 'POST') {
        const body = req.postDataJSON() as Record<string, unknown>;
        const created = { id: 'zone-new', ...body } as typeof zones[number];
        zones = [...zones, created];
        return route.fulfill({ status: 201, json: created });
      }
      return route.fulfill({ json: zones });
    }
    return route.fulfill({ json: [] });
  });

  // 1. Admin edits free shipping threshold and adds a new city zone.
  await page.goto('/admin/delivery');
  await page.locator('input[type="email"]').fill('admin@example.test');
  await page.locator('input[type="password"]').fill('pw');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toBeVisible();
  await page.goto('/admin/delivery');
  await expect(page.getByRole('heading', { name: 'Доставка и тарифы' })).toBeVisible();

  await page.getByLabel('Порог бесплатной (с.)').fill('600');
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await expect(page.getByText('Настройки сохранены')).toBeVisible();
  expect(settings.free_shipping_threshold).toBe(600);

  await page.getByRole('button', { name: 'Добавить город' }).click();
  await page.getByLabel('Название города или региона *').fill('Истаравшан');
  await page.getByLabel('Курьер (с.) *').fill('30');
  await page.getByLabel('Пункт выдачи (с.) *').fill('20');
  await page.getByRole('button', { name: 'Добавить зону' }).click();
  await expect(page.getByText('Новая зона доставки добавлена.')).toBeVisible();
  expect(zones.some((z) => z.name === 'Истаравшан')).toBe(true);

  // 2. Storefront checkout reflects dynamic thresholds & per-city prices.
  await page.addInitScript((item) => localStorage.setItem('amina_cart', JSON.stringify(item)), [
    {
      id: 'qa-del-dress-Молочный-98',
      product: {
        id: 'qa-del-dress',
        name: 'Платье для доставки',
        category: 'girls',
        subcategory: 'Платья',
        price: 260,
        rating: 0,
        reviewsCount: 0,
        colors: [{ name: 'Молочный', hex: '#F5EFE6' }],
        sizes: ['98'],
        images: ['/catalog/dress-amina.jpg'],
        description: '',
        composition: '',
        care: '',
        gender: 'girl',
        ageGroup: '2-5',
        inStock: true,
        variants: [{ color: 'Молочный', size: '98', stock: 5 }],
      },
      selectedColor: { name: 'Молочный', hex: '#F5EFE6' },
      selectedSize: '98',
      quantity: 1,
    },
  ]);

  await page.goto('/?page=checkout');
  await page.getByLabel('Имя и Фамилия *').fill('Амина Тест');
  await page.getByLabel('Телефон *').fill('+992 900 12 34 56');
  await page.getByLabel('Email для чека *').fill('amina@example.test');
  await page.getByRole('button', { name: 'Далее к доставке' }).click();

  // Khujand chip -> 20 somoni (total 280)
  await page.getByRole('button', { name: /Худжанд · 20 с\./ }).click();
  await expect(page.getByText('280 сомони').filter({ visible: true }).first()).toBeVisible();

  // Dushanbe chip -> 40 somoni (total 300)
  await page.getByRole('button', { name: /Душанбе · 40 с\./ }).click();
  await expect(page.getByText('300 сомони').filter({ visible: true }).first()).toBeVisible();

  // New Istaravshan zone added from admin -> 30 somoni (total 290)
  await page.getByRole('button', { name: /Истаравшан · 30 с\./ }).click();
  await expect(page.getByText('290 сомони').filter({ visible: true }).first()).toBeVisible();

  // Showroom -> Free (total 260)
  await page.getByText(/Самовывоз из магазина/).click();
  await expect(page.getByText('260 сомони').filter({ visible: true }).first()).toBeVisible();
});
