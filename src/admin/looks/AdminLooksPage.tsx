import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  ImageOff,
  Laptop,
  Pencil,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AdminShell } from '../AdminShell';
import type { Product } from '../../types';
import { fetchProductsFromSupabase } from '../../lib/products';
import {
  deleteAdminShopLook,
  fetchAdminShopLooks,
  saveAdminShopLook,
  setActiveShopLook,
  toggleShopLookPublished,
  type ShopLook,
} from '../../lib/shopLooks';
import {
  PRODUCT_PHOTO_ACCEPT,
  deleteUnusedProductImage,
  prepareProductPhoto,
  readImageDimensions,
  removeOrphanUploadedImage,
  uploadProductImage,
} from '../products/productImages';
import { clampPercent } from '../../lib/lookGeometry';
import { ShopTheLook } from '../../components/ShopTheLook';
import { LookCanvasEditor, type EditorLookPin } from './LookCanvasEditor';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { describeAdminError } from '../../lib/adminErrors';

interface AdminLooksPageProps {
  user?: User | null;
}

type ViewMode = { mode: 'list' } | { mode: 'edit'; look: ShopLook | null };
type PreviewTab = 'editor' | 'mobile' | 'desktop';

const fieldClass =
  'mt-1.5 block w-full min-w-0 rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/60 px-3.5 py-2.5 text-sm text-[#4A3A0B] outline-none focus:border-[#E2A69B] focus:bg-white transition-colors';

