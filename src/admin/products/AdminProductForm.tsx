import React, { useEffect, useRef, useState } from 'react';
import { Eye, GripVertical, ImageOff, RotateCcw, Sparkles, Upload } from 'lucide-react';

import { VALID_CATEGORIES, VALID_GENDERS, VALID_AGE_GROUPS } from '../../lib/products';
import { AGE_OPTIONS, EDITOR_AGE_OPTIONS, LEGACY_AGES, type AgeBand } from '../../lib/catalogOptions';
import type { ProductCollection } from '../../lib/collections';
import { formatPrice } from '../../utils/format';
import { AdminProductHistory } from './AdminProductHistory';
import {
  collectProductPhotoUrls,
  deleteUnusedProductImages,
  prepareProductPhoto,
  PRODUCT_PHOTO_ACCEPT,
  uploadProductImage,
} from './productImages';
import {
  AdminProductInput,
  AdminVariantInput,
  AdminProductRow,
  AdminVariantRow,
  createAdminProduct,
  fetchAdminProductVariants,
  updateAdminProduct,
} from './adminProducts';

const CATEGORY_LABELS: Record<string, string> = {
  girls: 'Девочкам',
  boys: 'Мальчикам',
  babies: 'Малышам',
  accessories: 'Аксессуары',
};

const GENDER_LABELS: Record<string, string> = {
  girl: 'Девочка',
  boy: 'Мальчик',
  unisex: 'Унисекс',
  baby: 'Малыш/малышка',
};

interface FormVariant extends AdminVariantInput {
  key: string;
}

/** One image row in the form. `key` is a stable client-side id used only
 * for React's list reconciliation — it never leaves this component. */
interface FormImage {
  key: string;
  url: string;
  color: string;
}

function emptyImage(url = '', color = ''): FormImage {
  return { key: Math.random().toString(36).slice(2), url, color };
}

interface AdminProductFormProps {
  /** Present when editing an existing product; absent when creating one. */
  adminId: string;
  initialProduct?: AdminProductRow;
  initialVariants?: AdminVariantRow[];
  collections: ProductCollection[];
  onSaved: () => void;
  onCancel: () => void;
}

function parseStockQuantity(raw: string): number {
  return Math.max(0, Math.min(2147483647, parseInt(raw, 10) || 0));
}

function emptyVariant(): FormVariant {
  return {
    key: Math.random().toString(36).slice(2),
    color_name: '',
    color_hex: '#E2A69B',
    size: '',
    stock_quantity: 0,
  };
}

function initialFields(product?: AdminProductRow, variants?: AdminVariantRow[]) {
  const details = product?.catalog_details;
  const galleries = details?.galleries ?? [];
  const assigned = new Set(galleries.flatMap(({ images }) => images));
  return {
    id: product?.id ?? crypto.randomUUID(),
    name: product?.name ?? '',
    categoryId: product?.category_id ?? VALID_CATEGORIES[0],
    subcategory: product?.subcategory ?? '',
    gender: product?.gender ?? VALID_GENDERS[0],
    price: product ? String(product.price) : '',
    oldPrice: product?.old_price != null ? String(product.old_price) : '',
    discount: product?.discount != null ? String(product.discount) : '',
    isNew: product?.is_new ?? false,
    isHit: product?.is_hit ?? false,
    description: product?.description ?? '',
    composition: product?.composition ?? '',
    care: product?.care ?? '',
    country: details?.country ?? '',
    packageContents: details?.packageContents ?? '',
    ageBands: details?.ageBands ?? (details?.sizeAges?.length ? [] : LEGACY_AGES[product?.age_group ?? VALID_AGE_GROUPS[1]] ?? []),
    sizeAges: details?.sizeAges ?? [],
    defaultColor: details?.defaultColor ?? '',
    images: [
      ...(product?.images ?? []).filter((url) => !assigned.has(url)).map((url) => emptyImage(url)),
      ...galleries.flatMap(({ color, images }) => images.map((url) => emptyImage(url, color))),
    ],
    variants: (variants ?? []).map((row): FormVariant => ({ ...row, key: String(row.id) })),
    expectedVariants: variants ?? [],
    showOnHome: product?.show_on_home ?? Boolean(product),
    showInCatalog: product?.show_in_catalog ?? true,
    collectionId: product?.collection_id ?? '',
  };
}

type ProductDraft = ReturnType<typeof initialFields>;

export function productDraftKey(adminId: string, productId?: string) {
  return 'amina:product-draft:v1:' + adminId + ':' + (productId ? 'edit:' + productId : 'new');
}

export function hasProductDraft(adminId: string, productId?: string) {
  try {
    return Boolean(localStorage.getItem(productDraftKey(adminId, productId)));
  } catch {
    return false;
  }
}

function readDraft(key: string, fallback: ProductDraft): ProductDraft {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as ProductDraft | null;
    return saved &&
      typeof saved.id === 'string' &&
      Array.isArray(saved.images) &&
      Array.isArray(saved.variants) &&
      Array.isArray(saved.expectedVariants)
      ? saved
      : fallback;
  } catch {
    return fallback;
  }
}

