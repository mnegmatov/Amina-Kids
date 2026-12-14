export interface AdminErrorOptions {
  uniqueMessage?: string;
  foreignKeyMessage?: string;
  permissionMessage?: string;
  notNullMessage?: string;
  checkMessage?: string;
  missingFunctionMessage?: string;
  missingTableMessage?: string;
  missingColumnMessage?: string;
  invalidInputMessage?: string;
}

interface ParsedError {
  code: string;
  message: string;
  details: string;
  hint: string;
}

function readString(error: unknown, keys: string[]): string {
  if (!error || typeof error !== 'object') return '';
  const record = error as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return '';
}

function parseError(error: unknown): ParsedError {
  if (error instanceof Error) {
    const nested = (error as { cause?: unknown }).cause;
    const nestedParsed = nested && nested !== error ? parseError(nested) : { code: '', message: '', details: '', hint: '' };
    return {
      code: readString(error, ['code', 'status']) || nestedParsed.code,
      message: error.message || nestedParsed.message,
      details: readString(error, ['details']) || nestedParsed.details,
      hint: readString(error, ['hint']) || nestedParsed.hint,
    };
  }
  return {
    code: readString(error, ['code', 'status']),
    message: readString(error, ['message', 'error_description', 'error', 'msg']),
    details: readString(error, ['details']),
    hint: readString(error, ['hint']),
  };
}

function quotedName(message: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1];
  }
  return '';
}

function containsSensitiveText(message: string): boolean {
  return /(?:password|secret|service_role|apikey|api_key|authorization|bearer|token\s*=|key\s*=)/i.test(message);
}

/**
 * Converts Postgres/PostgREST/Supabase/network errors into a concrete Russian
 * admin-facing message. Keeps useful server explanations (validation errors
 * raised by our RPCs are written in Russian) while translating technical
 * codes that otherwise surface as a generic "Не удалось...".
 */
export function describeAdminError(error: unknown, fallback: string, options: AdminErrorOptions = {}): string {
  const { code, message, details, hint } = parseError(error);
  const lower = message.toLowerCase();
  const hasCyrillic = /[а-яё]/i.test(message);

  if (
    error instanceof TypeError ||
    ['failed to fetch', 'networkerror', 'load failed', 'fetch failed', 'network request failed', 'econnrefused', 'err_network'].some(
      (needle) => lower.includes(needle),
    )
  ) {
    return 'Нет соединения с сервером Supabase. Проверьте интернет-соединение и повторите действие.';
  }

  if (lower.includes('jwt') || code === 'PGRST301' || code === 'PGRST303') {
    return 'Сессия администратора истекла. Войдите в админку заново и повторите действие.';
  }

  if (code === 'PGRST202' || code === '42883' || lower.includes('could not find the function') || lower.includes('function') && lower.includes('does not exist')) {
    const fn = quotedName(message, [
      /(?:function|процедуру|procedure)\s+(?:public\.)?([a-z0-9_]+)/i,
      /'?([a-z0-9_]+)'?\s*\(/i,
    ]);
    return (
      options.missingFunctionMessage ??
      `Функция базы данных${fn ? ` ${fn}` : ''} не создана. Администратору нужно применить необходимые SQL-миграции из проекта.`
    );
  }

  if (code === '42P01' || code === 'PGRST205' || lower.includes('could not find the table') || lower.includes('relation') && lower.includes('does not exist')) {
    const table = quotedName(message, [
      /relation\s+"([^"]+)"/i,
      /table\s+'([^']+)'/i,
      /'([a-z0-9_.]+)'/i,
    ]);
    return (
      options.missingTableMessage ??
      `Таблица${table ? ` ${table}` : ''} не найдена в базе данных. Примените необходимые SQL-миграции из проекта.`
    );
  }

  if (code === '42703' || code === 'PGRST204' || lower.includes('could not find the') && lower.includes('column')) {
    const column = quotedName(message, [
      /column\s+"?([a-z0-9_]+)"?/i,
      /'([a-z0-9_]+)' column/i,
      /column\s+'([^']+)'/i,
    ]);
    return (
      options.missingColumnMessage ??
      `Схема базы данных устарела${column ? `: нет колонки ${column}` : ''}. Администратору нужно применить SQL-миграции из проекта.`
    );
  }

  if (code === '42501' || code === '401') {
    return (
      options.permissionMessage ??
      'Недостаточно прав. Проверьте, что ваш аккаунт добавлен в таблицу admin_users, и что RLS-политики применены.'
    );
  }

  if (code === '23502') {
    const column = quotedName(message, [/column\s+"([^"]+)"/i, /null value in column\s+"?([a-z0-9_]+)"?/i]);
    return (
      options.notNullMessage ??
      `Не заполнено обязательное поле${column ? ` «${column}»` : ''}. Если это ограничение устаревшей схемы, примените SQL-миграции из проекта.`
    );
  }

  if (code === '23505') {
    return options.uniqueMessage ?? 'Запись с такими данными уже существует. Измените значения и повторите.';
  }

  if (code === '23503') {
    return options.foreignKeyMessage ?? 'Операция невозможна: на запись ссылаются связанные данные (заказы, товары или образы).';
  }

  if (code === '23514') {
    const suffix = details || message;
    return options.checkMessage ?? `Данные не прошли проверку ограничений базы данных${suffix ? `: ${suffix}` : '.'}`;
  }

  if (code === '22P02') {
    return options.invalidInputMessage ?? 'Некорректный идентификатор или формат значения. Обновите страницу и повторите действие.';
  }

  if (code === '40001') {
    return message && hasCyrillic ? message : 'Данные уже изменились другим пользователем. Обновите страницу и повторите действие.';
  }

  if (code === '22023' || code === 'P0001' || code === '22003' || code === '22001') {
    if (message && !containsSensitiveText(message)) return message;
    return options.invalidInputMessage ?? fallback;
  }

  if (code === '429' || lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Слишком много запросов подряд. Подождите минуту и повторите действие.';
  }

  if (code === '500' || code === '502' || code === '503' || code === '504' || lower.includes('internal server error') || lower.includes('bad gateway')) {
    return `Сервер Supabase временно недоступен. Повторите действие через минуту.${code ? ` (код ${code})` : ''}`;
  }

  if (message && !containsSensitiveText(message)) {
    if (hasCyrillic) return message;
    if (code) return `${fallback} Причина: ${message} (код ${code})`;
    return `${fallback} Причина: ${message}`;
  }

  if (hint && !containsSensitiveText(hint)) return `${fallback} Подсказка: ${hint}`;
  return code ? `${fallback} (код ошибки ${code})` : fallback;
}

export class AdminActionError extends Error {
  cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'AdminActionError';
    this.cause = cause;
  }
}