export const AdminLooksPage: React.FC<AdminLooksPageProps> = ({ user }) => {
  const [looks, setLooks] = useState<ShopLook[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [view, setView] = useState<ViewMode>({ mode: 'list' });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDeleteLook, setPendingDeleteLook] = useState<ShopLook | null>(null);
  const [deleting, setDeleting] = useState(false);
  const savingRef = useRef(false);
  const deletingRef = useRef(false);
  const busyRef = useRef(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);

  // Editor state
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [isActive, setIsActive] = useState(false);
  const [sortOrder, setSortOrder] = useState(0);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [fileVersion, setFileVersion] = useState(0);
  const [imageWidth, setImageWidth] = useState<number | null>(null);
  const [imageHeight, setImageHeight] = useState<number | null>(null);
  const [pins, setPins] = useState<EditorLookPin[]>([]);
  const [selectedPinKey, setSelectedPinKey] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('editor');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useBodyScrollLock(Boolean(pendingDeleteLook));
  useFocusTrap(Boolean(pendingDeleteLook), deleteDialogRef, () => {
    if (!deleting) setPendingDeleteLook(null);
  });

  useEffect(() => {
    if (!pendingDeleteLook) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) setPendingDeleteLook(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteLook, deleting]);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [looksList, catalogProducts] = await Promise.all([
        fetchAdminShopLooks(),
        fetchProductsFromSupabase(true),
      ]);
      setLooks(looksList);
      setProducts(catalogProducts);
    } catch (err) {
      setError(
        describeAdminError(err, 'Не удалось загрузить образы.', {
          missingTableMessage:
            'Таблицы образов не найдены. Администратору нужно применить SQL-миграцию supabase-shop-looks.sql.',
          permissionMessage:
            'Недостаточно прав для просмотра образов. Проверьте admin_users и RLS-политики образов.',
        }),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  useEffect(() => {
    if (!selectedFile) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(url);
    void readImageDimensions(selectedFile).then((dims) => {
      if (dims) {
        setImageWidth(dims.width);
        setImageHeight(dims.height);
      }
    });
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const openEditor = (look: ShopLook | null) => {
    setFormError('');
    setPreviewTab('editor');
    setSelectedFile(null);
    setRemoveImage(false);
    setFileVersion((v) => v + 1);

    if (look) {
      setTitle(look.title);
      setSubtitle(look.subtitle ?? '');
      setIsPublished(look.is_published);
      setIsActive(look.is_active);
      setSortOrder(look.sort_order);
      setExistingImageUrl(look.image_url);
      setImageWidth(look.image_width);
      setImageHeight(look.image_height);
      const nextPins: EditorLookPin[] = look.pins.map((pin) => ({
        key: pin.id || crypto.randomUUID(),
        id: pin.id,
        product_id: pin.product_id,
        color_name: pin.color_name,
        label: pin.label,
        x_percent: pin.x_percent,
        y_percent: pin.y_percent,
        sort_order: pin.sort_order,
      }));
      setPins(nextPins);
      setSelectedPinKey(nextPins[0]?.key ?? null);
    } else {
      setTitle('');
      setSubtitle('');
      setIsPublished(true);
      setIsActive(looks.length === 0);
      setSortOrder(looks.length);
      setExistingImageUrl(null);
      setImageWidth(null);
      setImageHeight(null);
      setPins([]);
      setSelectedPinKey(null);
    }
    setView({ mode: 'edit', look });
  };

  const backToList = () => {
    setFormError('');
    setView({ mode: 'list' });
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setFileVersion((v) => v + 1);
  };

  const activeImageUrl = filePreviewUrl ?? (removeImage ? null : existingImageUrl);

  const handleAddPin = (xPercent: number, yPercent: number) => {
    const firstProduct = products.find((product) => !product.archived);
    if (!firstProduct) {
      setFormError('В каталоге пока нет активных товаров для привязки. Восстановите товар из архива или создайте новый.');
      return;
    }
    const key = crypto.randomUUID();
    const newPin: EditorLookPin = {
      key,
      product_id: firstProduct.id,
      color_name: null,
      label: firstProduct.subcategory || firstProduct.name,
      x_percent: xPercent,
      y_percent: yPercent,
      sort_order: pins.length + 1,
    };
    setPins((current) => [...current, newPin]);
    setSelectedPinKey(key);
    setFormError('');
  };

  const handleMovePin = (key: string, xPercent: number, yPercent: number) => {
    setPins((current) =>
      current.map((pin) =>
        pin.key === key ? { ...pin, x_percent: xPercent, y_percent: yPercent } : pin,
      ),
    );
    setSelectedPinKey(key);
  };

  const updateSelectedPin = (patch: Partial<EditorLookPin>) => {
    if (!selectedPinKey) return;
    setPins((current) =>
      current.map((pin) => (pin.key === selectedPinKey ? { ...pin, ...patch } : pin)),
    );
  };

  const removePin = (key: string) => {
    setPins((current) => {
      const next = current.filter((pin) => pin.key !== key);
      if (selectedPinKey === key) {
        setSelectedPinKey(next[0]?.key ?? null);
      }
      return next;
    });
  };

  const selectedPin = pins.find((p) => p.key === selectedPinKey) ?? null;
  const selectedPinProduct = selectedPin ? productsById.get(selectedPin.product_id) : undefined;

  const draftLookForPreview: ShopLook = useMemo(
    () => ({
      id: view.mode === 'edit' && view.look ? view.look.id : 'draft-look',
      title: title.trim() || 'Собери образ',
      subtitle: subtitle.trim() || null,
      image_url: activeImageUrl,
      image_width: imageWidth,
      image_height: imageHeight,
      is_published: true,
      is_active: true,
      sort_order: sortOrder,
      pins: pins.map((p, idx) => ({
        id: p.id || p.key,
        look_id: 'draft-look',
        product_id: p.product_id,
        color_name: p.color_name ?? null,
        label: p.label ?? null,
        x_percent: p.x_percent,
        y_percent: p.y_percent,
        sort_order: idx + 1,
      })),
    }),
    [view, title, subtitle, activeImageUrl, imageWidth, imageHeight, sortOrder, pins],
  );

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current || deletingRef.current) return;
    if (!title.trim()) {
      setFormError('Укажите название образа.');
      return;
    }
    const missingPin = pins.find((pin) => !productsById.has(pin.product_id));
    if (missingPin) {
      setFormError(
        `Товар «${missingPin.label?.trim() || missingPin.product_id}», привязанный к точке, удалён из каталога. Выберите другой товар для этой точки или удалите её.`,
      );
      return;
    }
    if (pins.some((pin) => productsById.get(pin.product_id)?.archived)) {
      setFormError('Одна из точек привязана к товару в архиве. На витрине такая точка будет скрыта — выберите активный товар.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFormError('');

    const previousImageUrl = existingImageUrl;
    let uploadedImageUrl: string | null = null;

    try {
      let nextImageUrl: string | null = removeImage ? null : existingImageUrl;
      let nextWidth = removeImage ? null : imageWidth;
      let nextHeight = removeImage ? null : imageHeight;

      if (selectedFile) {
        const prepared = await prepareProductPhoto(selectedFile);
        const dims = await readImageDimensions(prepared);
        if (dims) {
          nextWidth = dims.width;
          nextHeight = dims.height;
        }
        uploadedImageUrl = await uploadProductImage(prepared, 'looks');
        nextImageUrl = uploadedImageUrl;
      }

      const targetId = view.mode === 'edit' && view.look ? view.look.id : null;
      await saveAdminShopLook({
        id: targetId,
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        image_url: nextImageUrl,
        image_width: nextWidth,
        image_height: nextHeight,
        is_published: isPublished,
        is_active: isPublished && isActive,
        sort_order: sortOrder,
        pins: pins.map((pin, idx) => ({
          id: pin.id,
          product_id: pin.product_id,
          color_name: pin.color_name ?? null,
          label: pin.label?.trim() || null,
          x_percent: pin.x_percent,
          y_percent: pin.y_percent,
          sort_order: idx + 1,
        })),
      });

      if (previousImageUrl && previousImageUrl !== nextImageUrl) {
        await deleteUnusedProductImage(previousImageUrl);
      }

      await loadData();
      setView({ mode: 'list' });
      setSuccessMessage('Образ сохранён.');
    } catch (err) {
      if (uploadedImageUrl) {
        await removeOrphanUploadedImage(uploadedImageUrl).catch(() => {});
      }
      setFormError(describeAdminError(err, 'Не удалось сохранить образ.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleMakeActive = async (look: ShopLook) => {
    if (busyRef.current || deletingRef.current || savingRef.current) return;
    busyRef.current = true;
    setBusyId(look.id);
    setError('');
    try {
      await setActiveShopLook(look.id);
      await loadData();
      setSuccessMessage(`Образ «${look.title}» выбран активным на главной.`);
    } catch (err) {
      setError(describeAdminError(err, 'Не удалось сменить активный образ.'));
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const handleTogglePublish = async (look: ShopLook) => {
    if (busyRef.current || deletingRef.current || savingRef.current) return;
    busyRef.current = true;
    setBusyId(look.id);
    setError('');
    try {
      await toggleShopLookPublished(look.id, !look.is_published);
      await loadData();
      setSuccessMessage(look.is_published ? 'Образ скрыт с витрины.' : 'Образ опубликован.');
    } catch (err) {
      setError(describeAdminError(err, 'Не удалось изменить статус публикации.'));
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const confirmDeleteLook = async () => {
    if (!pendingDeleteLook || deletingRef.current || savingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setError('');
    try {
      const result = await deleteAdminShopLook(pendingDeleteLook.id);
      setPendingDeleteLook(null);
      if (!result.deleted) {
        await loadData();
        setSuccessMessage('Образ уже был удалён в другой вкладке. Список обновлён.');
        return;
      }
      if (result.removed_image_url) {
        await deleteUnusedProductImage(result.removed_image_url);
      }
      await loadData();
      setSuccessMessage('Образ удалён.');
    } catch (err) {
      setError(describeAdminError(err, 'Не удалось удалить образ.'));
      setPendingDeleteLook(null);
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  return (
    <AdminShell
      activePath="/admin/looks"
      title={view.mode === 'list' ? 'Образы · Собери образ' : view.look ? `Редактор · ${view.look.title}` : 'Новый образ'}
      subtitle={
        view.mode === 'list'
          ? 'Управляйте интерактивными образами, точками на одежде и активным блоком главной страницы'
          : 'Добавляйте точки нажатием на фото, перетаскивайте их и проверяйте вид на телефоне и ПК'
      }
      user={user}
      headerActions={
        view.mode === 'list' ? (
          <button
            type="button"
            onClick={() => openEditor(null)}
            className="flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] active:scale-[0.97] transition-all cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Создать образ</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={backToList}
            className="flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-white border border-[#E6DDD0] text-xs font-medium text-[#4A3A0B] rounded-full hover:bg-[#FAF6F0] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>К списку образов</span>
          </button>
        )
      }
    >
      {successMessage && (
        <div className="mb-5 flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#E8F5F0] border border-[#CBE7DB] text-[#2F7A43]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <p className="text-xs font-semibold">{successMessage}</p>
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-[#FCE9E7] border border-[#E8D1CD] text-[#A14D46]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="text-xs font-medium">{error}</p>
        </div>
      )}

      {view.mode === 'list' && (
        <>
          {loading ? (
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-12 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-[#E2A69B] border-t-transparent rounded-full animate-spin" />
            </div>
          ) : looks.length === 0 ? (
            <div className="bg-white rounded-[24px] border border-[#EBE3D6] p-12 text-center space-y-3 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <Sparkles className="w-9 h-9 mx-auto text-[#C88B80]" />
              <h2 className="font-serif text-xl text-[#4A3A0B]">Образов пока нет</h2>
              <p className="text-xs text-[#7A695D] max-w-md mx-auto">
                Создайте первый образ, загрузите фотографию и отметьте товары из каталога, чтобы покупатели могли собрать комплект прямо на главной странице.
              </p>
              <button
                type="button"
                onClick={() => openEditor(null)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Создать первый образ</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {looks.map((look) => (
                <article
                  key={look.id}
                  className="bg-white rounded-[24px] border border-[#EBE3D6] overflow-hidden shadow-[0_2px_12px_rgba(74,58,11,0.025)] flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-[16/10] bg-[#FAF6F0] border-b border-[#EFE7D8]">
                      {look.image_url ? (
                        <img src={look.image_url} alt={look.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[#C88B80]">
                          <ImageOff className="w-6 h-6" />
                          <span className="text-xs text-[#7A695D]">Без фотографии</span>
                        </div>
                      )}
                      <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                        {look.is_active && (
                          <span className="px-2.5 py-1 rounded-full bg-[#4A3A0B] text-[#F7F1E5] text-[10px] font-bold inline-flex items-center gap-1">
                            <Star className="w-3 h-3 fill-current" />
                            <span>Активный</span>
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            look.is_published ? 'bg-[#E8F5F0] text-[#2F7A43]' : 'bg-[#EFE7D8] text-[#7A695D]'
                          }`}
                        >
                          {look.is_published ? 'Опубликован' : 'Скрыт'}
                        </span>
                      </div>
                      <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-white/90 text-[#4A3A0B] text-[11px] font-semibold">
                        Точек: {look.pins.length}
                      </span>
                    </div>

                    <div className="p-5 space-y-1">
                      <h2 className="font-serif text-xl font-normal text-[#4A3A0B]">{look.title}</h2>
                      {look.subtitle && <p className="text-xs text-[#7A695D] line-clamp-2">{look.subtitle}</p>}
                    </div>
                  </div>

                  <div className="px-5 pb-5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditor(look)}
                      disabled={busyId !== null}
                      className="flex-1 min-h-[40px] px-4 py-2 rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] text-[#F7F1E5] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Редактировать</span>
                    </button>

                    {!look.is_active && (
                      <button
                        type="button"
                        onClick={() => void handleMakeActive(look)}
                        disabled={busyId !== null}
                        className="min-h-[40px] px-3.5 py-2 rounded-full bg-[#FAF6F0] hover:bg-[#EFE7D8] border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] cursor-pointer disabled:opacity-50"
                      >
                        Сделать активным
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(look)}
                      disabled={busyId !== null}
                      className="min-h-[40px] px-3.5 py-2 rounded-full bg-white hover:bg-[#FAF6F0] border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {look.is_published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{look.is_published ? 'Скрыть' : 'Опубликовать'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPendingDeleteLook(look)}
                      disabled={busyId !== null}
                      aria-label={`Удалить образ ${look.title}`}
                      className="min-h-[40px] min-w-[40px] rounded-full bg-[#FCE9E7] hover:bg-[#F7D7D4] text-[#A14D46] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {view.mode === 'edit' && (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Top Details & Preview Mode Switcher */}
          <div className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 sm:p-6 shadow-[0_2px_12px_rgba(74,58,11,0.025)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE7D8] pb-4">
              <div className="inline-flex rounded-full bg-[#EFE7D8] border border-[#E6DDD0] p-1">
                {(
                  [
                    { id: 'editor', label: 'Редактор', icon: Pencil },
                    { id: 'mobile', label: 'Превью: Телефон', icon: Smartphone },
                    { id: 'desktop', label: 'Превью: Компьютер', icon: Laptop },
                  ] as const
                ).map(({ id: tabId, label, icon: Icon }) => (
                  <button
                    key={tabId}
                    type="button"
                    aria-pressed={previewTab === tabId}
                    onClick={() => setPreviewTab(tabId)}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      previewTab === tabId ? 'bg-[#4A3A0B] text-[#F7F1E5] shadow-xs' : 'text-[#7A695D] hover:text-[#4A3A0B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 rounded-full bg-[#FAF6F0] border border-[#EFE7D8] px-3.5 py-2 text-xs font-semibold text-[#4A3A0B] cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#4A3A0B]"
                    checked={isPublished}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsPublished(checked);
                      if (!checked) setIsActive(false);
                    }}
                  />
                  <span>Опубликовать</span>
                </label>
                <label className={`inline-flex items-center gap-2 rounded-full bg-[#FAF6F0] border border-[#EFE7D8] px-3.5 py-2 text-xs font-semibold text-[#4A3A0B] ${isPublished ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#4A3A0B]"
                    checked={isActive && isPublished}
                    disabled={!isPublished}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  <span>Активный на главной</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_0.5fr] gap-4">
              <label className="block text-xs font-semibold text-[#7A695D]">
                Название образа
                <input
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Например: Прогулка в парке"
                  className={fieldClass}
                />
              </label>

              <label className="block text-xs font-semibold text-[#7A695D]">
                Подзаголовок (необязательно)
                <input
                  maxLength={240}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Готовое сочетание на каждый день"
                  className={fieldClass}
                />
              </label>

              <label className="block text-xs font-semibold text-[#7A695D]">
                Порядок
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 0)}
                  className={fieldClass}
                />
              </label>
            </div>

            {/* Image Upload / Replace / Cancel / Remove */}
            <div className="rounded-2xl bg-[#FAF6F0]/70 border border-[#EFE7D8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="block text-xs font-semibold text-[#4A3A0B]">Фотография образа</span>
                <label className="inline-flex items-center gap-2 rounded-full bg-white border border-dashed border-[#D8CBB9] px-4 py-2 text-xs font-semibold text-[#4A3A0B] cursor-pointer hover:border-[#C88B80]">
                  <Upload className="w-3.5 h-3.5 text-[#C88B80]" />
                  <span>{activeImageUrl ? 'Заменить фото' : 'Выбрать фото'}</span>
                  <input
                    key={fileVersion}
                    aria-label="Фотография образа"
                    type="file"
                    accept={PRODUCT_PHOTO_ACCEPT}
                    className="sr-only"
                    disabled={saving}
                    onChange={(event) => {
                      const chosen = event.target.files?.[0] ?? null;
                      setSelectedFile(chosen);
                      if (chosen) setRemoveImage(false);
                      setFormError('');
                    }}
                  />
                </label>
                {imageWidth && imageHeight && (
                  <p className="text-[11px] text-[#7A695D]">
                    Размер исходника: {imageWidth} × {imageHeight} px
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {filePreviewUrl && (
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    disabled={saving}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Отменить выбор</span>
                  </button>
                )}
                {!filePreviewUrl && existingImageUrl && !removeImage && (
                  <button
                    type="button"
                    onClick={() => setRemoveImage(true)}
                    disabled={saving}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#FCE9E7] text-xs font-semibold text-[#A14D46] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Удалить фото</span>
                  </button>
                )}
                {!filePreviewUrl && removeImage && existingImageUrl && (
                  <button
                    type="button"
                    onClick={() => setRemoveImage(false)}
                    disabled={saving}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Вернуть фото</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Editor OR Live Previews */}
          {previewTab === 'editor' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6 items-start">
              <div className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 shadow-[0_2px_12px_rgba(74,58,11,0.025)]">
                <LookCanvasEditor
                  imageUrl={activeImageUrl}
                  pins={pins}
                  selectedKey={selectedPinKey}
                  productsById={productsById}
                  onSelectPin={setSelectedPinKey}
                  onAddPin={handleAddPin}
                  onMovePin={handleMovePin}
                  onImageDimensions={(w, h) => {
                    setImageWidth(w);
                    setImageHeight(h);
                  }}
                />
              </div>

              <div className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 shadow-[0_2px_12px_rgba(74,58,11,0.025)] space-y-4">
                <div className="flex items-center justify-between border-b border-[#EFE7D8] pb-3">
                  <h2 className="font-serif text-lg font-normal text-[#4A3A0B]">
                    Точки образа ({pins.length})
                  </h2>
                  {activeImageUrl && (
                    <button
                      type="button"
                      onClick={() => handleAddPin(50, 50)}
                      className="min-h-[34px] px-3 py-1 rounded-full bg-[#FAF6F0] border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] cursor-pointer"
                    >
                      + По центру
                    </button>
                  )}
                </div>

                {pins.length === 0 ? (
                  <p className="text-xs text-[#7A695D] py-4">
                    Нажмите на фотографию слева, чтобы добавить первую точку и привязать к ней товар из каталога.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {pins.map((pin, idx) => {
                      const selected = pin.key === selectedPinKey;
                      const prod = productsById.get(pin.product_id);
                      return (
                        <button
                          key={pin.key}
                          type="button"
                          onClick={() => setSelectedPinKey(pin.key)}
                          className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#4A3A0B] text-[#F7F1E5]'
                              : 'bg-[#FAF6F0] border border-[#E6DDD0] text-[#4A3A0B]'
                          }`}
                        >
                          {idx + 1}. {pin.label?.trim() || prod?.name || 'Товар'}
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedPin && (
                  <div className="rounded-2xl bg-[#FAF6F0]/70 border border-[#EFE7D8] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#7A695D]">
                        Настройка выбранной точки
                      </span>
                      <button
                        type="button"
                        onClick={() => removePin(selectedPin.key)}
                        className="text-xs font-semibold text-[#A14D46] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Удалить точку</span>
                      </button>
                    </div>

                    <label className="block text-xs font-semibold text-[#7A695D]">
                      Товар из каталога
                      <select
                        className={fieldClass}
                        value={selectedPin.product_id}
                        onChange={(e) => {
                          const nextProdId = e.target.value;
                          const prod = productsById.get(nextProdId);
                          updateSelectedPin({
                            product_id: nextProdId,
                            color_name: null,
                            label: prod?.subcategory || prod?.name || selectedPin.label,
                          });
                        }}
                      >
                        {!selectedPinProduct && (
                          <option value={selectedPin.product_id}>
                            {selectedPin.product_id} — товар удалён из каталога
                          </option>
                        )}
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name}
                            {prod.archived ? ' (в архиве)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>

                    {!selectedPinProduct && (
                      <p role="alert" className="rounded-xl bg-[#FCE9E7] px-3 py-2 text-[11px] font-medium text-[#A14D46]">
                        Товар этой точки удалён из каталога. Выберите другой товар или удалите точку перед сохранением.
                      </p>
                    )}
                    {selectedPinProduct?.archived && (
                      <p className="rounded-xl bg-[#FFF8E8] px-3 py-2 text-[11px] font-medium text-[#7A5708]">
                        Товар находится в архиве: на витрине эта точка скрыта. Восстановите товар или выберите активный.
                      </p>
                    )}

                    {selectedPinProduct && selectedPinProduct.colors.length > 0 && (
                      <label className="block text-xs font-semibold text-[#7A695D]">
                        Цвет товара по умолчанию
                        <select
                          className={fieldClass}
                          value={selectedPin.color_name ?? ''}
                          onChange={(e) => updateSelectedPin({ color_name: e.target.value || null })}
                        >
                          <option value="">Основной цвет товара</option>
                          {selectedPinProduct.colors.map((c) => (
                            <option key={c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="block text-xs font-semibold text-[#7A695D]">
                      Короткая подпись (для мобильных кнопок)
                      <input
                        maxLength={80}
                        className={fieldClass}
                        value={selectedPin.label ?? ''}
                        onChange={(e) => updateSelectedPin({ label: e.target.value })}
                        placeholder="Например: Платье"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-xs font-semibold text-[#7A695D]">
                        Позиция X, %
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.001"
                          className={fieldClass}
                          value={selectedPin.x_percent}
                          onChange={(e) =>
                            updateSelectedPin({ x_percent: clampPercent(parseFloat(e.target.value)) })
                          }
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#7A695D]">
                        Позиция Y, %
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.001"
                          className={fieldClass}
                          value={selectedPin.y_percent}
                          onChange={(e) =>
                            updateSelectedPin({ y_percent: clampPercent(parseFloat(e.target.value)) })
                          }
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {previewTab === 'mobile' && (
            <div className="bg-[#EFE7D8]/70 rounded-[26px] border border-[#E6DDD0] p-5 sm:p-8 flex justify-center">
              <div className="w-full max-w-[375px] rounded-[36px] border-[10px] border-[#2C2008] bg-[#F7F1E5] p-3.5 shadow-2xl">
                <ShopTheLook
                  products={products.filter((product) => !product.archived)}
                  looks={[draftLookForPreview]}
                  previewMode="mobile"
                  onAddToCart={() => {}}
                  onSelectProduct={() => {}}
                />
              </div>
            </div>
          )}

          {previewTab === 'desktop' && (
            <div className="bg-[#F7F1E5] rounded-[26px] border border-[#E6DDD0] p-6 sm:p-8">
              <div className="max-w-[960px] mx-auto">
                <ShopTheLook
                  products={products.filter((product) => !product.archived)}
                  looks={[draftLookForPreview]}
                  previewMode="desktop"
                  onAddToCart={() => {}}
                  onSelectProduct={() => {}}
                />
              </div>
            </div>
          )}

          {formError && (
            <p role="alert" className="rounded-2xl bg-[#FCE9E7] px-4 py-3 text-xs font-semibold text-[#A14D46]">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={backToList}
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-full border border-[#E6DDD0] bg-white text-xs font-semibold text-[#4A3A0B] hover:bg-[#FAF6F0] cursor-pointer disabled:opacity-50"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] text-xs font-semibold text-[#F7F1E5] cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {saving ? 'Сохраняем…' : 'Сохранить образ'}
            </button>
          </div>
        </form>
      )}

      {pendingDeleteLook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-safe" role="presentation">
          <div
            className="fixed inset-0 bg-[#4A3A0B]/35 backdrop-blur-sm"
            onClick={() => (deleting ? null : setPendingDeleteLook(null))}
            role="presentation"
          />
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-look-dialog-title"
            className="relative z-10 w-full max-w-sm bg-white rounded-[24px] shadow-2xl p-6 border border-[#EBE3D6] space-y-4"
          >
            <h3 id="delete-look-dialog-title" className="font-serif text-lg font-normal text-[#4A3A0B]">
              Удалить образ «{pendingDeleteLook.title}»?
            </h3>
            <p className="text-xs text-[#7A695D] leading-relaxed">
              Будут удалены только сам образ и расставленные на нём точки. Товары каталога и заказы не затрагиваются.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteLook(null)}
                disabled={deleting}
                className="min-h-[42px] px-4 py-2 border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] rounded-full hover:bg-[#FAF6F0] cursor-pointer disabled:opacity-50"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteLook()}
                disabled={deleting}
                className="min-h-[42px] px-5 py-2 bg-[#A14D46] hover:bg-[#8B3E38] text-white text-xs font-semibold rounded-full cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Удаляем…' : 'Подтвердить удаление'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
};