export const AdminProductForm: React.FC<AdminProductFormProps> = ({
  adminId,
  initialProduct,
  initialVariants,
  collections,
  onSaved,
  onCancel,
}) => {
  const isEditing = !!initialProduct;
  const draftKey = productDraftKey(adminId, initialProduct?.id);
  const [base] = useState(() => initialFields(initialProduct, initialVariants));
  const [fields, setFields] = useState(() => readDraft(draftKey, base));
  const fieldsRef = useRef(fields);
  const [draftError, setDraftError] = useState(false);
  const [tab, setTab] = useState<'Основное' | 'Цвета и остатки' | 'Витрина'>('Основное');
  const [activeColor, setActiveColor] = useState(base.variants[0]?.color_name ?? '');
  const [preview, setPreview] = useState(false);
  const [newColor, setNewColor] = useState('');
  const [newHex, setNewHex] = useState('#E2A69B');
  const {
    id,
    name,
    categoryId,
    subcategory,
    price,
    oldPrice,
    discount,
    isNew,
    isHit,
    description,
    composition,
    care,
    gender,
    country,
    packageContents,
    ageBands,
    sizeAges,
    defaultColor,
    images,
    variants,
    showOnHome,
    showInCatalog,
    collectionId,
  } = fields;

  const replaceFields = (next: ProductDraft) => {
    fieldsRef.current = next;
    setFields(next);
    try {
      localStorage.setItem(draftKey, JSON.stringify(next));
      setDraftError(false);
    } catch {
      setDraftError(true);
    }
  };
  const setField = <K extends keyof ProductDraft,>(key: K, value: ProductDraft[K]) =>
    replaceFields({ ...fieldsRef.current, [key]: value });
  const setImages = (update: (previous: FormImage[]) => FormImage[]) => setField('images', update(fieldsRef.current.images));
  const setVariants = (update: (previous: FormVariant[]) => FormVariant[]) => setField('variants', update(fieldsRef.current.variants));
  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* browser storage unavailable */
    }
  };
  const discard = () => {
    if (!window.confirm('Удалить черновик и вернуть сохранённые данные?')) return;
    fieldsRef.current = base;
    setFields(base);
    clearDraft();
    setDraftError(false);
  };

  const colorNames = [...new Set<string>(variants.map((v) => v.color_name.trim()).filter(Boolean))];
  const sizes = [...new Set<string>(variants.map((v) => v.size.trim()).filter(Boolean))];

  const currentColor = colorNames.includes(activeColor) ? activeColor : colorNames[0] ?? '';
  const [copySource, setCopySource] = useState('');
  const addColor = () => {
    const color = newColor.trim();
    if (!color || colorNames.some((existing) => existing.toLowerCase() === color.toLowerCase())) {
      setError('Укажите новое название цвета.');
      return;
    }
    const source = variants.filter((row) => row.color_name === copySource && row.size.trim());
    const sizesToCopy = [...new Set<string>(source.map((row) => row.size))];
    setVariants((previous) => [
      ...previous.filter((row) => row.color_name),
      ...(sizesToCopy.length ? sizesToCopy : ['']).map((size) => ({
        ...emptyVariant(),
        color_name: color,
        color_hex: newHex,
        size,
      })),
    ]);
    setActiveColor(color);
    setNewColor('');
    setCopySource('');
    setError('');
  };

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState('');
  const [stockConflict, setStockConflict] = useState(false);
  const [uploadingImageIndex, setUploadingImageIndex] = useState<number | null>(null);

  const updateImage = (index: number, value: string) => {
    setImages((prev) => prev.map((img, i) => (i === index ? { ...img, url: value } : img)));
  };
  const moveImage = (from: number, to: number) =>
    setImages((previous) => {
      if (from < 0 || from >= previous.length || to < 0 || to >= previous.length) return previous;
      const next = [...previous];
      const [image] = next.splice(from, 1);
      next.splice(to, 0, image);
      return next;
    });
  const addImage = (color: string) => setImages((prev) => [...prev, emptyImage('', color)]);
  const removeImage = (index: number) => setImages((prev) => prev.filter((_, i) => i !== index));

  const updateVariant = (index: number, patch: Partial<FormVariant>) => {
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  };
  const addVariant = (color: string) =>
    setVariants((prev) => [
      ...prev,
      {
        ...emptyVariant(),
        color_name: color,
        color_hex: prev.find((row) => row.color_name === color)?.color_hex ?? '#E2A69B',
      },
    ]);
  const removeVariant = (index: number) => setVariants((prev) => prev.filter((_, i) => i !== index));

  const handleImageUpload = async (files: File[], color: string, imageKey?: string) => {
    if (!files.length || uploadingImageIndex !== null || submitting) return;
    const productId = id.trim();
    const failures: string[] = [];
    setError('');
    replaceFields(fieldsRef.current);
    setUploadingImageIndex(0);
    try {
      for (const file of files) {
        try {
          const publicUrl = await uploadProductImage(await prepareProductPhoto(file), productId);
          const saved = readDraft(draftKey, fieldsRef.current);
          if (saved.id !== productId) break;
          const nextImages = imageKey
            ? saved.images.map((image) => image.key === imageKey ? { ...image, url: publicUrl } : image)
            : [...saved.images, emptyImage(publicUrl, color)];
          replaceFields({ ...saved, images: nextImages });
        } catch (error) {
          failures.push(file.name + ' — ' + (error instanceof Error ? error.message : 'не удалось загрузить фото.'));
        }
      }
      if (failures.length) setError(failures.join(' '));
    } finally {
      setUploadingImageIndex(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || uploadingImageIndex !== null) return;
    setError('');
    setStockConflict(false);

    const trimmedId = id.trim();
    const trimmedName = name.trim();
    const trimmedSubcategory = subcategory.trim();
    const parsedPrice = parseFloat(price);

    if (!isEditing && !trimmedId) {
      setError('Укажите ID товара.');
      return;
    }
    if (!trimmedName) {
      setTab('Основное');
      setError('Укажите название товара.');
      return;
    }
    if (!trimmedSubcategory) {
      setTab('Основное');
      setError('Укажите подкатегорию.');
      return;
    }
    if (!price.trim() || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setTab('Основное');
      setError('Укажите корректную цену.');
      return;
    }

    if (
      (oldPrice.trim() && (!Number.isFinite(Number(oldPrice)) || Number(oldPrice) < 0)) ||
      (discount.trim() && (!Number.isInteger(Number(discount)) || Number(discount) < 0 || Number(discount) > 100))
    ) {
      setTab('Основное');
      setError('Проверьте старую цену и скидку от 0 до 100%.');
      return;
    }
    if (images.some(({ url, color }) => url.trim() && color && !colorNames.includes(color))) {
      setError('Переназначьте фото, привязанные к удалённому или переименованному цвету.');
      return;
    }
    const cleanImages = images.filter(({ color }) => !color).map(({ url }) => url.trim()).filter(Boolean);
    const galleries = colorNames
      .map((color) => ({
        color,
        images: images.filter((image) => image.color === color).map(({ url }) => url.trim()).filter(Boolean),
      }))
      .filter(({ images: colorImgs }) => colorImgs.length > 0);
    const coverColor = colorNames.includes(defaultColor) ? defaultColor : galleries[0]?.color;
    if (variants.some((v) => Number(v.stock_quantity) < 0)) {
      setError('Остаток не может быть отрицательным.');
      return;
    }

    const seenVariantKeys = new Set<string>();
    for (const v of variants) {
      const c = v.color_name.trim().toLowerCase();
      const s = v.size.trim().toLowerCase();
      if (c && s) {
        const comboKey = `${c}:::${s}`;
        if (seenVariantKeys.has(comboKey)) {
          setError(
            `Обнаружен дубликат варианта: «${v.color_name.trim()} / ${v.size.trim()}». Комбинация цвета и размера должна быть уникальной.`,
          );
          return;
        }
        seenVariantKeys.add(comboKey);
      }
    }

    const cleanVariants: AdminVariantInput[] = variants
      .filter((v) => v.color_name.trim() && v.size.trim())
      .map((v) => ({
        color_name: v.color_name.trim(),
        color_hex: v.color_hex.trim() || '#E2A69B',
        size: v.size.trim(),
        stock_quantity: Math.max(0, Number.isFinite(Number(v.stock_quantity)) ? Number(v.stock_quantity) : 0),
      }));

    if (cleanVariants.length === 0) {
      setTab('Цвета и остатки');
      setError('Укажите как минимум один вариант (цвет и размер).');
      return;
    }

    if (!showOnHome && !showInCatalog && !collectionId) {
      setTab('Витрина');
      setError('Выберите главную, каталог или коллекцию.');
      return;
    }

    const productFields: Omit<AdminProductInput, 'id'> = {
      show_on_home: showOnHome,
      show_in_catalog: showInCatalog,
      collection_id: collectionId || null,
      name: trimmedName,
      category_id: categoryId,
      subcategory: trimmedSubcategory,
      price: parsedPrice,
      old_price: oldPrice.trim() ? parseFloat(oldPrice) : null,
      discount: discount.trim() ? parseInt(discount, 10) : null,
      rating: initialProduct?.rating ?? 0,
      reviews_count: initialProduct?.reviews_count ?? 0,
      is_new: isNew,
      is_hit: isHit,
      in_stock: cleanVariants.some((v) => v.stock_quantity > 0),
      description: description.trim() || null,
      composition: composition.trim() || null,
      care: care.trim() || null,
      gender,
      age_group: initialProduct?.age_group ?? VALID_AGE_GROUPS[1],
      catalog_details: {
        ageBands,
        sizeAges: sizeAges.filter(({ size }) => sizes.includes(size)),
        defaultColor: coverColor,
        galleries,
        country: country.trim(),
        packageContents: packageContents.trim(),
      },
      images: cleanImages,
    };

    submittingRef.current = true;
    setSubmitting(true);
    const previousPhotoUrls = collectProductPhotoUrls(initialProduct);
    const nextPhotoUrls = new Set(
      images.map((image) => image.url.trim()).filter(Boolean),
    );
    try {
      if (isEditing && initialProduct) {
        await updateAdminProduct(initialProduct.id, productFields, cleanVariants, fields.expectedVariants);
        try {
          await deleteUnusedProductImages(previousPhotoUrls.filter((url) => !nextPhotoUrls.has(url)));
        } catch {
          /* cleanup is best-effort and must not fail the save */
        }
      } else {
        await createAdminProduct({ id: trimmedId, ...productFields }, cleanVariants);
      }
      clearDraft();
      onSaved();
    } catch (err) {
      console.error('Failed to save product:', err);
      setError(err instanceof Error ? err.message : 'Не удалось сохранить товар.');
      setStockConflict(((err as { cause?: { code?: string } })?.cause?.code) === '40001');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const refreshDraftStock = async () => {
    if (!initialProduct) return;
    setSubmitting(true);
    try {
      const current = await fetchAdminProductVariants(initialProduct.id);
      const draft = fieldsRef.current;
      const previous = new Map<number, AdminVariantRow>(draft.expectedVariants.map((row) => [row.id, row]));
      if (
        current.length !== previous.size ||
        current.some((row) => {
          const original = previous.get(row.id);
          return !original || row.color_name !== original.color_name || row.color_hex !== original.color_hex || row.size !== original.size;
        })
      ) {
        setError('Набор размеров или цветов изменился. Черновик сохранён. Сверьте его с текущей карточкой перед сбросом.');
        return;
      }
      const changed = new Map<string, number>(
        current
          .filter((row) => row.stock_quantity !== previous.get(row.id)?.stock_quantity)
          .map((row) => [String(row.id), row.stock_quantity]),
      );
      replaceFields({
        ...draft,
        expectedVariants: current,
        variants: draft.variants.map((row) =>
          changed.has(row.key) ? { ...row, stock_quantity: changed.get(row.key)! } : row,
        ),
      });
      setStockConflict(false);
      setError('Актуальные остатки загружены. Проверьте числа перед сохранением.');
      setTab('Цвета и остатки');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить остатки.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (uploadingImageIndex === null && !submitting) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploadingImageIndex, submitting]);

  const busy = submitting || uploadingImageIndex !== null;
  const input =
    'mt-1.5 block w-full min-w-0 rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/60 px-3.5 py-2.5 text-sm text-[#4A3A0B] outline-none focus:border-[#E2A69B] focus:bg-white transition-colors';
  const action =
    'min-h-[42px] rounded-full border border-[#E6DDD0] bg-white hover:bg-[#FAF6F0] px-4 py-2 text-xs font-semibold text-[#4A3A0B] disabled:opacity-40 transition-colors cursor-pointer';
  const primary =
    'min-h-[42px] rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] px-5 py-2 text-xs font-semibold text-[#F7F1E5] disabled:opacity-50 transition-all cursor-pointer shadow-xs';

  const textField = (
    label: string,
    key: 'name' | 'subcategory' | 'price' | 'oldPrice' | 'discount' | 'country',
    props: { type?: string; min?: number; max?: number; step?: string; maxLength?: number } = {},
  ) => (
    <label className="block text-xs font-semibold text-[#7A695D]">
      {label}
      <input
        {...props}
        className={input}
        value={fields[key]}
        onChange={(event) => setField(key, event.target.value)}
      />
    </label>
  );

  const check = (key: 'isNew' | 'isHit' | 'showOnHome' | 'showInCatalog', label: string) => (
    <label className="flex min-h-[42px] items-center gap-2.5 rounded-2xl border border-[#EFE7D8] bg-[#FAF6F0]/70 px-3.5 py-2 text-xs font-semibold text-[#4A3A0B] cursor-pointer">
      <input
        type="checkbox"
        className="h-4 w-4 accent-[#4A3A0B]"
        checked={fields[key]}
        onChange={(event) => setField(key, event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );

  const photoRows = (color: string) => {
    const rows = images.map((image, index) => ({ image, index })).filter(({ image }) => image.color === color);
    return (
      <div className="space-y-3">
        <label className="block rounded-xl border border-dashed border-[#E8E0D5] p-3 text-xs font-semibold">
          {color ? `Загрузить несколько фото: ${color}` : 'Загрузить общие фотографии'}
          <input type="file" multiple accept={PRODUCT_PHOTO_ACCEPT} disabled={busy} className="mt-2 block max-w-full"
            onChange={(event) => {
              void handleImageUpload(Array.from(event.currentTarget.files ?? []), color);
              event.currentTarget.value = '';
            }} />
        </label>
        {rows.map(({ image, index }, position) => (
          <div
            key={image.key}
            onDragOver={(event) => {
              if (!busy && event.dataTransfer.types.includes('application/x-amina-photo')) event.preventDefault();
            }}
            onDrop={(event) => {
              if (busy || !event.dataTransfer.types.includes('application/x-amina-photo')) return;
              event.preventDefault();
              const key = event.dataTransfer.getData('application/x-amina-photo');
              moveImage(rows.find(({ image: row }) => row.key === key)?.index ?? -1, index);
            }}
            className="grid gap-3 rounded-2xl border border-[#EBE3D6] bg-white p-3.5 sm:grid-cols-[4.5rem_1fr]"
          >
            {image.url && (
              <img
                src={image.url}
                alt=""
                className="w-18 h-20 rounded-xl object-cover border border-[#EBE3D6] bg-[#FAF6F0]"
              />
            )}
            <div className={image.url ? 'min-w-0' : 'sm:col-span-2 min-w-0'}>
              <label className="block text-xs font-semibold text-[#7A695D]">
                Фото {position + 1}
                {position === 0 && color ? ' · обложка цвета' : ''}
                <input
                  className={input}
                  type="text"
                  placeholder="Ссылка на фото"
                  value={image.url}
                  onChange={(event) => updateImage(index, event.target.value)}
                />
              </label>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span
                  draggable={!busy}
                  className="hidden cursor-grab items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-1.5 text-[11px] font-medium text-[#7A695D] sm:inline-flex"
                  onDragStart={(event) => {
                    event.dataTransfer.setData('application/x-amina-photo', image.key);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                >
                  <GripVertical className="w-3 h-3" />
                  <span>Перетащить</span>
                </span>
                <label className="text-xs font-medium text-[#7A695D] inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#C88B80]" />
                  <span>Файл</span>
                  <input
                    aria-label={`Загрузить фото ${position + 1}`}
                    type="file"
                    accept={PRODUCT_PHOTO_ACCEPT}
                    className="block max-w-[11rem] text-[11px]"
                    disabled={busy}
                    onChange={(event) => {
                      void handleImageUpload(Array.from(event.currentTarget.files ?? []), color, image.key);
                      event.currentTarget.value = '';
                    }}
                  />
                </label>
                {position > 0 && image.url && <button type="button" className={action} disabled={busy}
                  onClick={() => moveImage(index, rows[0].index)}>Сделать обложкой</button>}
                {colorNames.length > 0 && (
                  <label className="text-xs font-medium text-[#7A695D]">
                    Цвет на фото
                    <select
                      className="ml-1.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-2.5 py-1.5 text-xs text-[#4A3A0B]"
                      value={color}
                      onChange={(event) => {
                        const nextColor = event.target.value;
                        setImages((previous) =>
                          previous.map((row) => (row.key === image.key ? { ...row, color: nextColor } : row)),
                        );
                      }}
                    >
                      <option value="">Общее фото</option>
                      {color && !colorNames.includes(color) && <option value={color}>{color} (удалён)</option>}
                      {colorNames.map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className={action}
                  disabled={position === 0 || busy}
                  onClick={() => moveImage(index, rows[position - 1].index)}
                >
                  Выше
                </button>
                <button
                  type="button"
                  className={action}
                  disabled={position >= rows.length - 1 || busy}
                  onClick={() => moveImage(index, rows[position + 1].index)}
                >
                  Ниже
                </button>
                <button
                  type="button"
                  className="min-h-[40px] rounded-full bg-[#FCE9E7] hover:bg-[#F7D7D4] px-3.5 py-1.5 text-xs font-semibold text-[#A14D46] disabled:opacity-40 cursor-pointer"
                  disabled={busy}
                  onClick={() => removeImage(index)}
                >
                  Удалить фото
                </button>
              </div>
            </div>
          </div>
        ))}
        <button type="button" className={action} disabled={busy} onClick={() => addImage(color)}>
          Добавить фото
        </button>
      </div>
    );
  };

  // Live Studio Preview calculations
  const previewColor =
    (defaultColor && colorNames.includes(defaultColor) ? defaultColor : '') ||
    (currentColor || '') ||
    images.find((image) => image.url && image.color)?.color ||
    '';
  const previewPhoto =
    images.find((image) => image.url.trim() && image.color === previewColor)?.url.trim() ||
    images.find((image) => image.url.trim() && !image.color)?.url.trim() ||
    images.find((image) => image.url.trim())?.url.trim() ||
    '';
  const previewColorHexes = colorNames.map((color) => ({
    name: color,
    hex: variants.find((v) => v.color_name.trim() === color)?.color_hex || '#E2A69B',
  }));
  const totalStock = variants.reduce((sum, v) => sum + (Number(v.stock_quantity) || 0), 0);
  const parsedPriceNum = parseFloat(price);
  const parsedOldPriceNum = parseFloat(oldPrice);
  const selectedCollectionName = collections.find((c) => c.id === collectionId)?.name;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_336px] gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-[24px] border border-[#EBE3D6] bg-white p-5 sm:p-7 shadow-[0_2px_12px_rgba(74,58,11,0.03)]"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE7D8] pb-4">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-normal text-[#4A3A0B]">
              {name || (isEditing ? 'Редактирование товара' : 'Новый товар')}
            </h2>
            <p className="text-[11px] text-[#7A695D] font-mono mt-0.5">{id}</p>
          </div>

          {fields !== base && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                role="status"
                className={`px-3 py-1 rounded-full font-medium ${
                  draftError ? 'bg-[#FCE9E7] text-[#A14D46]' : 'bg-[#FAF6F0] border border-[#EFE7D8] text-[#7A695D]'
                }`}
              >
                {draftError ? 'Браузер не смог сохранить черновик' : 'Черновик сохранён в этом браузере'}
              </span>
              <button
                type="button"
                className="min-h-[38px] rounded-full border border-[#E6DDD0] bg-white hover:bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-semibold text-[#4A3A0B] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                disabled={busy}
                onClick={discard}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Сбросить черновик</span>
              </button>
            </div>
          )}
        </header>

        <nav
          aria-label="Разделы карточки товара"
          className="inline-flex flex-wrap gap-1.5 rounded-full bg-[#EFE7D8] p-1 border border-[#E6DDD0]"
        >
          {(['Основное', 'Цвета и остатки', 'Витрина'] as const).map((section) => {
            const active = tab === section;
            return (
              <button
                key={section}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(section)}
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  active ? 'bg-[#4A3A0B] text-[#F7F1E5] shadow-xs' : 'text-[#7A695D] hover:text-[#4A3A0B]'
                }`}
              >
                {section}
              </button>
            );
          })}
        </nav>

        {tab === 'Основное' && (
          <div className="grid gap-4 sm:grid-cols-2">
            {textField('Название товара', 'name', { maxLength: 150 })}
            <label className="block text-xs font-semibold text-[#7A695D]">
              Категория
              <select
                className={input}
                value={categoryId}
                onChange={(event) => setField('categoryId', event.target.value)}
              >
                {VALID_CATEGORIES.map((catId) => (
                  <option key={catId} value={catId}>
                    {CATEGORY_LABELS[catId]}
                  </option>
                ))}
              </select>
            </label>
            {textField('Подкатегория', 'subcategory', { maxLength: 100 })}
            <label className="block text-xs font-semibold text-[#7A695D]">
              Пол
              <select className={input} value={gender} onChange={(event) => setField('gender', event.target.value)}>
                {VALID_GENDERS.map((gId) => (
                  <option key={gId} value={gId}>
                    {GENDER_LABELS[gId]}
                  </option>
                ))}
              </select>
            </label>
            {textField('Цена, сомони', 'price', { type: 'number', min: 0, step: '0.01' })}
            {textField('Старая цена, сомони', 'oldPrice', { type: 'number', min: 0, step: '0.01' })}
            {textField('Скидка, %', 'discount', { type: 'number', min: 0, max: 100 })}
            <label className="block text-sm font-medium">Страна производства
              <input list="product-countries" className={input} value={country} maxLength={100}
                onChange={(event) => setField('country', event.target.value)} />
              <datalist id="product-countries">{['Таджикистан', 'Узбекистан', 'Китай', 'Турция', 'Россия', 'Кыргызстан', 'Казахстан'].map((country) =>
                <option key={country} value={country} />)}</datalist>
            </label>
            {(
              [
                ['Описание', 'description', 2000],
                ['Комплектация', 'packageContents', 500],
                ['Состав', 'composition', 500],
                ['Уход', 'care', 500],
              ] as const
            ).map(([label, key, maxLength]) => (
              <label key={key} className="block text-xs font-semibold text-[#7A695D]">
                {label}
                <textarea
                  rows={2}
                  className={input}
                  value={fields[key]}
                  placeholder={key === 'packageContents' ? 'Каждый предмет с новой строки' : undefined}
                  maxLength={maxLength}
                  onChange={(event) => setField(key, event.target.value)}
                />
              </label>
            ))}
          </div>
        )}

        {tab === 'Цвета и остатки' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {colorNames.map((color) => {
                const hex = variants.find((v) => v.color_name === color)?.color_hex || '#E2A69B';
                const qty = variants
                  .filter((row) => row.color_name === color)
                  .reduce((sum, row) => sum + row.stock_quantity, 0);
                const selected = currentColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#4A3A0B] text-[#F7F1E5]'
                        : 'bg-[#FAF6F0] border border-[#E6DDD0] text-[#4A3A0B] hover:border-[#C88B80]'
                    }`}
                    aria-pressed={selected}
                    onClick={() => setActiveColor(color)}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/60 shrink-0"
                      style={{ backgroundColor: hex }}
                      aria-hidden="true"
                    />
                    <span>
                      {color} · {qty} шт.
                    </span>
                  </button>
                );
              })}
            </div>

            {currentColor && (
              <section className="space-y-4 rounded-[20px] border border-[#EFE7D8] bg-[#FAF6F0]/80 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-serif text-lg font-normal text-[#4A3A0B]">{currentColor}</h3>
                </div>

                <div className="flex flex-wrap gap-4 items-end">
                  <label className="text-xs font-semibold text-[#7A695D]">
                    Оттенок
                    <input
                      type="color"
                      className="mt-1.5 block size-10 rounded-xl border border-[#E6DDD0] bg-white p-1 cursor-pointer"
                      value={variants.find((row) => row.color_name === currentColor)?.color_hex ?? '#E2A69B'}
                      onChange={(event) => {
                        const hex = event.target.value;
                        setVariants((previous) =>
                          previous.map((row) => (row.color_name === currentColor ? { ...row, color_hex: hex } : row)),
                        );
                      }}
                    />
                  </label>
                  <label className="text-xs font-semibold text-[#7A695D] flex-1 min-w-[180px]">
                    Переименовать цвет
                    <input
                      key={currentColor}
                      className={input}
                      defaultValue={currentColor}
                      onBlur={(event) => {
                        const value = event.currentTarget.value.trim();
                        if (value === currentColor) return;
                        if (
                          busy ||
                          !value ||
                          colorNames.some((color) => color.toLowerCase() === value.toLowerCase() && color !== currentColor)
                        ) {
                          event.currentTarget.value = currentColor;
                          return;
                        }
                        const previous = fieldsRef.current;
                        replaceFields({
                          ...previous,
                          defaultColor: previous.defaultColor === currentColor ? value : previous.defaultColor,
                          variants: previous.variants.map((row) =>
                            row.color_name === currentColor ? { ...row, color_name: value } : row,
                          ),
                          images: previous.images.map((image) =>
                            image.color === currentColor ? { ...image, color: value } : image,
                          ),
                        });
                        setActiveColor(value);
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-2.5">
                  {variants.map(
                    (variant, index) =>
                      variant.color_name === currentColor && (
                        <div
                          key={variant.key}
                          className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[#EBE3D6] bg-white p-3 sm:grid-cols-[1fr_1.5fr_0.9fr_auto]"
                        >
                          <label className="text-xs font-semibold text-[#7A695D]">
                            Размер
                            <input
                              className={input}
                              value={variant.size}
                              onChange={(event) => updateVariant(index, { size: event.target.value })}
                            />
                          </label>
                          <label className="text-xs font-semibold text-[#7A695D]">
                            Рекомендуемый возраст
                            <select
                              className={input}
                              disabled={!variant.size.trim()}
                              value={sizeAges.find((row) => row.size === variant.size.trim())?.age ?? ''}
                              onChange={(event) => {
                                const age = event.target.value as AgeBand | '';
                                const size = variant.size.trim();
                                setField('sizeAges', [
                                  ...fieldsRef.current.sizeAges.filter((row) => row.size !== size),
                                  ...(age ? [{ size, age }] : []),
                                ]);
                              }}
                            >
                              <option value="">Не указан</option>
                              {EDITOR_AGE_OPTIONS.filter(({ id }) => AGE_OPTIONS.some((option) => option.id === id) || sizeAges.some((row) => row.age === id)).map(({ id: ageId, label }) => (
                                <option key={ageId} value={ageId}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="text-xs font-semibold text-[#7A695D]">
                            Остаток
                            <input
                              className={input}
                              type="number"
                              min={0}
                              step={1}
                              value={variant.stock_quantity}
                              onChange={(event) =>
                                updateVariant(index, { stock_quantity: parseStockQuantity(event.target.value) })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            className="self-end min-h-[42px] rounded-full border border-[#E6DDD0] bg-[#FAF6F0] hover:bg-[#FCE9E7] hover:text-[#A14D46] px-3.5 py-2 text-xs font-semibold text-[#7A695D] disabled:opacity-40 cursor-pointer transition-colors"
                            onClick={() => removeVariant(index)}
                          >
                            Убрать размер
                          </button>
                        </div>
                      ),
                  )}
                  <button type="button" className={action} onClick={() => addVariant(currentColor)}>
                    Добавить размер
                  </button>
                </div>

                <div className="pt-2 border-t border-[#E6DDD0]">
                  <h4 className="text-xs font-bold uppercase tracking-[0.08em] text-[#7A695D] mb-2.5">
                    Фотографии цвета
                  </h4>
                  {photoRows(currentColor)}
                </div>
              </section>
            )}

            <fieldset className="grid gap-3 rounded-2xl border border-[#EBE3D6] bg-[#FAF6F0]/50 p-4 sm:grid-cols-3">
              <legend className="px-2 font-serif text-sm font-normal text-[#4A3A0B]">Новый цвет</legend>
              <label className="text-xs font-semibold text-[#7A695D]">
                Название цвета
                <input className={input} value={newColor} onChange={(event) => setNewColor(event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-[#7A695D]">
                Оттенок
                <input
                  type="color"
                  className="mt-1.5 block size-10 rounded-xl border border-[#E6DDD0] bg-white p-1 cursor-pointer"
                  value={newHex}
                  onChange={(event) => setNewHex(event.target.value)}
                />
              </label>
              <label className="text-xs font-semibold text-[#7A695D]">
                Скопировать размеры из
                <select className={input} value={copySource} onChange={(event) => setCopySource(event.target.value)}>
                  <option value="">Начать с пустого размера</option>
                  {colorNames.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <div className="sm:col-span-3">
                <button type="button" className={action} onClick={addColor}>
                  Добавить цвет
                </button>
              </div>
            </fieldset>

            <details className="rounded-2xl border border-[#EBE3D6] bg-[#FAF6F0]/40 p-4">
              <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-[#4A3A0B]">
                Общие фотографии
              </summary>
              <div className="mt-3">{photoRows('')}</div>
            </details>

            {[
              ...new Set<string>(
                images.map((image) => image.color).filter((color) => color && !colorNames.includes(color)),
              ),
            ].map((color) => (
              <div key={color} className="rounded-2xl border border-[#E8D1CD] bg-[#FCE9E7]/40 p-4 space-y-2">
                <p className="text-xs font-semibold text-[#A14D46]">Переназначьте фотографии цвета «{color}»</p>
                {photoRows(color)}
              </div>
            ))}
          </div>
        )}

        {tab === 'Витрина' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {check('showOnHome', 'На главной')}
              {check('showInCatalog', 'В общем каталоге')}
              {check('isNew', 'Новинка')}
              {check('isHit', 'Хит')}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-[#7A695D]">
                Коллекция
                <select
                  aria-label="Коллекция"
                  className={input}
                  value={collectionId}
                  onChange={(event) => setField('collectionId', event.target.value)}
                >
                  <option value="">Без коллекции</option>
                  {collections.map((collection) => (
                    <option key={collection.id} value={collection.id}>
                      {collection.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-[#7A695D]">
                Цвет при открытии карточки
                <select
                  className={input}
                  value={defaultColor}
                  onChange={(event) => setField('defaultColor', event.target.value)}
                >
                  <option value="">Автоматически</option>
                  {colorNames.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>

            <fieldset className="rounded-2xl border border-[#EFE7D8] bg-[#FAF6F0]/60 p-4">
              <legend className="px-2 text-xs font-bold uppercase tracking-[0.08em] text-[#7A695D]">
                Дополнительные возрастные группы
              </legend>
              <div className="flex flex-wrap gap-2.5 mt-1">
                {EDITOR_AGE_OPTIONS.filter(({ id }) => AGE_OPTIONS.some((option) => option.id === id) || ageBands.includes(id)).map(({ id: ageId, label }) => {
                  const checked = ageBands.includes(ageId);
                  return (
                    <label
                      key={ageId}
                      className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[#4A3A0B] border-[#4A3A0B] text-[#F7F1E5]'
                          : 'bg-white border-[#E6DDD0] text-[#4A3A0B]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className={`h-4 w-4 shrink-0 cursor-pointer ${checked ? 'accent-[#E2A69B]' : 'accent-[#4A3A0B]'}`}
                        checked={checked}
                        onChange={() =>
                          setField(
                            'ageBands',
                            checked ? ageBands.filter((value) => value !== ageId) : [...ageBands, ageId],
                          )
                        }
                      />
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <button
                type="button"
                className={action}
                aria-expanded={preview}
                onClick={() => setPreview(!preview)}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Предпросмотр витрины</span>
                </span>
              </button>

              {preview && (
                <article className="mt-3 max-w-60 space-y-2 rounded-2xl border border-[#EBE3D6] bg-[#FAF6F0] p-3.5">
                  {previewPhoto && (
                    <img alt={name} src={previewPhoto} className="aspect-[4/5] w-full rounded-xl object-cover" />
                  )}
                  <h3 className="font-serif text-base text-[#4A3A0B]">{name || 'Название товара'}</h3>
                  {price && <p className="text-xs font-bold text-[#4A3A0B]">{price} сомони</p>}
                </article>
              )}
            </div>
          </div>
        )}

        {initialProduct && <AdminProductHistory productId={initialProduct.id} />}
      <footer className="space-y-2.5 border-t border-[#EFE7D8] pt-4 pb-1">
          {error && (
            <p role="alert" className="rounded-2xl bg-[#FCE9E7] px-3.5 py-2.5 text-xs font-semibold text-[#A14D46]">
              {error}
            </p>
          )}
          {stockConflict && (
            <button type="button" className={action} disabled={busy} onClick={() => void refreshDraftStock()}>
              Обновить остатки в черновике
            </button>
          )}
          {uploadingImageIndex !== null && (
            <p role="status" className="text-xs font-semibold text-[#C88B80]">
              Загружаем фото…
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2.5">
            <button type="button" className={action} disabled={busy} onClick={onCancel}>
              Закрыть редактор
            </button>
            <button type="submit" className={primary} disabled={busy}>
              {submitting ? 'Сохраняем…' : isEditing ? 'Сохранить изменения' : 'Создать товар'}
            </button>
          </div>
        </footer>
      </form>

      {/* Desktop Live Storefront Preview Rail (hidden on mobile/tablet so E2E strict-mode selectors stay single-instance) */}
      <aside className="hidden xl:block sticky top-6 rounded-[24px] border border-[#E6DDD0] bg-[#EFE7D8] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#7A695D]">
            Живой предпросмотр
          </span>
          <Sparkles className="w-3.5 h-3.5 text-[#C88B80]" />
        </div>

        <div className="rounded-[24px] bg-white border border-[#EBE3D6] overflow-hidden shadow-[0_14px_34px_rgba(74,58,11,0.08)]">
          <div className="relative aspect-[4/5] bg-[#FAF6F0]">
            {previewPhoto ? (
              <img src={previewPhoto} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#C88B80]">
                <ImageOff className="w-7 h-7" />
                <span className="text-[11px] text-[#7A695D]">Добавьте фото модели</span>
              </div>
            )}
            <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
              {isHit && (
                <span className="px-2.5 py-1 rounded-full bg-[#E2A69B] text-white text-[10px] font-semibold">
                  Хит
                </span>
              )}
              {isNew && (
                <span className="px-2.5 py-1 rounded-full bg-[#4A3A0B] text-[#F7F1E5] text-[10px] font-semibold">
                  Новинка
                </span>
              )}
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="font-serif text-lg text-[#4A3A0B] leading-snug truncate">
                {name.trim() || 'Новая модель'}
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-bold text-[#4A3A0B] tabular-nums">
                  {Number.isFinite(parsedPriceNum) ? `${formatPrice(parsedPriceNum)} с.` : '—'}
                </span>
                {Number.isFinite(parsedOldPriceNum) && parsedOldPriceNum > 0 && (
                  <span className="block text-[10px] text-[#7A695D] line-through tabular-nums">
                    {formatPrice(parsedOldPriceNum)} с.
                  </span>
                )}
              </div>
            </div>

            <div className="text-[11px] text-[#7A695D] truncate">
              {subcategory.trim() || CATEGORY_LABELS[categoryId] || 'Детская одежда'}
              {country.trim() ? ` · ${country.trim()}` : ''}
            </div>

            {previewColorHexes.length > 0 && (
              <div className="flex items-center gap-1.5 pt-0.5">
                {previewColorHexes.map((swatch) => (
                  <span
                    key={swatch.name}
                    title={swatch.name}
                    className={`w-4 h-4 rounded-full border border-[#4A3A0B]/20 ${
                      swatch.name === previewColor ? 'ring-2 ring-[#4A3A0B] ring-offset-1' : ''
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
            )}

            <div className="mt-2 w-full py-2.5 rounded-full bg-[#4A3A0B] text-[#F7F1E5] text-center text-xs font-semibold">
              В корзину
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white/80 border border-[#E6DDD0] p-3.5 space-y-2 text-[11px]">
          <div className="flex justify-between text-[#4A3A0B]">
            <span className="text-[#7A695D]">Склад</span>
            <strong className="tabular-nums">
              {totalStock} шт · {colorNames.length} цв. · {sizes.length} разм.
            </strong>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <span className={`px-2 py-0.5 rounded-full ${showOnHome ? 'bg-[#E8F5F0] text-[#2F7A43]' : 'bg-[#FAF6F0] text-[#7A695D]'}`}>
              {showOnHome ? 'На главной' : 'Скрыт с главной'}
            </span>
            <span className={`px-2 py-0.5 rounded-full ${showInCatalog ? 'bg-[#E8F5F0] text-[#2F7A43]' : 'bg-[#FAF6F0] text-[#7A695D]'}`}>
              {showInCatalog ? 'В каталоге' : 'Вне каталога'}
            </span>
            {selectedCollectionName && (
              <span className="px-2 py-0.5 rounded-full bg-[#F8EBE8] text-[#B7766A] font-medium">
                {selectedCollectionName}
              </span>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
