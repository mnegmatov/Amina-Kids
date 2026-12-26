import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Plus,
  AlertCircle,
  CheckCircle2,
  PackageX,
  ImageOff,
  Search,
  SlidersHorizontal,
  Archive,
  RotateCcw,
} from 'lucide-react';
import { formatPrice } from '../../utils/format';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { AdminShell } from '../AdminShell';
import {
  AdminProductListItem,
  AdminProductRow,
  AdminVariantRow,
  fetchAdminProducts,
  fetchAdminProductVariants,
  deleteAdminProduct,
  setAdminProductArchived,
  AdminProductsError,
} from './adminProducts';
import { fetchProductCollections, type ProductCollection } from '../../lib/collections';
import { AdminCollections } from './AdminCollections';
import { AdminProductForm, hasProductDraft } from './AdminProductForm';
import { collectProductPhotoUrls, deleteUnusedProductImages, getPrimaryProductImage } from './productImages';
import { QuickStock } from './QuickStock';

const CATEGORY_LABELS: Record<string, string> = {
  girls: 'Девочкам',
  boys: 'Мальчикам',
  babies: 'Малышам',
  accessories: 'Аксессуары',
};

type View =
  | { mode: 'list' }
  | { mode: 'create' }
  | { mode: 'edit'; product: AdminProductRow; variants: AdminVariantRow[] };

interface AdminProductsPageProps {
  user?: User | null;
}

