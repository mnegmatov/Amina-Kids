import { useState, type FormEvent } from 'react';
import { saveProductCollection, type ProductCollection } from '../../lib/collections';
import { uploadProductImage } from './productImages';

const fieldClass = 'w-full rounded-xl border border-[#E8E0D5] bg-white px-3 py-2 text-sm';

export function AdminCollections({ collections, onSaved }: {
  collections: ProductCollection[];
  onSaved: () => Promise<void>;
}) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileVersion, setFileVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const current = collections.find((collection) => collection.id === id);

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
      await saveProductCollection(id || null, name.trim(), cover);
      await onSaved();
      setFile(null);
      setFileVersion((version) => version + 1);
      if (!id) setName('');
      setMessage('Коллекция сохранена.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось сохранить коллекцию.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="mb-5 rounded-2xl border border-[#EBE3D6] bg-white p-4">
      <summary className="cursor-pointer font-semibold">Коллекции</summary>
      <form className="mt-4 grid max-w-xl gap-3" onSubmit={submit}>
        <label className="grid gap-1 text-xs">
          Коллекция
          <select className={fieldClass} value={id} disabled={saving} onChange={(event) => {
            const next = event.target.value;
            setId(next);
            setName(collections.find((collection) => collection.id === next)?.name ?? '');
            setFile(null);
            setFileVersion((version) => version + 1);
            setMessage('');
          }}>
            <option value="">Новая коллекция</option>
            {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs">
          Название
          <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} disabled={saving} />
        </label>
        <label className="grid gap-1 text-xs">
          Обложка
          <input key={fileVersion} className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)} required={!current} disabled={saving} />
        </label>
        {current && <img src={current.cover_url} alt={current.name} className="h-20 w-32 rounded-xl object-cover" />}
        <button type="submit" className="justify-self-start rounded-full bg-[#4A3A0B] px-4 py-2 text-sm text-white disabled:opacity-50" disabled={saving}>
          {saving ? 'Сохраняем…' : 'Сохранить коллекцию'}
        </button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </form>
    </details>
  );
}
