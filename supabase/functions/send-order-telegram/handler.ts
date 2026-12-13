type Dependencies = {
  secret: string;
  botToken: string;
  chatId: string;
  fetch: typeof fetch;
};

const json = (body: object, status = 200) => Response.json(body, {
  status, headers: { 'cache-control': 'no-store' },
});

async function matchesSecret(actual: string, expected: string): Promise<boolean> {
  const hash = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([hash(actual), hash(expected)]);
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}

export function createNotificationHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json({ success: false }, 405);
    if (!deps.secret || !deps.botToken || !deps.chatId) return json({ success: false }, 503);
    const supplied = req.headers.get('x-amina-notification-secret') ?? '';
    if (supplied.length > 256 || !await matchesSecret(supplied, deps.secret)) {
      return json({ success: false }, 401);
    }
    let payload;
    try {
      const reader = req.body?.getReader();
      if (!reader) return json({ success: false }, 400);
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 32_768) {
          await reader.cancel();
          return json({ success: false }, 413);
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch { return json({ success: false }, 400); }
    if (!payload || typeof payload.orderId !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(payload.orderId)
      || typeof payload.fullName !== 'string' || typeof payload.phone !== 'string'
      || !Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 100
      || !Number.isFinite(Number(payload.totalAmount))) return json({ success: false }, 400);
    const delivery: Record<string, string> = {
      showroom: 'Самовывоз — Худжанд', pickup: 'Пункт выдачи', courier: 'Курьерская доставка',
    };
    const text = [
      'AMINA KIDS — ЗАКАЗ',
      'Номер: ' + payload.orderId,
      'Покупатель: ' + payload.fullName,
      'Телефон: ' + payload.phone,
      'Город: ' + (payload.city ?? ''),
      'Адрес: ' + (payload.address ?? ''),
      'Доставка: ' + (delivery[payload.deliveryMethod] ?? ''),
      'Оплата: ' + (payload.paymentMethod === 'cash' ? 'Наличными при получении' : 'По согласованию с менеджером'),
      'Комментарий: ' + (payload.comment ?? ''),
      'Промокод: ' + (payload.promoCode ?? ''),
      ...payload.items.map((item: Record<string, unknown>, i: number) =>
        (i + 1) + '. ' + item.name + ' / ' + item.color + ' / ' + item.size + ' — ' + item.quantity + ' × ' + item.price),
      'Итого: ' + payload.totalAmount + ' сомони',
    ].join('\n');
    if (text.length > 4096) return json({ success: false }, 400);
    try {
      // Plain text prevents customer-controlled HTML from altering the message.
      const response = await deps.fetch('https://api.telegram.org/bot' + deps.botToken + '/sendMessage', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: deps.chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(20_000),
      });
      const result = await response.json();
      if (response.ok && result.ok === true && Number.isInteger(result.result?.message_id)) {
        return json({ success: true, result: { ok: true, result: { message_id: result.result.message_id } } });
      }
      // Preserve explicit Telegram rejections for safe queue retries.
      if (result.ok === false && Number.isInteger(result.error_code)) {
        return json({ success: false, result: {
          ok: false, error_code: result.error_code,
          parameters: { retry_after: result.parameters?.retry_after },
        } }, 400);
      }
      return json({ success: false }, 502);
    } catch { return json({ success: false }, 502); }
  };
}
