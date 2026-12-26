import { test } from 'node:test';
import assert from 'node:assert/strict';
import { staffHandler } from '../../supabase/functions/staff-management/handler.ts';

const origin = 'https://store.example.test';
const send = (body: object, url = origin) => new Request('https://api.example.test/staff-management', {
  method: 'POST', headers: { origin: url, authorization: 'Bearer supplied-session' },
  body: JSON.stringify(body),
});

test('staff endpoint denies the wrong origin, non-owner and AAL1 before Auth Admin calls', async () => {
  const calls: string[] = [];
  const handler = staffHandler({
    url: 'https://api.example.test', adminKey: 'server-only', publicKey: 'public', origins: [origin],
    fetch: async (target) => {
      const path = new URL(String(target)).pathname;
      calls.push(path);
      return path === '/auth/v1/user' ? Response.json({ id: 'manager' }) : Response.json({}, { status: 403 });
    },
  });
  assert.equal((await handler(send({ action: 'create' }, 'https://other.example.test'))).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await handler(send({ action: 'create' }))).status, 403);
  assert.deepEqual(calls, ['/auth/v1/user', '/rest/v1/rpc/list_staff']);
});

test('staff endpoint returns only the audited recovery link to the owner', async () => {
  const calls: string[] = [];
  const upstreams = [
    { id: 'owner' }, [{ user_id: 'seller', role: 'seller', email: 'seller@example.test', blocked_at: null }],
    { email: 'seller@example.test' }, { id: 'seller', hashed_token: 'one-use', email_otp: 'private' }, {},
  ];
  const handler = staffHandler({
    url: 'https://api.example.test', adminKey: 'server-only', publicKey: 'public', origins: [origin],
    fetch: async (target) => {
      calls.push(new URL(String(target)).pathname);
      return Response.json(upstreams.shift());
    },
  });
  const result = await handler(send({ action: 'password_link', id: 'seller' }));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await result.json(), { link: origin + '/admin/password#token_hash=one-use' });
  assert.equal(calls.at(-1), '/rest/v1/rpc/record_staff_password_link');
});

test('new identity uses a random Auth password within the provider limit', async () => {
  const calls = [
    { id: 'owner' }, [], { id: 'new-user' }, {}, { email: 'new@example.test' },
    { id: 'new-user', hashed_token: 'one-use' }, {},
  ];
  const handler = staffHandler({
    url: 'https://api.example.test', adminKey: 'server-only', publicKey: 'public', origins: [origin],
    fetch: async (target, init) => {
      if (new URL(String(target)).pathname === '/auth/v1/admin/users' && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body));
        assert.equal(payload.email, 'new@example.test');
        assert.equal(payload.email_confirm, false);
        assert.ok(payload.password.length >= 32 && Buffer.byteLength(payload.password) <= 72);
      }
      return Response.json(calls.shift());
    },
  });
  const result = await handler(send({ action: 'create', email: 'new@example.test', name: 'New', role: 'manager' }));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { link: origin + '/admin/password#token_hash=one-use' });
});
