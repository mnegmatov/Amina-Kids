import { describeAdminError } from './adminErrors';
import { supabase } from './supabase';

export interface ProductCollection {
  id: string;
  name: string;
  cover_url: string | null;
  home_visible?: boolean;
  home_title?: string | null;
  home_product_ids?: string[];
}

export interface DeleteCollectionResult {
  deleted: boolean;
  detached_products: number;
  moved_to_catalog: number;
  removed_cover_url: string | null;
  reason?: string;
}

function collectionsError(error: unknown, fallback: string): Error {
  return new Error(
    describeAdminError(error, fallback, {
      missingTableMessage:
        'Таблица коллекций не найдена в базе. Администратору нужно применить SQL-миграцию supabase-product-collections.sql.',
      missingFunctionMessage:
        'Функция удаления коллекций (delete_admin_product_collection) не создана в базе. Администратору нужно применить SQL-миграцию supabase-collections-management.sql.',
      notNullMessage:
        'Не удалось удалить обложку: в базе ещё действует старое ограничение NOT NULL на cover_url. Администратору нужно применить SQL-миграцию supabase-collections-management.sql.',
      checkMessage:
        'Данные коллекции не прошли серверную проверку. Проверьте название и формат ссылки на обложку (допустим только файл из Supabase Storage).',
      uniqueMessage: 'Коллекция с таким названием уже существует.',
      permissionMessage:
        'Недостаточно прав для изменения коллекций. Проверьте, что аккаунт добавлен в admin_users и применены RLS-политики коллекций.',
      invalidInputMessage: 'Проверьте название коллекции и выбранную обложку.',
    }),
  );
}

const COLLECTION_COLUMNS = 'id, name, cover_url, home_visible, home_title, home_product_ids';

export async function fetchProductCollections(): Promise<ProductCollection[]> {
  const { data, error } = await supabase.from('product_collections').select(COLLECTION_COLUMNS).order('name');
  if (error?.code === '42P01' || error?.code === 'PGRST205') return [];
  if (error) throw collectionsError(error, 'Не удалось загрузить коллекции.');
  return data ?? [];
}

export async function saveProductCollection(
  id: string | null,
  name: string,
  coverUrl: string | null,
  home?: Pick<ProductCollection, 'home_visible' | 'home_title' | 'home_product_ids'>,
): Promise<void> {
  const row = { name, cover_url: coverUrl, ...home };
  if (id) {
    const { data, error } = await supabase
      .from('product_collections')
      .update(row)
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (error) throw collectionsError(error, 'Не удалось сохранить коллекцию.');
    if (!data) {
      throw new Error('Коллекция не найдена. Возможно, её уже удалили в другой вкладке. Обновите список и повторите.');
    }
    return;
  }
  const { error } = await supabase.from('product_collections').insert(row).select('id').single();
  if (error) throw collectionsError(error, 'Не удалось создать коллекцию.');
}

export async function deleteProductCollection(id: string): Promise<DeleteCollectionResult> {
  const { data, error } = await supabase.rpc('delete_admin_product_collection', { p_id: id });
  if (error) {
    throw collectionsError(error, 'Не удалось удалить коллекцию.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error(
      'Сервер не подтвердил удаление коллекции. Обновите список и проверьте, применима ли миграция supabase-collections-management.sql.',
    );
  }
  const result = data as Partial<DeleteCollectionResult>;
  return {
    deleted: Boolean(result.deleted),
    detached_products: Number(result.detached_products ?? 0),
    moved_to_catalog: Number(result.moved_to_catalog ?? 0),
    removed_cover_url: result.removed_cover_url ?? null,
    reason: result.reason ?? undefined,
  };
}
