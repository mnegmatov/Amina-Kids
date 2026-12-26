import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { actorLabel, operations, type StaffEntry } from './staffApi';

const entities: Record<string, string> = {
  products: 'Товар', product_variants: 'Вариант', orders: 'Заказ', promo_codes: 'Промокод',
  product_collections: 'Коллекция', shop_looks: 'Образ', product_reviews: 'Отзыв', staff: 'Сотрудник',
};
const labels: Record<string, string> = {
  price: 'Цена', stock_quantity: 'Остаток', status: 'Статус', images: 'Фотографии', name: 'Название',
  description: 'Описание', catalog_details: 'Детали каталога', customer_details: 'Данные клиента',
  role: 'Роль', blocked: 'Блокировка', display_name: 'Имя', discount_percentage: 'Скидка',
};
function formatDate(value: string) { return new Date(value).toLocaleString('ru-RU'); }
const values = (value: unknown) => value == null ? '—' :
  typeof value === 'boolean' ? value ? 'Да' : 'Нет' :
    typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);

export function ActivityEntries({ rows }: { rows: StaffEntry[] }) {
  if (!rows.length) return <p className="text-sm text-[#7A695D]">Записей пока нет.</p>;
  return <div className="space-y-2">{rows.map((entry) => {
    const keys = new Set([...Object.keys(entry.before_values ?? {}), ...Object.keys(entry.after_values ?? {})]);
    return <details key={entry.id} className="rounded-2xl bg-[#FAF6F0] px-4 py-3">
      <summary className="cursor-pointer break-words text-sm">
        <b>{operations[entry.operation] ?? entry.operation} · {entities[entry.entity] ?? entry.entity}</b>
        <span className="block text-xs text-[#7A695D]">{actorLabel(entry)} · {formatDate(entry.happened_at)} · {entry.record_id}</span>
      </summary>
      {keys.size > 0 && <dl className="mt-3 space-y-2">{[...keys].map((key) => (
        <div key={key} className="rounded-xl bg-white p-3 text-sm">
          <dt className="font-semibold">{labels[key] ?? key}</dt>
          <dd className="grid gap-2 sm:grid-cols-2">{([['Было', entry.before_values], ['Стало', entry.after_values]] as const).map(([label, row]) =>
            <div key={label} className="min-w-0">
              <small className="text-[#7A695D]">{label}</small>
              <p className="max-h-40 overflow-auto whitespace-pre-wrap break-words">{values(row?.[key])}</p>
            </div>)}</dd>
        </div>
      ))}</dl>}
    </details>;
  })}</div>;
}

interface RecordHistory {
  creator: StaffEntry | null;
  last_change: StaffEntry | null;
  rows: StaffEntry[];
}

export function RecordStaffHistory({ entity, id, revision }: {
  entity: 'products' | 'orders'; id: string; revision?: string;
}) {
  const [offset, setOffset] = useState(0);
  const [history, setHistory] = useState<RecordHistory | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    setError(false);
    setHistory(null);
    void supabase.rpc('get_record_staff_history', { p_entity: entity, p_id: id, p_offset: offset }).then(({ data, error }) => {
      if (!current) return;
      if (error) {
        if (error.code !== 'PGRST202') setError(true);
        return;
      }
      if (data?.rows) setHistory(data);
    });
    return () => { current = false; };
  }, [entity, id, offset, revision]);
  if (error) return <p role="alert" className="text-sm">Не удалось загрузить авторов и историю.</p>;
  if (!history) return null;
  const author = (entry: StaffEntry | null) => entry ? actorLabel(entry) + ' · ' + formatDate(entry.happened_at) : 'Нет записи';
  return <section aria-label="Авторы записи" className="space-y-2 rounded-xl border border-[#E8E0D5] p-3 text-sm">
    <dl className="grid gap-2 sm:grid-cols-2">
      <div><dt className="font-semibold">Создал</dt><dd className="break-words">{author(history.creator)}</dd></div>
      <div><dt className="font-semibold">Последним изменил</dt><dd className="break-words">{author(history.last_change)}</dd></div>
    </dl>
    {entity === 'orders' && <details>
      <summary className="min-h-8 cursor-pointer font-semibold">История заказа</summary>
      <ActivityEntries rows={history.rows.slice(0, 20)} />
      {(offset > 0 || history.rows.length > 20) && <div className="flex gap-4">
        <button type="button" className="min-h-11 underline disabled:opacity-40" disabled={!offset} onClick={() => setOffset(offset - 20)}>Назад</button>
        <button type="button" className="min-h-11 underline disabled:opacity-40" disabled={history.rows.length <= 20} onClick={() => setOffset(offset + 20)}>Далее</button>
      </div>}
    </details>}
  </section>;
}
