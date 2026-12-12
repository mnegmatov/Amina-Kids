import { createHmac } from 'node:crypto';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

const MAX_BODY_BYTES = 16_384;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async (request, context) => {
  if (request.method !== 'POST') return json({ message: 'Method not allowed' }, 405);

  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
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

  const turnstileToken = input?.turnstile_token;
  if (typeof turnstileToken !== 'string' || turnstileToken.length < 1 || turnstileToken.length > 2048) {
    return json({ message: 'Security check required' }, 403);
  }

  if (input.p_delivery_method === 'showroom'
    && (typeof input.p_city !== 'string' || input.p_city.trim() !== 'Худжанд')) {
    return json({ message: 'Самовывоз из магазина доступен только в Худжанде.' }, 400);
  }

  const secret = process.env.TURNSTILE_SECRET;
  const expectedHostnames = new Set((process.env.TURNSTILE_HOSTNAMES ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const rateLimitSecret = process.env.ORDER_RATE_LIMIT_SECRET;
  if (!secret || expectedHostnames.size === 0 || !supabaseUrl || !serviceKey || !rateLimitSecret || !context?.ip) {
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
        ...(request.headers.get('x-nf-client-connection-ip')
          ? { remoteip: request.headers.get('x-nf-client-connection-ip') }
          : {}),
        idempotency_key: UUID.test(input.p_request_id) ? input.p_request_id : crypto.randomUUID(),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error('Siteverify unavailable');
    verification = await result.json();
  } catch {
    return json({ message: 'Проверка безопасности временно недоступна. Попробуйте ещё раз.' }, 503);
  }

  if (!verification.success || verification.action !== 'create_order' || !expectedHostnames.has(verification.hostname)) {
    return json({ message: 'Проверка безопасности не пройдена. Обновите её и попробуйте снова.' }, 403);
  }

  const { turnstile_token: _token, ...rpcPayload } = input;
  try {
    const fingerprint = createHmac('sha256', rateLimitSecret).update(context.ip).digest('hex');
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
    if (!rpc.ok) {
      const error = data && typeof data === 'object' ? data : {};
      const safe = {
        code: typeof error.code === 'string' ? error.code : undefined,
        message: typeof error.message === 'string' ? error.message : 'Order rejected',
        details: typeof error.details === 'string' ? error.details : null,
        hint: typeof error.hint === 'string' ? error.hint : null,
      };
      return json({ error: safe }, 400);
    }
    return json({ data });
  } catch {
    return json({ message: 'Оформление заказа временно недоступно. Попробуйте позже.' }, 503);
  }
};
