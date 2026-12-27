import { useMemo, useState } from 'react';
import { customersBySpend, orderDay } from './orderInsights';
import { ORDER_STATUS_LABELS, type AdminOrder } from './adminOrders';
import { formatOrderAmount } from '../../utils/format';

export function Customers({orders, open}: {orders: AdminOrder[]; open: (order: AdminOrder) => void}) {
  const [query, search] = useState('');
  const [limit, show] = useState(20);
  const groups = useMemo(() => customersBySpend(orders), [orders]);
  const results = groups.filter(c => c.history.some(o =>
    (o.full_name + ' ' + o.phone).toLowerCase().includes(query.trim().toLowerCase())));
  return <section className="mb-5 rounded-3xl border border-[#E6DDD0] bg-white p-5 text-[#4A3A0B]">
    <h2 className="font-serif text-xl">Клиенты · {groups.length}</h2>
    <p className="my-2 text-xs">По сумме доставленных заказов. История по карточке клиента, у семьи может быть общий номер. Фильтры заказов здесь не применяются.</p>
    <input className="my-2 w-full rounded-full border border-[#E6DDD0] px-4 py-3" placeholder="Найти клиента по имени или телефону"
      aria-label="Поиск клиентов" value={query} onChange={e => {search(e.target.value); show(20);}} />
    {!results.length && <p>Клиенты не найдены</p>}
    {results.slice(0,limit).map(c => <details key={c.id} className="border-b border-[#EFE7D8] py-3 text-sm">
      <summary className="cursor-pointer">
        <strong>{c.latest.full_name}</strong> · {c.latest.phone} · {formatOrderAmount(c.spent)} с.
        <span className="mt-1 block text-xs">Заказов {c.history.length} · Последний {orderDay(c.latest.created_at)}</span>
      </summary>
      <p className="py-2">Доставлено {c.delivered} · Отменено {c.cancelled} · Средний чек {c.delivered ? formatOrderAmount(c.spent/c.delivered)+' с.' : '—'}</p>
      {c.history.map(o => <button key={o.id} className="block py-2 text-left underline" onClick={()=>open(o)}>
        № {o.id.slice(0,8)} · {o.full_name} · {orderDay(o.created_at)} · {ORDER_STATUS_LABELS[o.status]} · {formatOrderAmount(o.total_amount)} с.
      </button>)}
    </details>)}
    {results.length > limit && <button className="mt-3 underline" onClick={()=>show(limit+20)}>Показать ещё</button>}
  </section>;
}
