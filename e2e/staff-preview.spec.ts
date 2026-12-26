import { createHmac, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

const preview = 'https://nhmdwnhykufumesmfqpv.supabase.co';
const enabled = process.env.REAL_STAFF_E2E === '1';
const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_KEY ?? '';
const ownerEmail = process.env.QA_STAFF_OWNER_EMAIL ?? '';
const ownerPassword = process.env.QA_STAFF_OWNER_PASSWORD ?? '';
const cleanupFile = process.env.QA_STAFF_CLEANUP_FILE ?? '';
if (enabled && (process.env.VITE_SUPABASE_URL !== preview || !publicKey || !serviceKey ||
    !/^qa-staff-owner-[a-f0-9]+@example\.test$/.test(ownerEmail) || !ownerPassword || !cleanupFile)) {
  throw new Error('Staff E2E requires the isolated Amina Kids Preview and a disposable owner.');
}

test.skip(!enabled, 'Explicit opt-in required for writes to Supabase Preview');
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.setTimeout(150_000);

function token(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = secret.replace(/=+$/, '').split('').map((character) => alphabet.indexOf(character).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
function client(key: string) {
  return createClient(preview, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function enroll(page: Page) {
  await page.getByRole('button', { name: 'Подключить приложение' }).click();
  const secret = (await page.getByText('Добавьте ключ', { exact: false }).locator('code').textContent())!;
  await page.getByLabel('Код из приложения').fill(token(secret));
  await page.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  return secret;
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto('/admin/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
}
async function sessionFor(page: Page) {
  const session = await page.evaluate(() => JSON.parse(localStorage.getItem('sb-nhmdwnhykufumesmfqpv-auth-token') ?? 'null'));
  if (!session?.access_token) throw new Error('Preview session was not available');
  const db = client(publicKey);
  const { error } = await db.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw new Error('Preview session restoration failed');
  return db;
}

test('preview owner provisions employees and authenticated permissions and audit hold', async ({ browser, page }) => {
  page.setDefaultTimeout(12_000);
  const suffix = Date.now().toString(36);
  const admin = client(serviceKey);
  const product = 'qa-staff-' + suffix;
  const order = randomUUID();
  appendFileSync(cleanupFile, JSON.stringify({ product, order }) + '\n');

  await signIn(page, ownerEmail, ownerPassword);
  await page.waitForURL(/\/admin\/?$/);
  await enroll(page);
  await expect(page.getByText('Двухэтапный вход подключён.')).toBeVisible();
  await page.goto('/admin/staff');
  await expect(page.getByRole('heading', { name: 'Новый сотрудник' })).toBeVisible();

  async function createStaff(role: 'manager' | 'seller', name: string) {
    const email = 'qa-staff-' + role + '-' + suffix + '@example.test';
    const password = 'QA-only-' + randomUUID() + 'Aa1!';
    appendFileSync(cleanupFile, JSON.stringify({ email }) + '\n');
    await page.getByLabel('Имя', { exact: true }).fill(name);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Роль', { exact: true }).selectOption(role);
    await page.getByRole('button', { name: 'Создать аккаунт' }).click();
    const link = await page.getByLabel('Одноразовая ссылка', { exact: true }).inputValue();
    if (!link.startsWith('http://127.0.0.1:4173/admin/password#')) throw new Error('Invalid preview link origin');
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const employee = await context.newPage();
    employee.setDefaultTimeout(12_000);
    let requests = 0;
    context.on('request', request => {
      if (request.method() === 'POST' && request.url() === preview + '/auth/v1/verify') requests++;
    });
    await employee.goto(link.split('#')[0]);
    await expect(employee.getByText(/Откройте последнюю ссылку/)).toBeVisible();
    await employee.goto('about:blank');
    await employee.goto(link);
    expect(requests).toBe(0);
    await employee.getByLabel('Новый пароль', { exact: true }).fill(password);
    await employee.getByLabel('Повторите пароль').fill(password);
    await employee.getByRole('button', { name: 'Сохранить пароль' }).click();
    await expect(employee.getByText('Пароль сохранён.', { exact: false })).toBeVisible();
    await employee.goto('about:blank');
    await employee.goto(link);
    await expect(employee.getByText(/Пароль сохранён/)).toBeVisible();
    expect(requests).toBe(1);
    await signIn(employee, email, password);
    await employee.waitForURL(role === 'manager' ? /\/admin\/?$/ : /\/admin\/orders$/);
    await expect(employee.getByText('Двухэтапный вход', { exact: true })).toHaveCount(0);
    await expect(employee.getByRole('button', { name: 'Подключить приложение' })).toHaveCount(0);
    const db = await sessionFor(employee);
    const self = await db.rpc('get_staff_session');
    expect(self.data).toMatchObject({ role, allowed: true, display_name: name });
    return { employee, db, email, password, context };
  }

  const manager = await createStaff('manager', 'QA Manager');
  if (process.env.QA_PASSWORD_LOGIN_ONLY === '1') {
    const seller = await createStaff('seller', 'QA Seller');
    for (const employee of [manager, seller]) {
      expect((await employee.db.rpc('list_staff')).error?.code).toBe('42501');
      await employee.context.close();
    }
    return;
  }
  if (process.env.QA_STAFF_REMOVAL_ONLY === '1') {
    const id = (await manager.db.auth.getUser()).data.user!.id;
    const owner = await sessionFor(page);
    const card = page.getByRole('article').filter({ hasText: manager.email });
    await card.getByRole('button', { name: 'Удалить сотрудника' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect(card).toHaveCount(0);
    const session = await manager.db.rpc('get_staff_session');
    expect(session.error).toBeNull();
    expect(session.data).toBeNull();
    expect((await manager.db.rpc('delete_admin_product', { p_id: product })).error?.code).toBe('42501');
    expect((await owner.rpc('get_staff_journal', { p_operation: 'delete' })).data).toEqual(expect.arrayContaining([
      expect.objectContaining({ entity: 'staff', record_id: id, before_values: expect.objectContaining({display_name: 'QA Manager'}) }),
    ]));
    expect((await admin.auth.admin.getUserById(id)).data.user?.id).toBe(id);
    await page.getByLabel('Имя', { exact: true }).fill('QA Restored');
    await page.getByLabel('Email', { exact: true }).fill(manager.email.toUpperCase());
    await page.getByLabel('Роль', { exact: true }).selectOption('seller');
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Восстановить доступ' }).click();
    await expect(card).toContainText('QA Restored');
    await expect(card).toContainText('Продавец');
    const oldSession = await manager.db.rpc('get_staff_session');
    expect(oldSession.data).toMatchObject({ allowed: false, role: 'seller' });
    expect((await admin.auth.admin.getUserById(id)).data.user?.id).toBe(id);
    await card.getByRole('button', { name: 'Сброс пароля' }).click();
    await expect(page.getByLabel('Одноразовая ссылка', { exact: true })).toBeVisible();
    await manager.context.close();
    return;
  }
  const seller = await createStaff('seller', 'QA Seller');
  const owner = await sessionFor(page);

  expect((await manager.db.rpc('list_staff')).error?.code).toBe('42501');
  expect((await seller.db.rpc('update_staff', {
    p_user: (await seller.db.auth.getUser()).data.user!.id, p_name: 'Escalate', p_role: 'manager', p_blocked: false,
  })).error?.code).toBe('42501');
  expect((await seller.db.rpc('delete_admin_product', { p_id: product })).error?.code).toBe('42501');

  const saved = await manager.db.rpc('save_admin_product_placement', {
    p_id: product, p_product: {
      name: 'Staff Preview Product', category_id: 'girls', subcategory: 'Платья', price: 99, images: [],
      show_in_catalog: true, gender: 'girl', age_group: '2-5', rating: 0, reviews_count: 0, is_new: false, is_hit: false,
    },
    p_variants: [{ color_name: 'Молочный', color_hex: '#F5EFE6', size: '98', stock_quantity: 5 }],
    p_expected_variants: [], p_create: true,
  });
  expect(saved.error?.code).toBeUndefined();
  const file = 'staff-qa/' + suffix + '.png';
  appendFileSync(cleanupFile, JSON.stringify({ file }) + '\n');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jO/QAAAAASUVORK5CYII=', 'base64');
  expect((await seller.db.storage.from('product-images').upload(file, png, { contentType: 'image/png' })).error).toBeTruthy();
  expect((await manager.db.storage.from('product-images').upload(file, png, { contentType: 'image/png' })).error).toBeNull();

  const added = await admin.from('orders').insert({
    id: order, full_name: 'QA Staff Buyer', phone: '+992900000003', city: 'Худжанд',
    delivery_method: 'courier', payment_method: 'cash', subtotal: 99, discount_amount: 0,
    delivery_amount: 0, total_amount: 99, status: 'pending',
  });
  expect(added.error?.code).toBeUndefined();
  expect((await seller.db.from('orders').update({ full_name: 'Restricted test' }).eq('id', order)).error?.code).toBe('42501');
  expect((await seller.db.from('orders').update({ status: 'confirmed' }).eq('id', order).select('status').single()).data?.status).toBe('confirmed');
  expect((await seller.db.from('product_change_log').update({ actor_name: 'Restricted test' }).eq('product_id', product)).error?.code).toBe('42501');
  expect((await owner.rpc('get_staff_journal', { p_order: order, p_operation: 'update' })).data).toEqual(expect.arrayContaining([
    expect.objectContaining({ actor_name: 'QA Seller', before_values: { status: 'pending' }, after_values: { status: 'confirmed' } }),
  ]));

  const sellerCard = page.getByRole('article').filter({ hasText: seller.email });
  await sellerCard.getByRole('button', { name: 'Заблокировать', exact: true }).click();
  await page.getByRole('group', { name: 'Подтверждение изменения доступа' }).getByRole('button', { name: 'Подтвердить' }).click();
  await expect(sellerCard).toContainText('Доступ заблокирован');
  expect((await seller.db.rpc('get_staff_session')).data).toBeNull();
  expect((await seller.db.from('orders').select('id').eq('id', order)).data).toEqual([]);
  expect((await owner.rpc('get_staff_journal', { p_order: order, p_operation: 'update' })).data?.[0]?.actor_name).toBe('QA Seller');

  // Preserve reset coverage for employees who already have a verified factor.
  const enrolled = await manager.db.auth.mfa.enroll({ factorType: 'totp' });
  if (!enrolled.data) throw new Error('Preview enrollment failed');
  const secret = enrolled.data.totp.secret;
  const verified = await manager.db.auth.mfa.challengeAndVerify({ factorId: enrolled.data.id, code: token(secret) });
  expect(verified.error).toBeNull();
  await page.getByRole('article').filter({ hasText: manager.email }).getByRole('button', { name: 'Сброс пароля' }).click();
  const recovery = await page.getByLabel('Одноразовая ссылка', { exact: true }).inputValue();
  const recoveryContext = await browser.newContext();
  const change = await recoveryContext.newPage();
  let verifies = 0;
  change.on('request', request => {
    if (request.method() === 'POST' && request.url() === preview + '/auth/v1/verify') verifies++;
  });
  await change.goto(recovery);
  const replacement = 'QA-reset-' + randomUUID();
  await change.getByLabel('Новый пароль', { exact: true }).fill(replacement);
  await change.getByLabel('Повторите пароль').fill(replacement);
  await change.getByRole('button', { name: 'Сохранить пароль' }).click();
  await expect(change.getByLabel('Код из приложения')).toBeVisible();
  await new Promise((resolve) => setTimeout(resolve, 30_000 - (Date.now() % 30_000) + 600));
  await change.getByLabel('Код из приложения').fill(token(secret));
  await change.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await change.getByLabel('Новый пароль', { exact: true }).fill(manager.password);
  await change.getByLabel('Повторите пароль').fill(manager.password);
  await change.getByRole('button', { name: 'Сохранить пароль' }).click();
  await expect(change.getByRole('alert')).toContainText('Этот пароль уже установлен');
  await change.getByLabel('Новый пароль', { exact: true }).fill(replacement);
  await change.getByLabel('Повторите пароль').fill(replacement);
  await change.getByRole('button', { name: 'Сохранить пароль' }).click();
  await expect(change.getByText('Пароль сохранён.', { exact: false })).toBeVisible();
  expect(verifies).toBe(1);
  const verify = client(publicKey);
  expect((await verify.auth.signInWithPassword({ email: manager.email, password: manager.password })).error).toBeTruthy();
  expect((await verify.auth.signInWithPassword({ email: manager.email, password: replacement })).error).toBeNull();
  await recoveryContext.close();
  await manager.context.close();
  await seller.context.close();
});
