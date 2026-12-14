import { useState, type FormEvent } from 'react';
import { FolderHeart, Plus, Upload } from 'lucide-react';
import { saveProductCollection, type ProductCollection } from '../../lib/collections';
import { uploadProductImage } from './productImages';

const fieldClass =
  'w-full rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/60 px-3.5 py-2.5 text-sm text-[#4A3A0B] outline-none focus:border-[#E2A69B] focus:bg-white transition-colors';

export function AdminCollections({
  collections,
  products,
  onSaved,
}: {
  collections: ProductCollection[];
  products: { id: string; name: string; archived_at?: string | null; show_on_home?: boolean }[];
  onSaved: () => Promise<void>;
}) {
  const [homeVisible, setHomeVisible] = useState(false);
  const [homeTitle, setHomeTitle] = useState('');
  const [homeIds, setHomeIds] = useState<string[]>([]);
  const eligible = products.filter((p) => !p.archived_at && p.show_on_home !== false);
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileVersion, setFileVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const current = collections.find((collection) => collection.id === id);

  const selectCollection = (nextId: string) => {
    setId(nextId);
    const selection = collections.find((collection) => collection.id === nextId);
    setName(selection?.name ?? '');
    setHomeVisible(selection?.home_visible ?? false);
    setHomeTitle(selection?.home_title ?? '');
    setHomeIds(selection?.home_product_ids ?? []);
    setFile(null);
    setFileVersion((version) => version + 1);
    setMessage('');
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    if (file && (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setMessage('Выберите JPG, PNG или WebP до 5 МБ.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const cover = file ? await uploadProductImage(file, 'collections') : current?.cover_url;
      if (!cover) throw new Error('Добавьте обложку коллекции.');
      await saveProductCollection(id || null, name.trim(), cover, current?.home_visible !== undefined || homeVisible || homeTitle || homeIds.length
        ? { home_visible: homeVisible, home_title: homeTitle.trim() || null, home_product_ids: homeIds } : undefined);
      await onSaved();
      setFile(null);
      setFileVersion((version) => version + 1);
      if (!id) selectCollection('');
      setMessage('Коллекция сохранена.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить коллекцию.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="mb-5 rounded-[22px] border border-[#EBE3D6] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] group">
      <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
            <FolderHeart className="w-4 h-4" />
          </span>
          <div>
            <span className="font-serif text-base font-normal text-[#4A3A0B] block leading-tight">Коллекции</span>
            <span className="text-[11px] text-[#7A695D]">Подборки и обложки для витрины</span>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#FAF6F0] border border-[#EFE7D8] text-[11px] font-semibold text-[#4A3A0B]">
          {collections.length > 0 ? `${collections.length} шт.` : 'Создать'}
        </span>
      </summary>

      <div className="mt-5 pt-4 border-t border-[#EFE7D8] grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5 items-start">
        {/* Visual Gallery Strip of Existing Collections */}
        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#7A695D]">
            Быстрый выбор подборки
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => selectCollection('')}
              className={`rounded-2xl border p-3 text-left transition-all cursor-pointer flex flex-col justify-between min-h-[104px] ${
                !id
                  ? 'border-[#4A3A0B] bg-[#FAF6F0] shadow-xs'
                  : 'border-dashed border-[#D8CBB9] bg-[#FAF6F0]/40 hover:bg-[#FAF6F0]'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-white border border-[#E6DDD0] text-[#4A3A0B] inline-flex items-center justify-center">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-semibold text-[#4A3A0B]">Новая подборка</span>
            </button>

            {collections.map((collection) => {
              const selected = collection.id === id;
              return (
                <button
                  key={collection.id}
                  type="button"
                  onClick={() => selectCollection(collection.id)}
                  className={`rounded-2xl border p-2 text-left transition-all cursor-pointer overflow-hidden ${
                    selected
                      ? 'border-[#4A3A0B] bg-[#FAF6F0] ring-1 ring-[#4A3A0B]'
                      : 'border-[#EBE3D6] bg-white hover:border-[#C88B80]'
                  }`}
                >
                  <img
                    src={collection.cover_url}
                    alt={collection.name}
                    className="w-full h-16 rounded-xl object-cover bg-[#FAF6F0] mb-1.5"
                  />
                  <span className="block text-xs font-semibold text-[#4A3A0B] truncate px-0.5">
                    {collection.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Edit/Create Form */}
        <form className="rounded-2xl bg-[#FAF6F0]/70 border border-[#EFE7D8] p-4 grid gap-3" onSubmit={submit}>
          <label className="grid gap-1 text-xs font-semibold text-[#7A695D]">
            Коллекция
            <select
              className={fieldClass}
              value={id}
              disabled={saving}
              onChange={(event) => selectCollection(event.target.value)}
            >
              <option value="">Новая коллекция</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-xs font-semibold text-[#7A695D]">
            Название
            <input
              className={fieldClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              disabled={saving}
              placeholder="Например: Весна–Лето"
            />
          </label>

          <label className="grid gap-1 text-xs font-semibold text-[#7A695D]">
            Обложка
            <span className="flex items-center gap-2 rounded-2xl border border-dashed border-[#D8CBB9] bg-white px-3.5 py-2.5 text-xs text-[#4A3A0B]">
              <Upload className="w-3.5 h-3.5 text-[#C88B80] shrink-0" />
              <input
                key={fileVersion}
                className="w-full text-xs text-[#7A695D] file:mr-2 file:rounded-full file:border-0 file:bg-[#FAF6F0] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#4A3A0B]"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                required={!current}
                disabled={saving}
              />
            </span>
          </label>

          {current && (
            <div className="flex items-center gap-3 pt-1">
              <img src={current.cover_url} alt={current.name} className="h-16 w-24 rounded-xl object-cover border border-[#EBE3D6]" />
              <span className="text-[11px] text-[#7A695D]">Текущая обложка подборки</span>
            </div>
          )}

          <fieldset className="space-y-2 rounded-xl border border-[#E6DDD0] p-3 text-xs" disabled={saving}>
            <legend className="px-1 font-bold">Карусель на главной</legend>
            <label className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={homeVisible}
              onChange={(event) => setHomeVisible(event.target.checked)} />Показывать карусель</label>
            <label className="block">Заголовок карусели
              <input className={fieldClass} value={homeTitle} maxLength={100} placeholder={name || 'Название коллекции'}
                onChange={(event) => setHomeTitle(event.target.value)} />
            </label>
            <label className="block">Добавить товар в карусель
              <select className={fieldClass} value="" disabled={homeIds.length >= 24} onChange={(event) => {
                const productId = event.target.value;
                if (productId) setHomeIds((ids) => [...ids, productId]);
              }}>
                <option value="">Выберите товар</option>
                {eligible.filter((product) => !homeIds.includes(product.id)).map((product) =>
                  <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
            </label>
            {homeIds.map((productId, index) => (
              <div key={productId} className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2">
                <span className="flex-1">{products.find((p) => p.id === productId)?.name ?? productId}{!eligible.some((p) => p.id === productId) && ' · скрыт'}</span>
                {[-1, 1].map((offset) => <button key={offset} type="button" className="min-h-9 underline"
                  disabled={index + offset < 0 || index + offset >= homeIds.length}
                  onClick={() => setHomeIds((ids) => {
                    const next = [...ids];
                    [next[index], next[index + offset]] = [next[index + offset], next[index]];
                    return next;
                  })}>{offset < 0 ? 'Выше' : 'Ниже'}</button>)}
                <button type="button" className="min-h-9 underline" onClick={() => setHomeIds((ids) => ids.filter((id) => id !== productId))}>Убрать</button>
              </div>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              className="min-h-[42px] rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] px-5 py-2 text-xs font-semibold text-[#F7F1E5] disabled:opacity-50 transition-colors cursor-pointer"
              disabled={saving}
            >
              {saving ? 'Сохраняем…' : 'Сохранить коллекцию'}
            </button>
            {message && (
              <p role="status" className="text-xs font-semibold text-[#2F7A43]">
                {message}
              </p>
            )}
          </div>
        </form>
      </div>
    </details>
  );
}
