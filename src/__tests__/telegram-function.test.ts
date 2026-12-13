import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationHandler } from '../../supabase/functions/send-order-telegram/handler.ts';

const payload = {
  orderId: '11111111-1111-4111-8111-111111111111',
  fullName: '<b>QA & test</b>', phone: '+992000000000', city: 'Худжанд',
  deliveryMethod: 'showroom', paymentMethod: 'cash', totalAmount: 100,
  items: [{ name: 'QA', color: 'QA', size: '98', quantity: 1, price: 100 }],
};
const request = (secret?: string, data: unknown = payload) => new Request('https://example.test/notify', {
  method: 'POST', headers: { 'content-type': 'application/json', ...(secret ? { 'x-amina-notification-secret': secret } : {}) },
  body: JSON.stringify(data),
});

describe('Telegram server-only notification', () => {
  it('rejects missing/wrong authentication before accessing Telegram', async () => {
    let calls = 0;
    const handler = createNotificationHandler({
      secret: 'test-secret', botToken: 'test-token', chatId: 'test-chat',
      fetch: async () => { calls++; return Response.json({ ok: true }); },
    });
    assert.equal((await handler(request())).status, 401);
    assert.equal((await handler(request('wrong-secret'))).status, 401);
    assert.equal((await handler(request('test-secret', {}))).status, 400);
    assert.equal(calls, 0);
  });
  it('sends authenticated plain text and returns only the delivery receipt', async () => {
    let sent: Record<string, unknown> | undefined;
    const handler = createNotificationHandler({
      secret: 'test-secret', botToken: 'test-token', chatId: 'test-chat',
      fetch: async (_input, options) => {
        sent = JSON.parse(String(options?.body));
        return Response.json({ ok: true, result: { message_id: 7, chat: { id: 'private-test' }, text: 'private-test' } });
      },
    });
    const response = await handler(request('test-secret'));
    assert.equal(response.status, 200);
    assert.equal(sent?.parse_mode, undefined);
    assert.match(String(sent?.text), /Самовывоз — Худжанд/);
    assert.match(String(sent?.text), /<b>QA & test<\/b>/);
    assert.deepEqual(await response.json(), { success: true, result: { ok: true, result: { message_id: 7 } } });
  });
  it('keeps explicit rate-limit rejections and never reports malformed success as delivered', async () => {
    const handler = createNotificationHandler({
      secret: 'test-secret', botToken: 'test-token', chatId: 'test-chat',
      fetch: async () => Response.json({ ok: false, error_code: 429, parameters: { retry_after: 3 } }, { status: 429 }),
    });
    assert.deepEqual(await (await handler(request('test-secret'))).json(), {
      success: false, result: { ok: false, error_code: 429, parameters: { retry_after: 3 } },
    });
    const malformed = createNotificationHandler({
      secret: 'test-secret', botToken: 'test-token', chatId: 'test-chat', fetch: async () => Response.json({}),
    });
    assert.equal((await malformed(request('test-secret'))).status, 502);
  });
});
