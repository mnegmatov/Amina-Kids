import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { fetchReviewInviteProducts, submitPurchaseReview, type ReviewInviteProduct } from '../lib/reviews';

const fieldClass =
  'block w-full mt-1.5 rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/60 px-4 py-3 text-sm text-[#4A3A0B] outline-none focus:border-[#E2A69B] focus:bg-white transition-colors';

export default function ReviewInvitePage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [items, setItems] = useState<ReviewInviteProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sent, setSent] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedRating, setSelectedRating] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(token)) {
      setLoading(false);
      return;
    }
    fetchReviewInviteProducts(token)
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const productId = String(data.get('product'));
    const author = String(data.get('author')).trim();
    const comment = String(data.get('comment') ?? '').trim();
    const rating = Number(data.get('rating'));
    if (!author || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      setError('Укажите имя и выберите оценку.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await submitPurchaseReview(token, productId, author, rating, comment);
      setItems((previous) => previous.filter((item) => item.product_id !== productId));
      setSent(true);
      form.reset();
      setSelectedRating(0);
    } catch (err) {
      setError(
        (err as { code?: string })?.code === '22023'
          ? 'Ссылка или товар больше недоступны для отзыва.'
          : 'Не удалось отправить отзыв. Попробуйте ещё раз.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F1E5] text-[#4A3A0B]">
      <main className="mx-auto max-w-xl px-4 py-10 sm:py-16 space-y-6">
        <div className="flex items-center justify-between">
          <a href="/" className="inline-flex items-center gap-2.5 text-sm font-serif tracking-[0.06em] uppercase text-[#4A3A0B]">
            <img src="/logo-bear.png" alt="AMINA KIDS" className="w-8 h-8 object-contain" width={32} height={32} />
            <span>AMINA KIDS</span>
          </a>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F8EBE8] px-3 py-1 text-[11px] font-semibold text-[#B7766A]">
            <Star className="w-3.5 h-3.5 fill-current" />
            <span>Отзыв</span>
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-serif font-normal text-[#4A3A0B] tracking-tight">Отзыв о покупке</h1>
          <p className="text-xs sm:text-sm text-[#7A695D]">
            Поделитесь впечатлениями о ткани, посадке и качестве — это помогает другим родителям с выбором.
          </p>
        </div>

        {loading && (
          <div className="rounded-[24px] border border-[#EBE3D6] bg-white p-8 text-center text-sm text-[#7A695D]">
            <p role="status">Загружаем товары…</p>
          </div>
        )}

        {loadError && (
          <div className="rounded-[24px] border border-[#E8D1CD] bg-white p-6 text-sm text-[#A14D46]">
            <p role="alert">
              Не удалось загрузить товары.{' '}
              <button
                className="font-semibold underline cursor-pointer"
                onClick={() => {
                  setLoadError(false);
                  setLoading(true);
                  setAttempt((value) => value + 1);
                }}
              >
                Повторить
              </button>
            </p>
          </div>
        )}

        {sent && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-[#CBE7DB] bg-[#E8F5F0] px-4 py-3.5 text-xs sm:text-sm font-semibold text-[#2F7A43]"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Спасибо! Отзыв отправлен на модерацию.</span>
          </div>
        )}

        {!loading && !loadError && !sent && !items.length && (
          <div className="rounded-[24px] border border-[#EBE3D6] bg-white p-8 text-center text-sm text-[#7A695D]">
            <p>Ссылка истекла или для этих товаров уже оставлены отзывы.</p>
          </div>
        )}

        {!loading && items.length > 0 && (
          <form
            onSubmit={submit}
            className="space-y-4 rounded-[26px] border border-[#EBE3D6] bg-white p-6 sm:p-7 shadow-[0_8px_30px_rgba(74,58,11,0.04)]"
          >
            <fieldset disabled={submitting} className="space-y-4">
              <label className="block text-xs font-semibold text-[#7A695D]">
                Товар
                <select name="product" className={fieldClass}>
                  {items.map((item) => (
                    <option key={item.product_id} value={item.product_id}>
                      {item.product_name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-[#7A695D]">
                Имя для публикации
                <input name="author" required maxLength={100} placeholder="Например: Малика" className={fieldClass} />
              </label>

              <fieldset className="space-y-1">
                <legend className="text-xs font-semibold text-[#7A695D]">Оценка</legend>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <label key={rating} className="relative cursor-pointer">
                      <input type="radio" name="rating" value={rating} required
                        checked={selectedRating === rating} onChange={() => setSelectedRating(rating)}
                        aria-label={`${rating} из 5`}
                        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
                      <span className="grid size-11 place-items-center rounded-lg border border-transparent text-[#7A695D] peer-focus-visible:border-[#4A3A0B] peer-focus-visible:ring-2 peer-focus-visible:ring-[#E2A69B]">
                        <Star aria-hidden="true" className={`size-6 ${rating <= selectedRating ? 'fill-[#E2A69B] text-[#A65A4E]' : ''}`} />
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="block text-xs font-semibold text-[#7A695D]">
                Отзыв (необязательно)
                <textarea
                  name="comment"
                  maxLength={2000}
                  rows={4}
                  placeholder="Расскажите о качестве ткани и размере..."
                  className={fieldClass}
                />
              </label>

              {error && (
                <p role="alert" className="rounded-2xl bg-[#FCE9E7] px-3.5 py-2.5 text-xs font-semibold text-[#A14D46]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="w-full sm:w-auto min-h-[46px] rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] px-7 py-3 text-xs font-semibold text-[#F7F1E5] disabled:opacity-60 transition-colors cursor-pointer shadow-xs"
              >
                {submitting ? 'Отправляем…' : 'Отправить отзыв'}
              </button>
            </fieldset>
          </form>
        )}
      </main>
    </div>
  );
}