export const AdminProductsPage: React.FC<AdminProductsPageProps> = ({ user }) => {
  const adminId = user?.id ?? 'admin';
  const [collections, setCollections] = useState<ProductCollection[]>([]);
  const [products, setProducts] = useState<AdminProductListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>({ mode: 'list' });
  const [successMessage, setSuccessMessage] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const archivingRef = useRef(false);
  const deletingRef = useRef(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const [deleteError, setDeleteError] = useState('');
  const [editLoadingId, setEditLoadingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [quickStock, setQuickStock] = useState<AdminProductListItem | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, true>>({});

  const loadCollections = useCallback(async () => setCollections(await fetchProductCollections()), []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [data] = await Promise.all([fetchAdminProducts(), loadCollections()]);
      setProducts(data);
    } catch (err) {
      console.error('Failed to load admin products:', err);
      setError(err instanceof AdminProductsError ? err.message : 'Не удалось загрузить товары.');
    } finally {
      setLoading(false);
    }
  }, [loadCollections]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  const openCreate = () => setView({ mode: 'create' });

  const openEdit = async (product: AdminProductListItem) => {
    setEditLoadingId(product.id);
    setError('');
    try {
      const variants = await fetchAdminProductVariants(product.id);
      setView({ mode: 'edit', product, variants });
    } catch (err) {
      console.error('Failed to load product variants:', err);
      setError(err instanceof AdminProductsError ? err.message : 'Не удалось загрузить товар для редактирования.');
    } finally {
      setEditLoadingId(null);
    }
  };

  const backToList = () => {
    setError('');
    setView({ mode: 'list' });
  };

  const handleSaved = (message: string) => {
    setView({ mode: 'list' });
    setSuccessMessage(message);
    loadProducts();
  };

  const toggleArchive = async (product: AdminProductListItem) => {
    if (archivingRef.current || deletingRef.current) return;
    archivingRef.current = true;
    setArchivingId(product.id);
    setError('');
    try {
      await setAdminProductArchived(product.id, !product.archived_at);
      setSuccessMessage(product.archived_at ? 'Товар восстановлен.' : 'Товар скрыт с витрины.');
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось изменить статус товара.');
    } finally {
      archivingRef.current = false;
      setArchivingId(null);
    }
  };

  const deleteTarget = pendingDeleteId ? products.find((product) => product.id === pendingDeleteId) ?? null : null;

  const confirmDelete = async () => {
    if (!pendingDeleteId || deletingRef.current || archivingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      const photoUrls = collectProductPhotoUrls(deleteTarget);
      const result = await deleteAdminProduct(pendingDeleteId);
      setPendingDeleteId(null);
      if (result.deleted) {
        setSuccessMessage('Товар удалён безвозвратно.');
        await deleteUnusedProductImages(photoUrls);
      } else if (result.archived) {
        setSuccessMessage(
          result.reason === 'active_orders'
            ? `Товар участвует в незавершённых заказах (${result.activeOrders || result.orderCount}), поэтому не удалён, а перенесён в архив. Остатки и состав заказов сохранены.`
            : result.reason === 'order_history'
              ? `У товара есть история продаж (заказов: ${result.orderCount}), поэтому он не удалён, а перенесён в архив. История заказов сохранена.`
              : 'Товар связан с заказами или историей продаж, поэтому не удалён, а безопасно перенесён в архив.',
        );
      } else {
        setDeleteError('Сервер не подтвердил удаление товара. Обновите список и повторите действие.');
      }
      await loadProducts();
    } catch (err) {
      console.error('Failed to delete product:', err);
      setDeleteError(err instanceof AdminProductsError ? err.message : 'Не удалось удалить товар.');
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const filtered = products.filter((product) => {
    const search = query.trim().toLowerCase();
    const matchesSearch =
      !search || product.name.toLowerCase().includes(search) || product.id.toLowerCase().includes(search);
    if (!matchesSearch) return false;
    if (statusFilter === 'active') return !product.archived_at && product.in_stock;
    if (statusFilter === 'empty') return product.totalStock <= 0;
    if (statusFilter === 'archived') return Boolean(product.archived_at);
    return true;
  });

  useBodyScrollLock(pendingDeleteId !== null);
  useFocusTrap(pendingDeleteId !== null, deleteDialogRef, () => {
    if (!deleting) setPendingDeleteId(null);
  });

  useEffect(() => {
    if (!pendingDeleteId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setPendingDeleteId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteId, deleting]);

  const headerActions =
    view.mode === 'list' ? (
      <button
        onClick={openCreate}
        className="flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] active:scale-[0.97] transition-all cursor-pointer shadow-xs"
      >
        <Plus className="w-4 h-4" />
        <span>{hasProductDraft(adminId) ? 'Продолжить черновик' : 'Добавить товар'}</span>
      </button>
    ) : (
      <button
        onClick={backToList}
        className="flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-white border border-[#E6DDD0] text-xs font-medium text-[#4A3A0B] rounded-full hover:bg-[#FAF6F0] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>К списку товаров</span>
      </button>
    );

  return (
    <AdminShell
      activePath="/admin/products"
      title={view.mode === 'list' ? 'Товары и коллекции' : view.mode === 'create' ? 'Студия · Новый товар' : 'Студия · Редактор товара'}
      subtitle={
        view.mode === 'list'
          ? loading
            ? 'Загружаем каталог...'
            : `Моделей в каталоге: ${products.length} · Коллекций: ${collections.length}`
          : 'Редактируйте детали, галереи по цветам и живое размещение на витрине'
      }
      user={user}
      headerActions={headerActions}
    >
      <div>
        {successMessage && (
          <div className="mb-5 flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#E8F5F0] border border-[#CBE7DB] text-[#2F7A43]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <p className="text-xs font-semibold">{successMessage}</p>
          </div>
        )}

        {view.mode === 'create' && (
          <AdminProductForm
            adminId={adminId}
            collections={collections}
            onCancel={backToList}
            onSaved={() => handleSaved('Товар успешно создан.')}
          />
        )}

        {view.mode === 'edit' && (
          <AdminProductForm
            adminId={adminId}
            collections={collections}
            initialProduct={view.product}
            initialVariants={view.variants}
            onCancel={backToList}
            onSaved={() => handleSaved('Изменения сохранены.')}
          />
        )}

        {view.mode === 'list' && (
          <>
            <AdminCollections products={products} collections={collections} onSaved={loadProducts} />

            <div className="my-4 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#7A695D] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  aria-label="Поиск товаров"
                  placeholder="Поиск по названию или ID"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="w-full min-h-[44px] rounded-full border border-[#E6DDD0] bg-white pl-10 pr-4 text-sm text-[#4A3A0B] outline-none focus:border-[#E2A69B]"
                />
              </div>
              <select
                aria-label="Статус товаров"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="min-h-[44px] rounded-full border border-[#E6DDD0] bg-white px-4 text-sm font-medium text-[#4A3A0B] outline-none cursor-pointer"
              >
                <option value="all">Все товары</option>
                <option value="active">На витрине</option>
                <option value="empty">Нет в наличии</option>
                <option value="archived">Архив</option>
              </select>
            </div>

            {quickStock && (
              <QuickStock
                key={quickStock.id}
                productId={quickStock.id}
                productName={quickStock.name}
                onClose={() => setQuickStock(null)}
                onSaved={loadProducts}
              />
            )}

            {error && (
              <div className="mb-5 flex items-start justify-between gap-3 px-4 py-3 rounded-2xl bg-[#FCE9E7] border border-[#E8D1CD] text-[#A14D46]">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium leading-relaxed">{error}</p>
                </div>
                <button
                  onClick={loadProducts}
                  className="shrink-0 text-[11px] font-bold underline cursor-pointer"
                >
                  Повторить
                </button>
              </div>
            )}

            {loading ? (
              <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-12 flex items-center justify-center">
                <div className="w-6 h-6 border-2 border-[#E2A69B] border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              error ? null : (
                <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-12 flex flex-col items-center text-center gap-2">
                  <PackageX className="w-8 h-8 text-[#E2A69B]" />
                  <p className="text-sm font-semibold text-[#4A3A0B]">
                    {products.length ? 'По этому запросу ничего не найдено' : 'Товаров пока нет'}
                  </p>
                </div>
              )
            ) : (
              <>
                {/* Mobile Cards List (< md) */}
                <div className="md:hidden space-y-3.5">
                  {filtered.map((p) => {
                    const collectionName = collections.find((c) => c.id === p.collection_id)?.name;
                    const thumbUrl = failedThumbIds[p.id] ? null : getPrimaryProductImage(p);
                    return (
                      <div
                        key={p.id}
                        className="bg-white rounded-[22px] border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.025)] p-4 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={p.name}
                              onError={() =>
                                setFailedThumbIds((prev) => (prev[p.id] ? prev : { ...prev, [p.id]: true }))
                              }
                              className="w-16 h-16 rounded-2xl object-cover bg-[#FAF6F0] border border-[#EBE3D6] shrink-0"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-2xl bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center shrink-0 border border-[#EBE3D6]">
                              <ImageOff className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <h4 className="font-serif text-base font-normal text-[#4A3A0B] leading-snug line-clamp-2">
                              {p.name}
                            </h4>
                            <p className="text-[11px] text-[#7A695D] mt-0.5">
                              {CATEGORY_LABELS[p.category_id] ?? p.category_id}
                              {p.subcategory ? ` · ${p.subcategory}` : ''}
                            </p>
                            <p className="text-[10px] text-[#7A695D]/80 font-mono mt-0.5 truncate">{p.id}</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2.5 border-t border-[#F0E9E1] text-xs">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-[#7A695D] block">Цена</span>
                            <span className="text-sm font-bold text-[#4A3A0B]">{formatPrice(p.price)} сомони</span>
                            {p.old_price != null && (
                              <span className="text-[11px] text-[#7A695D] line-through ml-1.5">
                                {formatPrice(p.old_price)} с.
                              </span>
                            )}
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] uppercase tracking-wider text-[#7A695D] block">Склад</span>
                            <span className="font-semibold text-[#4A3A0B]">
                              {p.variantCount} вар. · {p.totalStock} шт.
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${
                              p.archived_at
                                ? 'bg-[#EFE7D8] text-[#7A695D]'
                                : p.in_stock
                                  ? 'bg-[#E8F5F0] text-[#2F7A43]'
                                  : 'bg-[#FCE9E7] text-[#A14D46]'
                            }`}
                          >
                            {p.archived_at ? 'В архиве' : p.in_stock ? 'В наличии' : 'Нет в наличии'}
                          </span>
                          {p.is_new && (
                            <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#F8EBE8] text-[#B7766A]">
                              Новинка
                            </span>
                          )}
                          {p.is_hit && (
                            <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#FFF3D8] text-[#8B6508]">
                              Хит
                            </span>
                          )}
                          {collectionName && (
                            <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FAF6F0] border border-[#EBE3D6] text-[#4A3A0B]">
                              {collectionName}
                            </span>
                          )}
                          {p.lowStockVariantCount > 0 && (
                            <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#FFF3D8] text-[#8B6508]">
                              Мало: {p.lowStockVariantCount}
                            </span>
                          )}
                        </div>

                        <div className="pt-2.5 border-t border-[#F0E9E1] flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="min-h-[40px] px-3.5 rounded-full bg-[#FAF6F0] border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] cursor-pointer"
                            onClick={() => setQuickStock(p)}
                          >
                            Остатки
                          </button>
                          <button
                            onClick={() => openEdit(p)}
                            disabled={editLoadingId === p.id}
                            className="flex-1 min-h-[40px] px-4 py-2 bg-[#4A3A0B] hover:bg-[#2C2008] text-[#F7F1E5] text-xs font-semibold rounded-full transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>
                              {editLoadingId === p.id
                                ? 'Загрузка...'
                                : hasProductDraft(adminId, p.id)
                                  ? 'Открыть черновик'
                                  : 'Редактировать'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={archivingId !== null || deleting}
                            onClick={() => void toggleArchive(p)}
                            className="min-h-[40px] px-3 rounded-full border border-[#E6DDD0] bg-white text-xs font-semibold text-[#4A3A0B] disabled:opacity-50 cursor-pointer"
                          >
                            {p.archived_at ? 'Восстановить' : 'Архивировать'}
                          </button>
                          <button
                            onClick={() => {
                              setDeleteError('');
                              setPendingDeleteId(p.id);
                            }}
                            className="min-h-[40px] min-w-[40px] px-2.5 bg-[#FCE9E7] hover:bg-[#F7D7D4] text-[#A14D46] rounded-full transition-colors flex items-center justify-center cursor-pointer"
                            title="Удалить"
                            aria-label="Удалить"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table View (>= md) */}
                <div className="hidden md:block bg-white rounded-[22px] border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.025)] overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E6DDD0] bg-[#FAF6F0]">
                        <th className="px-4 py-3.5 text-[10px] font-bold text-[#7A695D] uppercase tracking-wider">Товар</th>
                        <th className="px-3 py-3.5 text-[10px] font-bold text-[#7A695D] uppercase tracking-wider">Категория и витрина</th>
                        <th className="px-3 py-3.5 text-[10px] font-bold text-[#7A695D] uppercase tracking-wider whitespace-nowrap">Цена</th>
                        <th className="px-3 py-3.5 text-[10px] font-bold text-[#7A695D] uppercase tracking-wider whitespace-nowrap">Остаток</th>
                        <th className="px-3 py-3.5 text-[10px] font-bold text-[#7A695D] uppercase tracking-wider">Статус</th>
                        <th className="px-4 py-3.5 text-[10px] font-bold text-[#7A695D] uppercase tracking-wider text-right whitespace-nowrap">
                          Действия
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3ECE0]">
                      {filtered.map((p) => {
                        const collectionName = collections.find((c) => c.id === p.collection_id)?.name;
                        const thumbUrl = failedThumbIds[p.id] ? null : getPrimaryProductImage(p);
                        return (
                          <tr key={p.id} className="hover:bg-[#FAF6F0]/50 transition-colors">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3 min-w-0">
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt={p.name}
                                    onError={() =>
                                      setFailedThumbIds((prev) => (prev[p.id] ? prev : { ...prev, [p.id]: true }))
                                    }
                                    className="w-12 h-14 rounded-xl object-cover bg-[#FAF6F0] border border-[#EBE3D6] shrink-0"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="w-12 h-14 rounded-xl bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center shrink-0">
                                    <ImageOff className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#4A3A0B] truncate max-w-[180px] xl:max-w-[230px]">{p.name}</p>
                                  <p className="text-[11px] text-[#7A695D] font-mono truncate max-w-[160px] xl:max-w-[200px]">{p.id}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3.5 text-xs text-[#4A3A0B]">
                              <div className="font-medium leading-snug">
                                {CATEGORY_LABELS[p.category_id] ?? p.category_id}
                                {p.subcategory ? ` · ${p.subcategory}` : ''}
                              </div>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {p.show_on_home !== false && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FAF6F0] border border-[#EFE7D8] text-[#7A695D] whitespace-nowrap">
                                    Главная
                                  </span>
                                )}
                                {p.show_in_catalog !== false && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FAF6F0] border border-[#EFE7D8] text-[#7A695D] whitespace-nowrap">
                                    Каталог
                                  </span>
                                )}
                                {collectionName && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F8EBE8] text-[#B7766A] font-medium whitespace-nowrap">
                                    {collectionName}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3.5 text-xs whitespace-nowrap">
                              <span className="font-bold text-[#4A3A0B] tabular-nums">{formatPrice(p.price)} с.</span>
                              {p.old_price != null && (
                                <div className="text-[11px] text-[#7A695D] line-through tabular-nums">
                                  {formatPrice(p.old_price)} с.
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3.5 text-xs text-[#4A3A0B] whitespace-nowrap">
                              <div className="tabular-nums">{p.variantCount} вар. · {p.totalStock} шт.</div>
                              <div
                                className={`text-[11px] font-semibold mt-0.5 ${
                                  p.totalStock <= 0
                                    ? 'text-[#A14D46]'
                                    : p.lowStockVariantCount > 0
                                      ? 'text-[#8B6508]'
                                      : 'text-[#2F7A43]'
                                }`}
                              >
                                {p.totalStock <= 0
                                  ? 'Нет в наличии'
                                  : p.lowStockVariantCount > 0
                                    ? `Мало: ${p.lowStockVariantCount} вар.`
                                    : 'В наличии'}
                              </div>
                            </td>
                            <td className="px-3 py-3.5">
                              <div className="flex flex-col items-start gap-1">
                                {p.is_new && (
                                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#F8EBE8] text-[#B7766A] whitespace-nowrap">
                                    Новинка
                                  </span>
                                )}
                                {p.is_hit && (
                                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#FFF3D8] text-[#8B6508] whitespace-nowrap">
                                    Хит
                                  </span>
                                )}
                                <span
                                  className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                                    p.archived_at
                                      ? 'bg-[#EFE7D8] text-[#7A695D]'
                                      : p.in_stock
                                        ? 'bg-[#E8F5F0] text-[#2F7A43]'
                                        : 'bg-[#FCE9E7] text-[#A14D46]'
                                  }`}
                                >
                                  {p.archived_at ? 'В архиве' : p.in_stock ? 'В наличии' : 'Нет в наличии'}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  className="min-h-[36px] px-2.5 rounded-full bg-[#FAF6F0] hover:bg-[#EFE7D8] border border-[#E6DDD0] text-xs font-semibold text-[#4A3A0B] inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  onClick={() => setQuickStock(p)}
                                >
                                  <SlidersHorizontal className="w-3 h-3 text-[#7A695D]" />
                                  <span>Остатки</span>
                                </button>
                                <button
                                  onClick={() => openEdit(p)}
                                  disabled={editLoadingId === p.id}
                                  className="min-h-[36px] min-w-[36px] rounded-full bg-white hover:bg-[#FAF6F0] border border-[#E6DDD0] text-[#4A3A0B] transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center"
                                  title={hasProductDraft(adminId, p.id) ? 'Открыть черновик' : 'Редактировать'}
                                  aria-label={hasProductDraft(adminId, p.id) ? 'Открыть черновик' : 'Редактировать'}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={archivingId !== null || deleting}
                                  onClick={() => void toggleArchive(p)}
                                  title={p.archived_at ? 'Восстановить' : 'Архивировать'}
                                  aria-label={p.archived_at ? 'Восстановить' : 'Архивировать'}
                                  className="min-h-[36px] min-w-[36px] rounded-full bg-white hover:bg-[#FAF6F0] border border-[#E6DDD0] text-[#4A3A0B] disabled:opacity-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  {p.archived_at ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5 text-[#7A695D]" />}
                                </button>
                                <button
                                  onClick={() => {
                                    setDeleteError('');
                                    setPendingDeleteId(p.id);
                                  }}
                                  className="min-h-[36px] min-w-[36px] text-[#7A695D] hover:text-[#A14D46] hover:bg-[#FCE9E7] rounded-full transition-colors cursor-pointer inline-flex items-center justify-center"
                                  title="Удалить"
                                  aria-label="Удалить"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-safe"
          role="presentation"
        >
          <div
            className="absolute inset-0 bg-[#4A3A0B]/35 backdrop-blur-sm"
            onClick={() => (deleting ? null : setPendingDeleteId(null))}
            role="presentation"
          />
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-product-dialog-title"
            className="relative w-full max-w-sm bg-white rounded-[24px] shadow-2xl p-6 border border-[#EBE3D6]"
          >
            <h3 id="delete-product-dialog-title" className="font-serif text-lg font-normal text-[#4A3A0B] mb-2">
              Удалить товар?
            </h3>
            <p className="text-xs text-[#7A695D] leading-relaxed mb-5">
              Товар «{deleteTarget?.name ?? pendingDeleteId}» и все его варианты (цвета/размеры) будут удалены безвозвратно.
              Если у товара есть заказы или история продаж, он не удалится, а автоматически перейдёт в архив — заказы и остатки сохранятся.
            </p>
            {deleteError && (
              <div className="mb-4 flex items-start gap-2 p-3 rounded-2xl bg-[#FCE9E7] border border-[#E8D1CD] text-[#A14D46]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-[11px] font-medium leading-relaxed">{deleteError}</p>
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                disabled={deleting}
                className="min-h-[42px] px-4 py-2 border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] rounded-full hover:bg-[#FAF6F0] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="min-h-[42px] px-5 py-2 bg-[#A14D46] text-white text-xs font-semibold rounded-full hover:bg-[#8B3E38] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Удаляем...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
};
