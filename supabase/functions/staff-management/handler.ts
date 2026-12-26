interface Options {
  url: string;
  adminKey: string;
  publicKey: string;
  origins: string[];
  fetch?: typeof globalThis.fetch;
}

export function staffHandler(options: Options) {
  const request = options.fetch ?? globalThis.fetch;
  const root = options.url.replace(/\/$/, '');

  return async (req: Request) => {
    const origin = req.headers.get('origin') ?? '';
    const headers: Record<string, string> = {
      'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'Vary': 'Origin',
    };
    const json = (body: object, status = 200) =>
      new Response(JSON.stringify(body), { status, headers });

    if (!options.origins.includes(origin)) return json({ message: 'Доступ запрещён.' }, 403);
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return json({ message: 'Метод недоступен.' }, 405);
    if (!options.adminKey || !options.publicKey || !root) return json({ message: 'Сервис не настроен.' }, 503);

    const authorization = req.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return json({ message: 'Войдите в админку.' }, 401);
    const caller = { apikey: options.publicKey, authorization };
    const service = { apikey: options.adminKey, authorization: 'Bearer ' + options.adminKey };
    function upstream(path: string, auth: { apikey: string; authorization: string }, method = 'GET', body?: object) {
      return request(root + path, {
        method, headers: { ...auth, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    }

    try {
      const session = await upstream('/auth/v1/user', caller);
      if (!session.ok) return json({ message: 'Войдите в админку.' }, 401);
      const actor = (await session.json()).id;
      const staffResponse = await upstream('/rest/v1/rpc/list_staff', caller, 'POST', {});
      if (!staffResponse.ok) return json({ message: 'Действие доступно владельцу после MFA.' }, 403);
      const staff = await staffResponse.json() as { user_id: string; email: string; role: string; blocked_at: string | null }[];

      // Bound the body even when the client omits Content-Length.
      const reader = req.body?.getReader();
      if (!reader) return json({ message: 'Заполните данные.' }, 400);
      const decoder = new TextDecoder();
      let raw = '';
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > 4096) {
          await reader.cancel();
          return json({ message: 'Данные слишком длинные.' }, 413);
        }
        raw += decoder.decode(value, { stream: true });
      }
      let input;
      try { input = JSON.parse(raw + decoder.decode()); } catch { return json({ message: 'Неверные данные.' }, 400); }

      let employee: { user_id: string; email: string };
      if (input?.action === 'create') {
        const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name || name.length > 100 ||
            !['manager', 'seller'].includes(input.role)) return json({ message: 'Проверьте имя, email и роль.' }, 400);

        // A new Auth identity is required. Existing customer and owner accounts cannot be attached.
        const create = await upstream('/auth/v1/admin/users', service, 'POST', {
          email, email_confirm: false, password: crypto.randomUUID() + 'Aa1!',
        });
        if (!create.ok) return json({ message: 'Не удалось создать аккаунт. Проверьте, свободен ли email.' }, 409);
        employee = { user_id: (await create.json()).id, email };
        const provision = await upstream('/rest/v1/rpc/register_staff', service, 'POST', {
          p_user: employee.user_id, p_name: name, p_email: email, p_role: input.role, p_actor: actor,
        });
        if (!provision.ok) {
          // A definitive SQL rejection means this newly created identity has no staff privileges.
          if (provision.status >= 400 && provision.status < 500) {
            await upstream('/auth/v1/admin/users/' + employee.user_id, service, 'DELETE').catch(() => undefined);
          }
          return json({ message: 'Не удалось оформить доступ сотрудника.' }, 502);
        }
      } else if (input?.action === 'password_link') {
        const row = staff.find((item) => item.user_id === input.id && item.role !== 'owner' && !item.blocked_at);
        if (!row) return json({ message: 'Активный сотрудник не найден.' }, 404);
        employee = row;
      } else {
        return json({ message: 'Неизвестное действие.' }, 400);
      }

      const authUser = await upstream('/auth/v1/admin/users/' + employee.user_id, service);
      if (!authUser.ok || (await authUser.json()).email?.toLowerCase() !== employee.email) {
        return json({ message: 'Email аккаунта не совпадает. Ссылка не создана.' }, 409);
      }
      const result = await upstream('/auth/v1/admin/generate_link', service, 'POST', {
        email: employee.email,
        type: 'recovery',
      });
      if (!result.ok) return json({ message: 'Аккаунт сохранён. Повторите создание ссылки из списка.' }, 502);
      const generated = await result.json();
      if (generated.id !== employee.user_id || typeof generated.hashed_token !== 'string') {
        return json({ message: 'Не удалось получить ссылку.' }, 502);
      }
      const audit = await upstream('/rest/v1/rpc/record_staff_password_link', caller, 'POST', { p_user: employee.user_id });
      if (!audit.ok) return json({ message: 'Доступ к созданию ссылки изменился.' }, 403);
      const url = new URL('/admin/password', origin);
      url.hash = new URLSearchParams({ token_hash: generated.hashed_token }).toString();
      return json({ link: url.href });
    } catch {
      return json({ message: 'Сервис временно недоступен. Проверьте список сотрудников перед повтором.' }, 503);
    }
  };
}
