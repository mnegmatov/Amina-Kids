import { useState, type FC } from 'react';
import { Copy, Link2, Star } from 'lucide-react';
import { issueReviewInvite } from '../../lib/reviews';

export const OrderReviewInvite: FC<{ orderId: string }> = ({ orderId }) => {
  const [link, setLink] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setMessage('');
    try {
      setLink(await issueReviewInvite(orderId));
    } catch (error) {
      setMessage(
        (error as { code?: string })?.code === '22023'
          ? 'Нет товаров, доступных для отзыва.'
          : 'Не удалось создать ссылку. Попробуйте ещё раз.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-3 space-y-2.5 rounded-2xl border border-[#EBE3D6] bg-[#FAF6F0] p-4 text-xs text-[#4A3A0B]">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
          <Star className="w-3.5 h-3.5" />
        </span>
        <h3 className="font-bold text-[#4A3A0B]">Отзыв после покупки</h3>
      </div>
      <p className="text-[#7A695D] leading-relaxed">
        Передайте ссылку покупателю. Она действует 30 дней. Выпуск новой ссылки отключит предыдущую.
      </p>
      {!link && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void create()}
          className="min-h-[40px] px-4 py-2 rounded-full bg-white border border-[#E6DDD0] hover:border-[#4A3A0B] text-xs font-semibold text-[#4A3A0B] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <Link2 className="w-3.5 h-3.5 text-[#C88B80]" />
          <span>{busy ? 'Создаём…' : 'Создать ссылку для отзыва'}</span>
        </button>
      )}
      {link && (
        <div className="space-y-2">
          <input
            aria-label="Ссылка для отзыва"
            readOnly
            value={link}
            className="block w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-xs text-[#4A3A0B] outline-none focus:border-[#E2A69B]"
            onFocus={(event) => event.target.select()}
          />
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setMessage('Ссылка скопирована.');
              } catch {
                setMessage('Выделите ссылку и скопируйте вручную.');
              }
            }}
            className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Скопировать ссылку</span>
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="text-xs font-semibold text-[#2F7A43]">
          {message}
        </p>
      )}
    </section>
  );
};
