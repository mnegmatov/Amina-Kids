const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  },
});

const MAX_BODY_BYTES = 16_384;
const TOTAL_FIELDS = ['subtotal', 'discountAmount', 'deliveryAmount', 'totalAmount'];
const CHECKOUT_UNAVAILABLE = 'Оформление заказа временно недоступно. Попробуйте позже.';

function publicCheckoutError(error) {
  if (error?.code === 'AM002') {
    return json({ error: { code: 'AM002' } }, 409);
  }
  if (error?.code === 'AM001') {
    try {
      const details = JSON.parse(error.details);
      if (details && TOTAL_FIELDS.every((key) => Number.isFinite(details[key]) && details[key] >= 0)) {
        const totals = Object.fromEntries(TOTAL_FIELDS.map((key) => [key, details[key]]));
        return json({ error: { code: 'AM001', details: JSON.stringify(totals) } }, 409);
      }
    } catch {
      return json({ message: CHECKOUT_UNAVAILABLE }, 503);
    }
  }
  if (error?.code === '22023' && error.message === 'Товар снят с продажи. Обновите корзину.') {
    return json({ error: { message: error.message } }, 400);
  }
  if (error?.code === '22023') {
    return json({ error: { message: 'Проверьте данные заказа, наличие товаров и способы доставки и оплаты.' } }, 400);
  }
  return json({ message: CHECKOUT_UNAVAILABLE }, 503);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function createOrder(request, { env, ip, host }) {
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405);

  const origin = request.headers.get('origin');
  try {
    if (!origin || !host || new URL(origin).host !== host) return json({ message: 'Forbidden' }, 403);
  } catch {
    return json({ message: 'Forbidden' }, 403);
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return json({ message: 'Unsupported media type' }, 415);
  }
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) return json({ message: 'Request too large' }, 413);

  let input;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ message: 'Invalid request' }, 400);
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return json({ message: 'Request too large' }, 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const raw = new TextDecoder().decode(bytes);
    input = JSON.parse(raw);
  } catch {
    return json({ message: 'Invalid request' }, 400);
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return json({ message: 'Invalid request' }, 400);
  }

  const turnstileToken = input.turnstile_token;
  if (typeof turnstileToken !== 'string' || turnstileToken.length < 1 || turnstileToken.length > 2048) {
    return json({ message: 'Security check required' }, 403);
  }

  if (input.p_delivery_method === 'showroom'
    && (typeof input.p_city !== 'string' || input.p_city.trim() !== 'Худжанд')) {
    return json({ message: 'Самовывоз из магазина доступен только в Худжанде.' }, 400);
  }

  const secret = env.TURNSTILE_SECRET;
  const expectedHostnames = new Set((env.TURNSTILE_HOSTNAMES ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  const supabaseUrl = env.SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const rateLimitSecret = env.ORDER_RATE_LIMIT_SECRET;
  if (!secret || expectedHostnames.size === 0 || !supabaseUrl || !serviceKey || !rateLimitSecret || !ip) {
    console.error('create-order configuration is incomplete');
    return json({ message: 'Оформление заказа временно недоступно.' }, 503);
  }
  if (!expectedHostnames.has(new URL(origin).hostname)) return json({ message: 'Forbidden' }, 403);

  let verification;
  try {
    const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret,
        response: turnstileToken,
        remoteip: ip,
        idempotency_key: UUID.test(input.p_request_id) ? input.p_request_id : crypto.randomUUID(),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error('Siteverify unavailable');
    verification = await result.json();
  } catch {
    return json({ message: 'Проверка безопасности временно недоступна. Попробуйте ещё раз.' }, 503);
  }

  if (!verification?.success || verification.action !== 'create_order' || verification.hostname !== new URL(origin).hostname) {
    return json({ message: 'Проверка безопасности не пройдена. Обновите её и попробуйте снова.' }, 403);
  }

  const rpcPayload = {};
  const stringFields = [
    'p_full_name', 'p_phone', 'p_email', 'p_city', 'p_address',
    'p_delivery_method', 'p_payment_method', 'p_comment', 'p_promo_code',
  ];
  for (const key of stringFields) {
    if (!(key in input)) continue;
    const value = input[key];
    if (value !== null && typeof value !== 'string') {
      return json({ message: 'Invalid request' }, 400);
    }
    rpcPayload[key] = value;
  }
  if ('p_items' in input) {
    if (!Array.isArray(input.p_items)) return json({ message: 'Invalid request' }, 400);
    rpcPayload.p_items = input.p_items;
  }
  if ('p_request_id' in input) {
    if (typeof input.p_request_id !== 'string' || !UUID.test(input.p_request_id)) {
      return json({ message: 'Invalid request' }, 400);
    }
    rpcPayload.p_request_id = input.p_request_id;
  }
  if ('p_expected_total' in input) {
    if (typeof input.p_expected_total !== 'number' || !Number.isFinite(input.p_expected_total) || input.p_expected_total < 0) {
      return json({ message: 'Invalid request' }, 400);
    }
    rpcPayload.p_expected_total = input.p_expected_total;
  }
  if ('p_privacy_policy_version' in input) {
    const value = input.p_privacy_policy_version;
    if (value !== null && typeof value !== 'string') return json({ message: 'Invalid request' }, 400);
    rpcPayload.p_privacy_policy_version = value;
  }
  try {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw', encoder.encode(rateLimitSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    );
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
    const fingerprint = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const rateLimit = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/consume_order_rate_limit`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ p_ip_fingerprint: fingerprint }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!rateLimit.ok || await rateLimit.json() !== true) {
      return json({ message: 'Слишком много попыток. Попробуйте через минуту.' }, rateLimit.ok ? 429 : 503);
    }
    const rpc = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/create_order_secure`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(rpcPayload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await rpc.json().catch(() => null);
    if (!rpc.ok) return publicCheckoutError(data);
    // Link generation is optional. Never retry a successful purchase because it failed.
    const row = Array.isArray(data) ? data[0] : data;
    if (rpcPayload.p_request_id && UUID.test(row?.order_id)) {
      try {
        const link = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/issue_tracking_link`, {
          method: 'POST',
          headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ p_order: row.order_id, p_request: rpcPayload.p_request_id }),
          signal: AbortSignal.timeout(2500),
        });
        const token = link.ok && await link.json();
        if (typeof token === 'string' && UUID.test(token)) row.tracking_token = token;
      } catch { /* Order already committed. */ }
    }
    return json({ data });
  } catch {
    return json({ message: 'Оформление заказа временно недоступно. Попробуйте позже.' }, 503);
  }
}
