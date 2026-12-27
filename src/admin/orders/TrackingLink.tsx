import { useState, type FC } from 'react';
import { supabase } from '../../lib/supabase';

export const TrackingLink: FC<{orderId: string}> = ({orderId}) => {
  const [link,setLink] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);

  async function change(revoke: boolean) {
    if (!window.confirm(revoke ? 'Отключить ссылку покупателя?' : 'Создать новую ссылку на 60 дней? Прежняя перестанет работать.')) return;
    setBusy(true);
    setLink('');
    setMessage('');
    try {
      const {data,error} = await supabase.rpc('manage_tracking_link', {p_order: orderId, p_revoke: revoke});
      if (error || (!revoke && typeof data !== 'string')) throw new Error();
      if (revoke) setMessage('Ссылка отключена');
      else setLink(location.origin + '/track#' + data);
    } catch {
      setMessage('Не удалось изменить ссылку. Проверьте права и подключение.');
    } finally { setBusy(false); }
  }
  return <section className="my-3 rounded-2xl bg-[#FAF6F0] p-4 text-xs text-[#4A3A0B]">
    <strong>Отслеживание заказа</strong>
    <p className="mt-1">Только для покупателя. Новая ссылка заменит прежнюю.</p>
    <div className="flex flex-wrap gap-4">
      <button disabled={busy} className="min-h-11 underline" onClick={()=>change(false)}>Новая ссылка</button>
      <button disabled={busy} className="min-h-11 underline" onClick={()=>change(true)}>Отключить ссылку</button>
    </div>
    {link && <input readOnly value={link} aria-label="Личная ссылка заказа" className="w-full rounded-xl bg-white p-3" onFocus={e=>e.target.select()} />}
    <p role="status">{message}</p>
  </section>;
}
