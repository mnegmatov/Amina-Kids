import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatOrderAmount } from '../utils/format';

interface Purchase {
  number: string;
  status: string;
  method: string;
  created: string;
  discount: number;
  delivery: number;
  total: number;
  items: {name: string; color: string; size: string; quantity: number; total: number}[];
}

export default function TrackingPage() {
  const [order, setOrder] = useState<Purchase>();
  const [error, setError] = useState('');
  const [copy, setCopy] = useState('');
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    const token = location.hash.slice(1);
    async function load() {
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(token)) {
        setError('Проверьте ссылку на заказ.');
        return;
      }
      const {data, error} = await supabase.rpc('track_purchase', {p_token: token});
      if (!active) return;
      setOrder(data || undefined);
      setError(error ? 'Не удалось обновить заказ.' : !data ? 'Ссылка недействительна или срок её действия истёк.' : '');
    }
    void load();
    const update = () => { if (!document.hidden) refresh(n => n + 1); };
    const timer = window.setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [revision]);

  const pickup = ['pickup','showroom'].includes(order?.method ?? '');
  const stages = [
    ['pending','Заказ принят'], ['confirmed','Подтверждён'], ['packing','Собирается'],
    ...(!pickup || order?.status === 'shipped' ? [['shipped',pickup ? 'Готов к выдаче' : 'Передан курьеру']] : []),
    ['delivered',pickup ? 'Выдан' : 'Доставлен'],
  ];
  const current = stages.findIndex(([key]) => key === order?.status);
  return <main className="min-h-screen bg-[#FAF6F0] px-4 py-10 text-[#4A3A0B] print:bg-white">
    <article className="mx-auto max-w-lg rounded-3xl bg-white p-6 shadow-sm print:shadow-none">
      <a href="/" className="font-serif tracking-widest">AMINA KIDS</a>
      {order ? <>
        <h1 className="mt-6 font-serif text-3xl">Заказ № {order.number}</h1>
        <p className="text-sm">{new Date(order.created).toLocaleDateString('ru-RU', {timeZone:'Asia/Dushanbe'})} · {pickup ? 'Самовывоз' : 'Доставка'}</p>
        {current < 0 ? <p className="my-5 font-semibold">{order.status === 'cancelled' ? 'Заказ отменён' : 'Статус уточняется'}</p> :
          <ol className="my-6 space-y-2 rounded-2xl bg-[#FAF6F0] p-4">
            {stages.map(([key,label],i) => <li key={key} aria-current={i===current ? 'step' : undefined}
              className={i===current ? 'font-bold' : 'text-[#796855]'}>{i<current ? '✓' : i===current ? '●' : '○'}　{label}</li>)}
          </ol>}
        {order.items.map((item,i) => <div key={i} className="flex justify-between gap-3 border-b border-[#EFE7D8] py-3">
          <div>{item.name}<p className="text-sm">{item.color} · {item.size} · {item.quantity} шт.</p></div>
          <span>{formatOrderAmount(item.total)} с.</span>
        </div>)}
        <div className="my-4 space-y-2 text-sm">
          {order.discount > 0 && <p>Скидка −{formatOrderAmount(order.discount)} с.</p>}
          {!pickup && <p>Доставка {formatOrderAmount(order.delivery)} с.</p>}
          <p className="text-xl font-semibold">Итого {formatOrderAmount(order.total)} с.</p>
          <p>Подтверждение заказа не подтверждает оплату.</p>
        </div>
        <div className="space-y-3 print:hidden">
          <button className="w-full rounded-full bg-[#4A3A0B] p-3 text-white" onClick={async () => {
            try { await navigator.clipboard.writeText(location.href); setCopy('Личная ссылка скопирована'); }
            catch { setCopy('Скопируйте ссылку из адресной строки'); }
          }}>Скопировать личную ссылку</button>
          <p role="status" className="text-xs">{copy || 'У кого есть ссылка, тот видит состав и статус заказа.'}</p>
          <button className="underline" onClick={() => window.print()}>Печать / Сохранить в PDF</button>
        </div>
      </> : <p role="status" className="my-6">{error || 'Загружаем заказ…'}</p>}
      <button className="mt-4 block underline print:hidden" onClick={() => refresh(n=>n+1)}>Обновить статус</button>
    </article>
  </main>;
}
