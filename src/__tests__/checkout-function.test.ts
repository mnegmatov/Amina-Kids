import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import worker from '../../cloudflare/worker.mjs';

import createOrderHandler from '../../netlify/functions/create-order.mjs';

const config = {
  TURNSTILE_SECRET: 'test-secret',
  TURNSTILE_HOSTNAMES: 'aminakids.netlify.app',
  SUPABASE_URL: 'https://test-project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  ORDER_RATE_LIMIT_SECRET: 'test-rate-limit-secret',
};

function setConfig() {
  const previous = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

function request(body: unknown, init: RequestInit = {}) {
  return new Request('https://aminakids.netlify.app/api/create-order', {
    method: 'POST',
    headers: {
      origin: 'https://aminakids.netlify.app',
      host: 'aminakids.netlify.app',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    ...init,
  });
}

describe('Netlify secure checkout boundary', () => {
  it('removes upstream diagnostics and preserves only valid revised totals', async () => {
    const restore = setConfig();
    const oldFetch = globalThis.fetch;
    let body: Record<string, unknown> = {
      code: '23505', message: 'private-test-error', details: 'private-test-details', hint: 'private-test-hint',
    };
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes('siteverify')) return Response.json({ success: true, hostname: 'aminakids.netlify.app', action: 'create_order' });
      if (url.endsWith('/consume_order_rate_limit')) return Response.json(true);
      return Response.json(body, { status: 400 });
    };
    try {
      const send = () => createOrderHandler(request({ turnstile_token: 'test-token' }), { ip: '192.0.2.1' });
      const failed = await send();
      assert.equal(failed.status, 503);
      assert.doesNotMatch(await failed.text(), /private-test|23505/);
      const totals = { subtotal: 100, discountAmount: 10, deliveryAmount: 0, totalAmount: 90 };
      body = { code: 'AM001', hint: 'private-test', details: JSON.stringify({ ...totals, debug: 'private-test' }) };
      const revised = await send();
      assert.equal(revised.status, 409);
      const response = await revised.json();
      assert.deepEqual(response, { error: { code: 'AM001', details: JSON.stringify(totals) } });
    } finally {
      globalThis.fetch = oldFetch;
      restore();
    }
  });

  it('restricts store pickup to Khujand', async () => {
    const response = await createOrderHandler(request({
      turnstile_token: 'test-token',
      p_delivery_method: 'showroom',
      p_city: 'Душанбе',
    }), { ip: '192.0.2.1' });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /в Худжанде/);
  });

  it('rejects non-POST and cross-origin requests before any upstream call', async () => {
    const get = await createOrderHandler(new Request('https://aminakids.netlify.app/api/create-order'), { ip: '192.0.2.1' });
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(get.headers.get('x-frame-options'), 'DENY');
    assert.equal(get.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(get.headers.get('permissions-policy') ?? '', /camera=\(\)/);
    assert.match(get.headers.get('strict-transport-security') ?? '', /includeSubDomains/);
    assert.match(get.headers.get('content-security-policy') ?? '', /default-src 'none'/);
    const crossOrigin = await createOrderHandler(request({ turnstile_token: 'x' }, {
      headers: { origin: 'https://attacker.example', host: 'aminakids.netlify.app', 'content-type': 'application/json' },
    }), { ip: '192.0.2.1' });
    assert.equal(crossOrigin.status, 403);
  });

  it('requires a valid Turnstile token and stops before calling Supabase on failure', async () => {
    const restore = setConfig();
    const oldFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return Response.json({ success: false, hostname: 'aminakids.netlify.app', action: 'create_order' });
    };
    try {
      const response = await createOrderHandler(request({ turnstile_token: 'invalid' }), { ip: '192.0.2.2' });
      assert.equal(response.status, 403);
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = oldFetch;
      restore();
    }
  });

  it('rate limits before creating an order and never accepts a client supplied total as authority', async () => {
    const restore = setConfig();
    const oldFetch = globalThis.fetch;
    const calls: Array<{ url: string; body: string; headers: Headers }> = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, body: String(init?.body ?? ''), headers: new Headers(init?.headers) });
      if (url.includes('siteverify')) return Response.json({ success: true, hostname: 'aminakids.netlify.app', action: 'create_order' });
      if (url.endsWith('/consume_order_rate_limit')) return Response.json(false);
      throw new Error('Checkout RPC must not run after rate limit');
    };
    try {
      const response = await createOrderHandler(request({ turnstile_token: 'valid', p_expected_total: 1 }), { ip: '192.0.2.3' });
      assert.equal(response.status, 429);
      assert.equal(calls.length, 2);
      assert.ok(calls[1].url.endsWith('/consume_order_rate_limit'));
    } finally {
      globalThis.fetch = oldFetch;
      restore();
    }
  });

  it('passes validated order payload only through the server role and private RPC', async () => {
    const restore = setConfig();
    const oldFetch = globalThis.fetch;
    const calls: Array<{ url: string; body: string; headers: Headers }> = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, body: String(init?.body ?? ''), headers: new Headers(init?.headers) });
      if (url.includes('siteverify')) return Response.json({ success: true, hostname: 'aminakids.netlify.app', action: 'create_order' });
      if (url.endsWith('/consume_order_rate_limit')) return Response.json(true);
      if (url.endsWith('/issue_tracking_link')) return Response.json('12345678-2222-4444-8444-111111111111');
      return Response.json([{ order_id: '11111111-1111-4111-8111-111111111111', subtotal: 100, discount_amount: 0, delivery_amount: 0, total_amount: 100 }]);
    };
    try {
      const payload = {
        turnstile_token: 'single-use-token', p_request_id: '2b4a1f3a-53d0-4bca-9b52-03872a9a1271',
        p_expected_total: 100, p_privacy_policy_version: null, p_items: [],
        p_delivery_method: 'showroom', p_city: 'Худжанд',
      };
      const response = await createOrderHandler(request(payload), { ip: '192.0.2.4' });
      assert.equal(response.status, 200);
      assert.equal(calls.length, 4);
      assert.deepEqual(JSON.parse(calls[3].body), {p_request: payload.p_request_id, p_order:'11111111-1111-4111-8111-111111111111'});
      assert.equal((await response.clone().json()).data[0].tracking_token, '12345678-2222-4444-8444-111111111111');
      const orderCall = calls[2];
      assert.ok(orderCall.url.endsWith('/rest/v1/rpc/create_order_secure'));
      assert.equal(orderCall.headers.get('authorization'), 'Bearer test-service-role-key');
      assert.equal(JSON.parse(orderCall.body).turnstile_token, undefined);
      assert.equal(JSON.parse(orderCall.body).p_city, 'Худжанд');
      assert.equal((await response.json()).data[0].order_id, '11111111-1111-4111-8111-111111111111');
    } finally {
      globalThis.fetch = oldFetch;
      restore();
    }
  });

  it('accepts only the explicit order RPC fields and rejects malformed payload values', async () => {
    const restore = setConfig();
    const oldFetch = globalThis.fetch;
    const calls: Array<{ body: string }> = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('siteverify')) return Response.json({ success: true, hostname: 'aminakids.netlify.app', action: 'create_order' });
      if (url.endsWith('/consume_order_rate_limit')) return Response.json(true);
      calls.push({ body: String(init?.body ?? '') });
      return Response.json([{ order_id: 'test-order-id' }]);
    };
    try {
      const response = await createOrderHandler(request({
        turnstile_token: 'valid', p_promo_code: 'TEST', extra_key: 'must-not-forward',
        p_items: 'not-an-array',
      }), { ip: '192.0.2.5' });
      assert.equal(response.status, 400);
      assert.equal(calls.length, 0);

      const valid = await createOrderHandler(request({
        turnstile_token: 'valid', p_promo_code: 'TEST', extra_key: 'must-not-forward',
      }), { ip: '192.0.2.5' });
      assert.equal(valid.status, 200);
      assert.deepEqual(JSON.parse(calls[0].body), { p_promo_code: 'TEST' });
    } finally {
      globalThis.fetch = oldFetch;
      restore();
    }
  });
});

