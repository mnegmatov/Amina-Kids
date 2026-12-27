import { test, expect } from '@playwright/test';

test('private tracking uses a fragment, refreshes and removes expired details', async ({page}) => {
  const token = '11111111-2222-4333-8444-555555555555';
  let expired = false;
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== 'http://127.0.0.1:4173') return route.abort();
    expect(req.url()).not.toContain(token);
    if (url.pathname === '/rest/v1/rpc/track_purchase') {
      expect(req.postDataJSON()).toEqual({p_token: token});
      return route.fulfill({ json: expired ? null : {
        number: '12345678', status: 'packing', method: 'showroom', total: 130,
        created: '2026-03-01T10:00:00Z', items: [{name:'Жакет',color:'Синий',size:'98',quantity:1,total:130}],
      }});
    }
    return route.continue();
  });
  await page.goto('/track#' + token);
  await expect(page.locator('[aria-current=step]')).toHaveText(/Собирается/);
  await expect(page.getByText('Жакет')).toBeVisible();
  await expect(page.getByText('Передан курьеру')).toHaveCount(0);
  expired = true;
  await page.getByText('Обновить статус').click();
  await expect(page.getByText(/Ссылка недействительна/)).toBeVisible();
  await expect(page.getByText('Жакет')).toHaveCount(0);
});
