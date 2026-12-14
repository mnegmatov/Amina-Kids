import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { fetchAdminProductVariants, saveVariantStock, type AdminVariantRow } from './adminProducts';

export const QuickStock: FC<{
  productId: string;
  productName: string;
  onClose: () => void;
  onSaved: () => void;
}> = ({ productId, productName, onClose, onSaved }) => {
  const [variants, setVariants] = useState<AdminVariantRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [values, setValues] = useState<Record<number, string>>({});
  const panel = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      setVariants(await fetchAdminProductVariants(productId));
      setValues({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить варианты.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [productId]);

  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' });
    void load();
  }, [load]);

  async function save(variant: AdminVariantRow, stock: number) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await saveVariantStock(variant, stock);
      setVariants((rows) =>
        rows?.map((row) => (row.id === variant.id ? { ...row, stock_quantity: stock } : row)) ?? null,
      );
      setMessage('Остаток сохранён.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить остаток.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      ref={panel}
      aria-label="Быстрое изменение остатков"
      className="mb-5 space-y-4 rounded-[22px] border border-[#EBE3D6] bg-white p-5 shadow-[0_8px_24px_rgba(74,58,11,0.05)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE7D8] pb-3.5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#C88B80] block">
            Быстрый склад
          </span>
          <h3 className="font-serif text-lg font-normal text-[#4A3A0B]">Остатки · {productName}</h3>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="min-h-[40px] px-3.5 py-2 rounded-full bg-[#FAF6F0] border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] hover:bg-[#EFE7D8] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            disabled={busy}
            onClick={() => void load()}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>{variants ? 'Обновить варианты' : 'Загрузить варианты'}</span>
          </button>
          <button
            type="button"
            className="min-h-[40px] px-3.5 py-2 rounded-full bg-white border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] hover:text-[#4A3A0B] inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            disabled={busy}
            onClick={onClose}
          >
            <X className="w-3.5 h-3.5" />
            <span>Закрыть остатки</span>
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl bg-[#FCE9E7] px-3.5 py-2.5 text-xs font-semibold text-[#A14D46]">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-2xl bg-[#E8F5F0] px-3.5 py-2.5 text-xs font-semibold text-[#2F7A43]">
          {message}
        </p>
      )}

      {variants?.length === 0 && (
        <p className="text-xs text-[#7A695D] py-2">У товара пока нет вариантов.</p>
      )}

      <div className="space-y-2.5">
        {variants?.map((variant) => {
          const value = values[variant.id] ?? String(variant.stock_quantity);
          const stock = Number(value);
          const unchanged = value === '' || stock === variant.stock_quantity;
          return (
            <form
              key={variant.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FAF6F0]/70 border border-[#EFE7D8] px-4 py-2.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (
                  !busy &&
                  value !== '' &&
                  Number.isInteger(stock) &&
                  stock >= 0 &&
                  stock <= 2147483647 &&
                  stock !== variant.stock_quantity
                ) {
                  void save(variant, stock);
                }
              }}
            >
              <label className="flex flex-1 items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-[#4A3A0B]">
                <span className="inline-flex items-center gap-2.5">
                  <span
                    className="w-4 h-4 rounded-full border border-[#4A3A0B]/20 shrink-0"
                    style={{ backgroundColor: variant.color_hex || '#E2A69B' }}
                    aria-hidden="true"
                  />
                  <span>
                    {variant.color_name} · {variant.size}
                  </span>
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  max={2147483647}
                  step={1}
                  value={value}
                  onChange={(event) => {
                    const next = event.target.value;
                    setValues((current) => ({ ...current, [variant.id]: next }));
                  }}
                  className="w-24 rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-center text-sm font-semibold text-[#4A3A0B] outline-none focus:border-[#E2A69B]"
                />
              </label>

              <button
                type="submit"
                className="min-h-[40px] rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] px-4 py-2 text-xs font-semibold text-[#F7F1E5] disabled:opacity-40 transition-colors cursor-pointer"
                disabled={busy || unchanged}
              >
                Сохранить остаток
              </button>
            </form>
          );
        })}
      </div>
    </section>
  );
};
