import { describeAdminError } from './adminErrors';
import { supabase } from './supabase';

export interface ShopLookPin {
  id: string;
  look_id: string;
  product_id: string;
  color_name: string | null;
  label: string | null;
  x_percent: number;
  y_percent: number;
  sort_order: number;
}

export interface ShopLook {
  id: string;
  title: string;
  subtitle: string | null;
  image_url: string | null;
  image_width: number | null;
  image_height: number | null;
  is_published: boolean;
  is_active: boolean;
  sort_order: number;
  pins: ShopLookPin[];
}

export interface ShopLookPinInput {
  id?: string;
  product_id: string;
  color_name?: string | null;
  label?: string | null;
  x_percent: number;
  y_percent: number;
  sort_order: number;
}

export interface ShopLookInput {
  id?: string | null;
  title: string;
  subtitle?: string | null;
  image_url?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  is_published: boolean;
  is_active: boolean;
  sort_order: number;
  pins: ShopLookPinInput[];
}

function normalizePin(row: Record<string, unknown>): ShopLookPin {
  return {
    id: String(row.id ?? ''),
    look_id: String(row.look_id ?? ''),
    product_id: String(row.product_id ?? ''),
    color_name: row.color_name ? String(row.color_name) : null,
    label: row.label ? String(row.label) : null,
    x_percent: Number(row.x_percent ?? 50),
    y_percent: Number(row.y_percent ?? 50),
    sort_order: Number(row.sort_order ?? 0),
  };
}

function normalizeLook(row: Record<string, unknown>, pins: ShopLookPin[]): ShopLook {
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    subtitle: row.subtitle ? String(row.subtitle) : null,
    image_url: row.image_url ? String(row.image_url) : null,
    image_width: row.image_width != null ? Number(row.image_width) : null,
    image_height: row.image_height != null ? Number(row.image_height) : null,
    is_published: Boolean(row.is_published),
    is_active: Boolean(row.is_active),
    sort_order: Number(row.sort_order ?? 0),
    pins,
  };
}

function isMissingLooksTableError(error: { code?: string; message?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205';
}

const SHOP_LOOK_COLUMNS = 'id, title, subtitle, image_url, image_width, image_height, is_published, is_active, sort_order';
const SHOP_LOOK_PIN_COLUMNS = 'id, look_id, product_id, color_name, label, x_percent, y_percent, sort_order';

async function fetchLooksInternal(publishedOnly: boolean): Promise<ShopLook[]> {
  let looksQuery = supabase
    .from('shop_looks')
    .select(SHOP_LOOK_COLUMNS)
    .order('is_active', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (publishedOnly) {
    looksQuery = looksQuery.eq('is_published', true);
  }

  const [looksResult, pinsResult] = await Promise.all([
    looksQuery,
    supabase
      .from('shop_look_pins')
      .select(SHOP_LOOK_PIN_COLUMNS)
      .order('sort_order', { ascending: true }),
  ]);

  if (isMissingLooksTableError(looksResult.error)) return [];
  if (looksResult.error) throw looksResult.error;

  const rawLooks = (looksResult.data ?? []) as unknown as Record<string, unknown>[];
  if (rawLooks.length === 0) return [];

  if (pinsResult.error && !isMissingLooksTableError(pinsResult.error)) throw pinsResult.error;

  const lookIdSet = new Set(rawLooks.map((l) => String(l.id)));
  const pinsByLook = new Map<string, ShopLookPin[]>();
  for (const rawPin of (pinsResult.data ?? []) as unknown as Record<string, unknown>[]) {
    const pin = normalizePin(rawPin);
    if (!lookIdSet.has(pin.look_id)) continue;
    const list = pinsByLook.get(pin.look_id) ?? [];
    list.push(pin);
    pinsByLook.set(pin.look_id, list);
  }

  return rawLooks.map((raw) => normalizeLook(raw, pinsByLook.get(String(raw.id)) ?? []));
}

export async function fetchPublishedShopLooks(): Promise<ShopLook[]> {
  return fetchLooksInternal(true);
}

export async function fetchAdminShopLooks(): Promise<ShopLook[]> {
  return fetchLooksInternal(false);
}

function looksError(error: unknown, fallback: string): Error {
  return new Error(
    describeAdminError(error, fallback, {
      missingTableMessage:
        'Таблицы образов не найдены в базе. Администратору нужно применить SQL-миграцию supabase-shop-looks.sql.',
      missingFunctionMessage:
        'Функция сохранения образов не создана в базе. Администратору нужно применить SQL-миграцию supabase-shop-looks.sql.',
      foreignKeyMessage:
        'Один из товаров, привязанных к точке, удалён из каталога. Удалите эту точку или выберите другой товар и сохраните образ снова.',
      checkMessage:
        'Данные образа не прошли серверную проверку. Проверьте название, подпись, размеры и координаты точек (0–100%).',
      permissionMessage:
        'Недостаточно прав для изменения образов. Проверьте, что аккаунт добавлен в admin_users и применены RLS-политики образов.',
      invalidInputMessage: 'Проверьте название образа, фотографию и привязанные товары.',
    }),
  );
}

export async function saveAdminShopLook(input: ShopLookInput): Promise<string> {
  const { data, error } = await supabase.rpc('save_admin_shop_look', {
    p_id: input.id || null,
    p_look: {
      title: input.title.trim(),
      subtitle: input.subtitle?.trim() || null,
      image_url: input.image_url?.trim() || null,
      image_width: input.image_width ?? null,
      image_height: input.image_height ?? null,
      is_published: input.is_published,
      is_active: input.is_active,
      sort_order: input.sort_order,
    },
    p_pins: input.pins.map((pin, index) => ({
      id: pin.id || null,
      product_id: pin.product_id,
      color_name: pin.color_name || null,
      label: pin.label?.trim() || null,
      x_percent: pin.x_percent,
      y_percent: pin.y_percent,
      sort_order: index + 1,
    })),
  });
  if (error) throw looksError(error, 'Не удалось сохранить образ.');
  if (!data) throw new Error('Сервер не вернул идентификатор образа. Обновите список и проверьте сохранение.');
  return String(data);
}

export async function setActiveShopLook(id: string): Promise<void> {
  const { error } = await supabase.rpc('set_active_shop_look', { p_id: id });
  if (error) throw looksError(error, 'Не удалось выбрать активный образ.');
}

export async function toggleShopLookPublished(id: string, isPublished: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_admin_shop_look_published', {
    p_id: id,
    p_is_published: isPublished,
  });
  if (error) throw looksError(error, 'Не удалось изменить статус публикации.');
}

export async function deleteAdminShopLook(id: string): Promise<{ deleted: boolean; removed_image_url: string | null }> {
  const { data, error } = await supabase.rpc('delete_admin_shop_look', { p_id: id });
  if (error) throw looksError(error, 'Не удалось удалить образ.');
  if (!data || typeof data !== 'object') {
    throw new Error('Сервер не подтвердил удаление образа. Обновите список и повторите.');
  }
  const res = data as { deleted?: boolean; removed_image_url?: string | null };
  return {
    deleted: Boolean(res.deleted),
    removed_image_url: res.removed_image_url ?? null,
  };
}
