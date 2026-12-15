import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FolderHeart, ImageOff, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import {
  deleteProductCollection,
  saveProductCollection,
  type ProductCollection,
} from '../../lib/collections';
import {
  PRODUCT_PHOTO_ACCEPT,
  deleteUnusedProductImage,
  prepareProductPhoto,
  removeOrphanUploadedImage,
  uploadProductImage,
} from './productImages';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { useFocusTrap } from '../../utils/useFocusTrap';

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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [fileVersion, setFileVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const savingRef = useRef(false);
  const deletingRef = useRef(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const current = collections.find((collection) => collection.id === id);

  useBodyScrollLock(confirmDeleteOpen);
  useFocusTrap(confirmDeleteOpen, deleteDialogRef, () => {
    if (!deleting) setConfirmDeleteOpen(false);
  });

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!confirmDeleteOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) setConfirmDeleteOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteOpen, deleting]);

  const clearSelectedFile = () => {
    setFile(null);
    setFileVersion((version) => version + 1);
  };

  const selectCollection = (nextId: string) => {
    setId(nextId);
    const selection = collections.find((collection) => collection.id === nextId);
    setName(selection?.name ?? '');
    setHomeVisible(selection?.home_visible ?? false);
    setHomeTitle(selection?.home_title ?? '');
    setHomeIds(selection?.home_product_ids ?? []);
    setFile(null);
    setRemoveCover(false);
    setFileVersion((version) => version + 1);
    setMessage('');
    setErrorMessage('');
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || deletingRef.current || !name.trim()) return;
    savingRef.current = true;
    setSaving(true);
    setMessage('');
    setErrorMessage('');

    const previousCoverUrl = current?.cover_url ?? null;
    let uploadedCoverUrl: string | null = null;

    try {
      let nextCover: string | null = removeCover ? null : previousCoverUrl;
      if (file) {
        const prepared = await prepareProductPhoto(file);
        uploadedCoverUrl = await uploadProductImage(prepared, 'collections');
        nextCover = uploadedCoverUrl;
      }

      const includeHome =
        current?.home_visible !== undefined || homeVisible || homeTitle.trim() !== '' || homeIds.length > 0;

      await saveProductCollection(
        id || null,
        name.trim(),
        nextCover,
        includeHome
          ? {
              home_visible: homeVisible,
              home_title: homeTitle.trim() || null,
              home_product_ids: homeIds,
            }
          : undefined,
      );

      if (previousCoverUrl && previousCoverUrl !== nextCover) {
        await deleteUnusedProductImage(previousCoverUrl);
      }

      await onSaved();
      clearSelectedFile();
      setRemoveCover(false);
      if (!id) {
        setName('');
        setHomeVisible(false);
        setHomeTitle('');
        setHomeIds([]);
      }
      setMessage('Коллекция сохранена.');
    } catch (error) {
      if (uploadedCoverUrl) {
        await removeOrphanUploadedImage(uploadedCoverUrl).catch(() => {});
      }
      setErrorMessage(error instanceof Error ? error.message : 'Не удалось сохранить коллекцию.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleDeleteCollection() {
    if (!current || deletingRef.current || savingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setMessage('');
    setErrorMessage('');
    try {
      const result = await deleteProductCollection(current.id);
      setConfirmDeleteOpen(false);
      if (!result.deleted) {
        selectCollection('');
        await onSaved();
        setMessage(
          result.reason === 'not_found'
            ? 'Коллекция уже была удалена в другой вкладке. Список обновлён.'
            : 'Коллекция не найдена в базе. Список обновлён, повторите попытку при необходимости.',
        );
        return;
      }
      if (result.removed_cover_url) {
        await deleteUnusedProductImage(result.removed_cover_url);
      }
      selectCollection('');
      await onSaved();
      setMessage(
        result.moved_to_catalog > 0
          ? `Коллекция удалена. Товары (${result.moved_to_catalog}) сохранены и перенесены в общий каталог.`
          : 'Коллекция удалена. Все товары и заказы сохранены.',
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Не удалось удалить коллекцию.');
      setConfirmDeleteOpen(false);
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }

  const displayedCoverUrl = previewUrl ?? (removeCover ? null : current?.cover_url ?? null);

  return (
    <details className="mb-5 rounded-[22px] border border-[#EBE3D6] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] group">
      <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[#C88B80] inline-flex items-center justify-center shrink-0">
            <FolderHeart className="w-4 h-4" />
          </span>
          <div>
            <span className="font-serif text-base font-normal text-[#4A3A0B] block leading-tight">Коллекции</span>
            <span className="text-[11px] text-[#7A695D]">Подборки, обложки и карусели для витрины</span>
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
                  {collection.cover_url ? (
                    <img
                      src={collection.cover_url}
                      alt={collection.name}
                      className="w-full h-16 rounded-xl object-cover bg-[#FAF6F0] mb-1.5"
                    />
                  ) : (
                    <div className="w-full h-16 rounded-xl bg-[#FAF6F0] border border-[#EFE7D8] text-[#C88B80] flex flex-col items-center justify-center mb-1.5">
                      <ImageOff className="w-4 h-4" />
                    </div>
                  )}
                  <span className="block text-xs font-semibold text-[#4A3A0B] truncate px-0.5">
                    {collection.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Edit / Create Collection Form */}
        <form className="rounded-2xl bg-[#FAF6F0]/70 border border-[#EFE7D8] p-4 grid gap-3" onSubmit={submit}>
          <label className="grid gap-1 text-xs font-semibold text-[#7A695D]">
            Коллекция
            <select
              className={fieldClass}
              value={id}
              disabled={saving || deleting}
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
              disabled={saving || deleting}
              placeholder="Например: Весна–Лето"
            />
          </label>

          <div className="grid gap-2">
            <label className="grid gap-1 text-xs font-semibold text-[#7A695D]">
              Обложка
              <span className="flex items-center gap-2 rounded-2xl border border-dashed border-[#D8CBB9] bg-white px-3.5 py-2.5 text-xs text-[#4A3A0B]">
                <Upload className="w-3.5 h-3.5 text-[#C88B80] shrink-0" />
                <input
                  key={fileVersion}
                  className="w-full text-xs text-[#7A695D] file:mr-2 file:rounded-full file:border-0 file:bg-[#FAF6F0] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#4A3A0B]"
                  type="file"
                  accept={PRODUCT_PHOTO_ACCEPT}
                  onChange={(event) => {
                    const chosen = event.target.files?.[0] ?? null;
                    setFile(chosen);
                    if (chosen) setRemoveCover(false);
                    setErrorMessage('');
                  }}
                  disabled={saving || deleting}
                />
              </span>
            </label>

            {displayedCoverUrl ? (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white border border-[#EBE3D6] p-2.5">
                <img
                  src={displayedCoverUrl}
                  alt={name || current?.name || 'Предпросмотр обложки'}
                  className="h-16 w-24 rounded-xl object-cover border border-[#EBE3D6] shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className="block text-[11px] font-medium text-[#7A695D]">
                    {previewUrl ? 'Предпросмотр новой обложки (ещё не сохранено)' : 'Текущая обложка подборки'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {previewUrl && (
                      <button
                        type="button"
                        disabled={saving || deleting}
                        onClick={clearSelectedFile}
                        className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] border border-[#E6DDD0] px-2.5 py-1 text-[11px] font-semibold text-[#4A3A0B] hover:bg-[#EFE7D8] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Отменить выбор</span>
                      </button>
                    )}
                    {!previewUrl && current?.cover_url && (
                      <button
                        type="button"
                        disabled={saving || deleting}
                        onClick={() => setRemoveCover(true)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#FCE9E7] px-2.5 py-1 text-[11px] font-semibold text-[#A14D46] hover:bg-[#F7D7D4] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Удалить обложку</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/70 border border-[#EFE7D8] px-3 py-2.5 text-[11px] text-[#7A695D]">
                <span>{removeCover ? 'Обложка будет удалена после сохранения' : 'Коллекция без обложки (покажется аккуратная заглушка)'}</span>
                {removeCover && current?.cover_url && (
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => setRemoveCover(false)}
                    className="inline-flex items-center gap-1 font-semibold text-[#4A3A0B] underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Вернуть обложку</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <fieldset className="space-y-2 rounded-xl border border-[#E6DDD0] p-3 text-xs" disabled={saving || deleting}>
            <legend className="px-1 font-bold">Карусель на главной</legend>
            <label className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                checked={homeVisible}
                onChange={(event) => setHomeVisible(event.target.checked)}
              />
              Показывать карусель
            </label>
            <label className="block">
              Заголовок карусели
              <input
                className={fieldClass}
                value={homeTitle}
                maxLength={100}
                placeholder={name || 'Название коллекции'}
                onChange={(event) => setHomeTitle(event.target.value)}
              />
            </label>
            <label className="block">
              Добавить товар в карусель
              <select
                className={fieldClass}
                value=""
                disabled={homeIds.length >= 24}
                onChange={(event) => {
                  const productId = event.target.value;
                  if (productId) setHomeIds((ids) => [...ids, productId]);
                }}
              >
                <option value="">Выберите товар</option>
                {eligible
                  .filter((product) => !homeIds.includes(product.id))
                  .map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
              </select>
            </label>
            {homeIds.map((productId, index) => (
              <div key={productId} className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2">
                <span className="flex-1">
                  {products.find((p) => p.id === productId)?.name ?? productId}
                  {!eligible.some((p) => p.id === productId) && ' · скрыт'}
                </span>
                {[-1, 1].map((offset) => (
                  <button
                    key={offset}
                    type="button"
                    className="min-h-9 underline"
                    disabled={index + offset < 0 || index + offset >= homeIds.length}
                    onClick={() =>
                      setHomeIds((ids) => {
                        const next = [...ids];
                        [next[index], next[index + offset]] = [next[index + offset], next[index]];
                        return next;
                      })
                    }
                  >
                    {offset < 0 ? 'Выше' : 'Ниже'}
                  </button>
                ))}
                <button
                  type="button"
                  className="min-h-9 underline"
                  onClick={() => setHomeIds((ids) => ids.filter((item) => item !== productId))}
                >
                  Убрать
                </button>
              </div>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="submit"
              className="min-h-[42px] rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] px-5 py-2 text-xs font-semibold text-[#F7F1E5] disabled:opacity-50 transition-colors cursor-pointer"
              disabled={saving || deleting}
            >
              {saving ? 'Сохраняем…' : 'Сохранить коллекцию'}
            </button>

            {current && (
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => setConfirmDeleteOpen(true)}
                className="min-h-[42px] rounded-full bg-[#FCE9E7] hover:bg-[#F7D7D4] px-4 py-2 text-xs font-semibold text-[#A14D46] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Удалить коллекцию</span>
              </button>
            )}
          </div>

          {message && (
            <p role="status" className="text-xs font-semibold text-[#2F7A43]">
              {message}
            </p>
          )}
          {errorMessage && (
            <p role="alert" className="text-xs font-semibold text-[#A14D46]">
              {errorMessage}
            </p>
          )}
        </form>
      </div>

      {confirmDeleteOpen && current && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-safe" role="presentation">
          <div
            className="fixed inset-0 bg-[#4A3A0B]/35 backdrop-blur-sm"
            onClick={() => (deleting ? null : setConfirmDeleteOpen(false))}
            role="presentation"
          />
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-collection-dialog-title"
            className="relative z-10 w-full max-w-sm bg-white rounded-[24px] shadow-2xl p-6 border border-[#EBE3D6] space-y-4"
          >
            <h3 id="delete-collection-dialog-title" className="font-serif text-lg font-normal text-[#4A3A0B]">
              Удалить коллекцию «{current.name}»?
            </h3>
            <p className="text-xs text-[#7A695D] leading-relaxed">
              Сами товары, их фотографии, заказы и история продаж останутся нетронутыми. Товары, которые были привязаны только к этой коллекции, автоматически станут видны в общем каталоге.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                disabled={deleting}
                className="min-h-[42px] px-4 py-2 border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] rounded-full hover:bg-[#FAF6F0] cursor-pointer disabled:opacity-50"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteCollection()}
                disabled={deleting}
                className="min-h-[42px] px-5 py-2 bg-[#A14D46] hover:bg-[#8B3E38] text-white text-xs font-semibold rounded-full cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Удаляем…' : 'Подтвердить удаление'}
              </button>
            </div>
          </div>
        </div>
      )}
    </details>
  );
}
