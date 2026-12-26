import { useEffect, useState } from 'react';
import { describeAdminError } from '../../lib/adminErrors';
import { supabase } from '../../lib/supabase';

interface ProductChange {
  id: number;
  actor_name?: string | null;
  actor_id: string | null;
  happened_at: string;
  entity: 'product' | 'variant';
  operation: string;
  variant_key: { color_name?: string; size?: string } | null;
  before_values: Record<string, unknown> | null;
  after_values: Record<string, unknown> | null;
}

const ACTIONS: Record<string, string> = {
  insert: 'Добавление', update: 'Изменение', delete: 'Удаление',
  archive: 'Архивация', restore: 'Восстановление',
};
const FIELDS: Record<string, string> = {
  name: 'Название', price: 'Цена', old_price: 'Старая цена', discount: 'Скидка',
  description: 'Описание', composition: 'Состав', care: 'Уход', images: 'Фотографии',
  catalog_details: 'Характеристики и фото по цветам', archived_at: 'Дата архивации',
  color_name: 'Цвет', color_hex: 'Оттенок', size: 'Размер', stock_quantity: 'Остаток',
  category_id: 'Категория', subcategory: 'Подкатегория', gender: 'Пол', age_group: 'Возраст',
  show_on_home: 'На главной', show_in_catalog: 'В каталоге', collection_id: 'Коллекция',
  is_new: 'Новинка', is_hit: 'Хит',
};
const PAGE_SIZE = 20;
const values = (value: unknown) => value == null ? '—' :
  typeof value === 'boolean' ? (value ? 'Да' : 'Нет') :
    typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);

export function AdminProductHistory({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<ProductChange[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    async function load() {
      try {
        const { data, error } = await supabase.from('product_change_log')
          .select('id, actor_id, actor_name, happened_at, entity, operation, variant_key, before_values, after_values')
          .eq('product_id', productId).order('happened_at', { ascending: false }).order('id', { ascending: false })
          .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
        if (error) throw error;
        if (active) setRows((data ?? []) as ProductChange[]);
      } catch (err) {
        if (active) {
          setError(
            describeAdminError(err, 'Не удалось получить историю изменений.', {
              missingTableMessage:
                'Таблица истории изменений не найдена. Администратору нужно применить SQL-миграцию supabase-admin-history.sql.',
            }),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [open, page, productId, revision]);

  return <details className="rounded-xl border border-[#E8E0D5] p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="min-h-8 cursor-pointer font-bold">История изменений</summary>
    {open && <div className="mt-2 space-y-3">
      {loading && <p role="status">Загружаем историю…</p>}
      {error && <div role="alert">{error} <button type="button" className="min-h-11 underline" onClick={() => setRevision((n) => n + 1)}>Повторить</button></div>}
      {!loading && !error && rows.length === 0 && <p className="text-sm">Записей пока нет.</p>}
      {!loading && !error && rows.slice(0, PAGE_SIZE).map((row) => {
        const variant = row.variant_key;
        const keys = new Set([...Object.keys(row.before_values ?? {}), ...Object.keys(row.after_values ?? {})]);
        const actor = row.actor_name ?? (row.actor_id ? `Администратор · ${row.actor_id}` : 'Система');
        return <details key={row.id} className="rounded-xl bg-[#FAF6F0] p-3">
          <summary className="cursor-pointer text-sm">
            <span className="font-bold">{ACTIONS[row.operation] ?? row.operation} · {row.entity === 'product' ? 'Товар' : [variant?.color_name, variant?.size].filter(Boolean).join(' · ') || 'Вариант'}</span>
            <span className="block text-xs text-[#7A695D]">{new Date(row.happened_at).toLocaleString('ru-RU')} · <span className="break-all">{actor}</span></span>
          </summary>
          <dl className="mt-3 space-y-2">{[...keys].map((key) => <div key={key} className="rounded-lg bg-white p-2 text-sm">
            <dt className="font-semibold">{FIELDS[key] ?? key}</dt>
            <dd className="grid gap-2 sm:grid-cols-2">{([['Было', row.before_values?.[key]], ['Стало', row.after_values?.[key]]] as const).map(([label, value]) => <div key={label} className="min-w-0">
              <span className="text-xs text-[#7A695D]">{label}</span>
              <p className="max-h-48 overflow-auto whitespace-pre-wrap break-all">{values(value)}</p>
            </div>)}</dd>
          </div>)}</dl>
        </details>;
      })}
      {(page > 0 || rows.length > PAGE_SIZE) && <div className="flex items-center gap-3 text-sm">
        <button type="button" disabled={loading || page === 0} onClick={() => setPage((n) => n - 1)} className="min-h-11 underline disabled:opacity-40">Назад</button>
        <span>Страница {page + 1}</span>
        <button type="button" disabled={loading || rows.length <= PAGE_SIZE} onClick={() => setPage((n) => n + 1)} className="min-h-11 underline disabled:opacity-40">Далее</button>
      </div>}
    </div>}
  </details>;
}