describe('Cloudflare Workers checkout boundary', () => {
  it('reserves the API namespace even for browser navigations', async () => {
    const env = {
      ASSETS: { fetch: () => new Response('SPA') },
    };
    for (const [path, status] of [['/api', 404], ['/api/missing', 404], ['/api/create-order', 405]] as const) {
      const response = await worker.fetch(new Request('https://worker.example' + path, {
        headers: { 'sec-fetch-mode': 'navigate' },
      }), env);
      assert.equal(response.status, status);
      assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    }
    const spa = await worker.fetch(new Request('https://worker.example/admin'), env);
    assert.equal(await spa.text(), 'SPA');
    assert.match(spa.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.equal(spa.headers.get('x-frame-options'), 'DENY');
    assert.equal(spa.headers.get('x-content-type-options'), 'nosniff');
    assert.match(spa.headers.get('strict-transport-security') ?? '', /max-age=31536000/);
    const api = await worker.fetch(new Request('https://worker.example/api'), env);
    assert.equal(api.status, 404);
    assert.equal(api.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(api.headers.get('x-frame-options'), 'DENY');
    assert.match(api.headers.get('content-security-policy') ?? '', /font-src 'self' data:/);
  });

  it('uses the Worker IP and bindings with the same database rate-limit key as Netlify', async (t) => {
    const ip = '192.0.2.4';
    const env = { ...config, TURNSTILE_HOSTNAMES: 'worker.example,aminakids.netlify.app' };
    let verifiedHost = 'aminakids.netlify.app';
    let rateAllowed = false;
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/siteverify')) {
        assert.equal(new URLSearchParams(String(init.body)).get('remoteip'), ip);
        return Response.json({ success: true, hostname: verifiedHost, action: 'create_order' });
      }
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-service-role-key');
      if (url.endsWith('/consume_order_rate_limit')) {
        assert.equal(JSON.parse(init.body).p_ip_fingerprint, createHmac('sha256', config.ORDER_RATE_LIMIT_SECRET).update(ip).digest('hex'));
        return Response.json(rateAllowed);
      }
      assert.equal(url, env.SUPABASE_URL + '/rest/v1/rpc/create_order_secure');
      assert.deepEqual(JSON.parse(init.body), { p_promo_code: 'TEST' });
      return Response.json([{ order_id: 'test-order' }]);
    });
    const send = () => worker.fetch(new Request('https://worker.example/api/create-order', {
      method: 'POST',
      headers: { origin: 'https://worker.example', 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify({ turnstile_token: 'test-token', p_promo_code: 'TEST' }),
    }), env);

    assert.equal((await send()).status, 403);
    assert.equal(calls.length, 1);
    verifiedHost = 'worker.example';
    assert.equal((await send()).status, 429);
    assert.equal(calls.length, 3);
    rateAllowed = true;
    const response = await send();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: [{ order_id: 'test-order' }] });
  });
});
