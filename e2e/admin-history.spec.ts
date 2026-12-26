import { expect, test } from '@playwright/test';

test('admin can filter completed sales and read old and new product values', async ({ page }) => {
  const adminUser = {
    id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated',
    email: 'admin@example.test', app_metadata: { provider: 'email' }, user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (url.pathname === '/auth/v1/token') return route.fulfill({ json: {
      access_token: 'local-test-access-token', token_type: 'bearer', expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'local-test-refresh-token', user: adminUser,
    } });
    if (url.pathname === '/auth/v1/user') return route.fulfill({ json: adminUser });
    if (url.pathname === '/rest/v1/rpc/get_staff_session') return route.fulfill({ json: { role: 'owner', display_name: 'QA', allowed: true, can_manage_staff: true } });
    if (url.pathname === '/rest/v1/rpc/get_admin_sales_history') {
      const input = request.postDataJSON();
      const sale = input.p_product === 'Жакет' && input.p_color === 'Синий' && input.p_size === '98';
      return route.fulfill({ json: {
        orderedTotal: 260, completedCount: Number(sale), revenue: sale ? 119.5 : 0,
        averageOrder: sale ? 119.5 : 0, quantity: sale ? 2 : 0, itemsTotal: sale ? 100 : 0,
        popular: [], promos: [],
        sales: sale ? [{
          id: 'order-history-1', created_at: '2026-12-12T12:00:00Z', total_amount: 119.5, promo_code: 'SALE',
          items: [{ product_id: 'history-qa', product_name: 'Жакет из заказа', color_name: 'Синий', size: '98', quantity: 2, unit_price: 50 }],
        }] : [],
      } });
    }
    if (url.pathname === '/rest/v1/products') return route.fulfill({ json: [{
      id: 'history-qa', name: 'Пальто', category_id: 'girls', subcategory: 'Пальто', price: 220,
      in_stock: true, images: [], archived_at: null,
    }] });
    if (url.pathname === '/rest/v1/product_change_log') {
      expect(url.searchParams.get('product_id')).toBe('eq.history-qa');
      return route.fulfill({ json: [{
        id: 1, actor_id: adminUser.id, happened_at: '2026-12-12T12:00:00Z',
        entity: 'product', operation: 'update', before_values: { price: 200 }, after_values: { price: 220 },
      }] });
    }
    if (url.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
    return route.continue();
  });
  await page.goto('/admin/orders');
  await page.locator('input[type="email"]').fill(adminUser.email);
  await page.locator('input[type="password"]').fill('local-test-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Кабинет бутика' })).toBeVisible();

  await page.goto('/admin/orders?tab=sales');
  await page.getByLabel('Дата заказа с').fill('2026-12-01');
  await page.getByLabel('Дата заказа по').fill('2026-12-31');
  await page.getByLabel('Название или ID товара').fill('Жакет');
  await page.getByLabel('Цвет', { exact: true }).fill('Синий');
  await page.getByLabel('Размер', { exact: true }).fill('98');
  await page.getByRole('button', { name: 'Показать продажи' }).click();
  await expect(page.getByText('Жакет из заказа · Синий · 98', { exact: false })).toBeVisible();
  await expect(page.getByText('Промокод SALE')).toBeVisible();
  await expect(page.getByText('119,5 с.', { exact: true }).first()).toBeVisible();

  await page.goto('/admin/products');
  await page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await page.getByText('История изменений', { exact: true }).click();
  await page.getByText('Изменение · Товар').click();
  await expect(page.getByText('Администратор · ' + adminUser.id)).toBeVisible();
  await expect(page.getByText('200', { exact: true })).toBeVisible();
  await expect(page.getByText('220', { exact: true })).toBeVisible();
});
