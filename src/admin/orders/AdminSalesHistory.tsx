import { useEffect, useState } from 'react';
import { fetchAdminSalesHistory, type SalesFilters, type SalesHistory } from '../adminAnalytics';
import { formatOrderAmount } from '../../utils/format';
import { describeAdminError } from '../../lib/adminErrors';

const PAGE_SIZE = 25;
const input = 'mt-1 block min-h-11 w-full rounded-xl border border-[#E8E0D5] bg-white px-3 text-sm';
const reportDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dushanbe', dateStyle: 'short' });
const displayDay = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Dushanbe', dateStyle: 'medium' });

function initialFilters(): SalesFilters {
  const now = new Date();
  const to = reportDay.format(now);
  return { from: to.slice(0, 7) + '-01', to, product: '', color: '', size: '' };
}

export function AdminSalesHistory() {
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).get('tab') === 'sales');
  const [draft, setDraft] = useState(initialFilters);
  const [request, setRequest] = useState(() => ({ filters: draft, page: 0 }));
  const [report, setReport] = useState<SalesHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    fetchAdminSalesHistory(request.filters, request.page)
      .then((report) => { if (active) setReport(report); })
      .catch((err) => { if (active) setError(describeAdminError(err, 'Не удалось получить историю продаж. Проверьте даты и повторите.', {
        missingFunctionMessage:
          'Функция истории продаж не создана в базе. Администратору нужно применить SQL-миграцию supabase-admin-history.sql.',
        missingTableMessage:
          'Таблицы истории продаж не найдены. Администратору нужно применить SQL-миграцию supabase-admin-history.sql.',
        invalidInputMessage: 'Проверьте период и фильтры: сервер отклонил параметры запроса.',
      })); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, request]);

  return <section className="mb-5 rounded-2xl border border-[#E8E0D5] bg-white p-3 sm:p-5" id="sales-history">
    <button type="button" className="min-h-11 font-bold" aria-expanded={open} onClick={() => setOpen(!open)}>История продаж</button>
    {open && <div className="space-y-4">
      <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(event) => {
        event.preventDefault();
        setRequest({ filters: { ...draft }, page: 0 });
      }}>
        {([['from', 'Дата заказа с'], ['to', 'Дата заказа по'], ['product', 'Название или ID товара'], ['color', 'Цвет'], ['size', 'Размер']] as const).map(([key, label]) => {
          const date = key === 'from' || key === 'to';
          return <label key={key} className="min-w-0 text-xs font-medium">{label}
            <input type={date ? 'date' : 'text'} required={date} value={draft[key]} maxLength={150} className={input}
              min={key === 'to' ? draft.from : undefined} max={key === 'from' ? draft.to : undefined}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setDraft((current) => ({ ...current, [key]: value }));
              }} />
          </label>;
        })}
        <button type="submit" className="self-end min-h-11 rounded-xl bg-[#4A3A0B] px-3 text-sm font-bold text-white">Показать продажи</button>
      </form>
      <p className="text-xs text-[#7A695D]">Период включает обе даты по времени Таджикистана. Выручка и средний чек считаются по целым завершённым заказам. Для выбранных позиций отдельно показана сумма до скидки и доставки.</p>
      {loading && <p role="status" className="text-sm">Загружаем отчёт…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!loading && !error && report && <>
        <dl className="grid gap-2 sm:grid-cols-3">
          {([
            ['Оформлено без отменённых', formatOrderAmount(report.orderedTotal) + ' с.'],
            ['Завершённые заказы', report.completedCount],
            ['Выручка по завершённым', formatOrderAmount(report.revenue) + ' с.'],
            ['Средний чек', formatOrderAmount(report.averageOrder) + ' с.'],
            ['Продано единиц', report.quantity],
            ['Сумма по выбранным позициям', formatOrderAmount(report.itemsTotal) + ' с.'],
          ] as const).map(([label, amount]) => <div key={label} className="rounded-xl bg-[#FAF6F0] p-3">
            <dt className="text-xs text-[#7A695D]">{label}</dt><dd className="font-bold">{amount}</dd>
          </div>)}
        </dl>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-[#E8E0D5] p-3"><h3 className="font-bold">Популярные товары</h3>
            {report.popular.length ? <ul>{report.popular.map((row) => <li key={row.product_id} className="py-1">{row.product_name || row.product_id} · {row.quantity} шт.</li>)}</ul> : <p>Пока нет завершённых продаж.</p>}
          </div>
          <div className="rounded-xl border border-[#E8E0D5] p-3"><h3 className="font-bold">Промокоды в завершённых заказах</h3>
            {report.promos.length ? <ul>{report.promos.map((row) => <li key={row.promo_code} className="py-1">{row.promo_code} · {row.uses} заказов</li>)}</ul> : <p>Промокоды не использовались.</p>}
          </div>
        </div>
        {report.sales.map((sale) => <article key={sale.id} className="rounded-xl border border-[#E8E0D5] p-3 text-sm">
          <h3 className="font-bold">#{sale.id.slice(0, 8).toUpperCase()} · {displayDay.format(new Date(sale.created_at))} · {formatOrderAmount(sale.total_amount)} с.</h3>
          {sale.promo_code && <p className="text-xs">Промокод {sale.promo_code}</p>}
          <ul>{sale.items.map((item, index) => <li key={index} className="py-1">
            {[item.product_name || item.product_id, item.color_name, item.size].filter(Boolean).join(' · ')} · {item.quantity} шт. × {formatOrderAmount(item.unit_price)} с.
          </li>)}</ul>
        </article>)}
        {report.completedCount === 0 && <p className="text-sm">За этот период завершённых продаж нет.</p>}
        {(request.page > 0 || (request.page + 1) * PAGE_SIZE < report.completedCount) && <div className="flex items-center gap-3 text-sm">
          <button type="button" className="min-h-11 underline disabled:opacity-40" disabled={request.page === 0}
            onClick={() => setRequest((current) => ({ ...current, page: current.page - 1 }))}>Назад</button>
          <span>Страница {request.page + 1}</span>
          <button type="button" className="min-h-11 underline disabled:opacity-40" disabled={(request.page + 1) * PAGE_SIZE >= report.completedCount}
            onClick={() => setRequest((current) => ({ ...current, page: current.page + 1 }))}>Далее</button>
        </div>}
      </>}
    </div>}
  </section>;
}
