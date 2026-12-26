import { AGE_OPTIONS, matchesCatalogVariant, matchesProductSearch, type AgeBand } from '../lib/catalogOptions';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Product, ProductCategory, FilterState, ProductColor } from '../types';
import type { ProductCollection } from '../lib/collections';
import { ProductCard } from '../components/ProductCard';
import { imageAttributes } from '../lib/images';
import { SlidersHorizontal, X, RotateCcw, Search, LayoutGrid, Square, Check, Sparkles } from 'lucide-react';
import { useBodyScrollLock } from '../utils/useBodyScrollLock';
import { useFocusTrap } from '../utils/useFocusTrap';
import { AnimatePresence, motion } from 'motion/react';

function formatModelCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} модель`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} модели`;
  return `${count} моделей`;
}

interface CatalogPageProps {
  products: Product[];
  collections: ProductCollection[];
  initialCategory?: ProductCategory | 'all';
  onCategoryChange?: (category: ProductCategory | 'all') => void;
  initialSearchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onOpenQuickView: (product: Product) => void;
  onAddToCart: (product: Product, color: ProductColor, size: string) => void;
  onToggleWishlist: (product: Product) => void;
  wishlistIds: string[];
  onSelectProduct: (product: Product) => void;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({
  products,
  collections,
  initialCategory = 'all',
  onCategoryChange,
  initialSearchQuery = '',
  onSearchQueryChange,
  onOpenQuickView,
  onAddToCart,
  onToggleWishlist,
  wishlistIds,
  onSelectProduct,
}) => {
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const selectedCollection = collections.find((collection) => collection.id === collectionId);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileGridCols, setMobileGridCols] = useState<1 | 2>(2);
  const filterSheetRef = useRef<HTMLDivElement>(null);

  useBodyScrollLock(mobileFilterOpen);
  useFocusTrap(mobileFilterOpen, filterSheetRef, () => setMobileFilterOpen(false));

  const [filters, setFilters] = useState<FilterState>({
    category: initialCategory,
    subcategory: 'all',
    gender: 'all',
    ageBands: [],
    sizes: [],
    colors: [],
    minPrice: 0,
    maxPrice: 10000,
    onlyDiscount: false,
    searchQuery: initialSearchQuery,
    sortBy: 'popular',
  });

  useEffect(() => {
    setFilters((current) => current.category === initialCategory ? current : { ...current, category: initialCategory });
  }, [initialCategory]);

  useEffect(() => {
    setFilters((current) => current.searchQuery === initialSearchQuery ? current : { ...current, searchQuery: initialSearchQuery });
  }, [initialSearchQuery]);

  const updateSearchQuery = (query: string) => {
    setFilters((current) => ({ ...current, searchQuery: query }));
    onSearchQueryChange?.(query);
  };

  const changeCategory = (category: ProductCategory | 'all') => {
    setFilters((current) => ({ ...current, category }));
    onCategoryChange?.(category);
  };

  const toggleAge = (age: AgeBand) => setFilters((current) => ({
    ...current,
    ageBands: current.ageBands.includes(age)
      ? current.ageBands.filter((value) => value !== age)
      : [...current.ageBands, age],
  }));

  const categoryLabels: Record<string, string> = {
    girls: 'Девочкам',
    boys: 'Мальчикам',
    babies: 'Малышам',
    accessories: 'Аксессуары',
  };

  const availableColors = [...new Map<string, ProductColor>(products.flatMap((product) => product.colors).map((color) => [color.hex, color])).values()];
  const availableSizes = [...new Set<string>(products.flatMap((product) => product.sizes))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
  const sizeFilter = (
    <fieldset className="space-y-2 border-t border-[#E8E0D5] pt-3">
      <legend className="text-xs font-bold">Размер</legend>
      <div className="flex flex-wrap gap-2">
        {availableSizes.map((size) => (
          <label key={size} className="flex min-h-9 items-center gap-1 rounded-lg bg-[#FAF6F0] px-2 text-xs">
            <input type="checkbox" checked={filters.sizes.includes(size)} onChange={() => setFilters((current) => ({
              ...current, sizes: current.sizes.includes(size) ? current.sizes.filter((value) => value !== size) : [...current.sizes, size],
            }))} />{size}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const handleResetFilters = () => {
    setFilters({
      category: 'all',
      subcategory: 'all',
      gender: 'all',
      ageBands: [],
      sizes: [],
      colors: [],
      minPrice: 0,
      maxPrice: 10000,
      onlyDiscount: false,
      searchQuery: '',
      sortBy: 'popular',
    });
    onCategoryChange?.('all');
    onSearchQueryChange?.('');
  };

  const toggleColorFilter = (colorHex: string) => {
    setFilters((prev) => ({
      ...prev,
      colors: prev.colors.includes(colorHex)
        ? prev.colors.filter((c) => c !== colorHex)
        : [...prev.colors, colorHex],
    }));
  };

  // Filter Logic
  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        if (selectedCollection ? p.collectionId !== selectedCollection.id : p.showInCatalog === false) return false;
        if (filters.category !== 'all' && p.category !== filters.category) return false;
        if (filters.gender !== 'all' && p.gender !== filters.gender && p.gender !== 'unisex') return false;
        if (!matchesCatalogVariant(p, filters.sizes, filters.colors, filters.ageBands)) return false;
        if (filters.onlyDiscount && !p.discount) return false;
        if (p.price < filters.minPrice || p.price > filters.maxPrice) return false;
        if (!matchesProductSearch(p, filters.searchQuery)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (filters.sortBy === 'rating') return b.rating - a.rating || b.reviewsCount - a.reviewsCount;
        if (filters.sortBy === 'price-asc') return a.price - b.price;
        if (filters.sortBy === 'price-desc') return b.price - a.price;
        if (filters.sortBy === 'discount') return (b.discount || 0) - (a.discount || 0);
        if (filters.sortBy === 'newest') return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0);
        return (b.isHit ? 1 : 0) - (a.isHit ? 1 : 0);
      });
  }, [products, filters, selectedCollection]);

  const activeFiltersCount =
    (filters.category !== 'all' ? 1 : 0) +
    (filters.gender !== 'all' ? 1 : 0) +
    filters.ageBands.length +
    (filters.onlyDiscount ? 1 : 0) +
    filters.sizes.length +
    filters.colors.length +
    (filters.minPrice > 0 || filters.maxPrice < 10000 ? 1 : 0);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-9 space-y-6 sm:space-y-8">
      {collections.length > 0 && (
        <section aria-label="Коллекции" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-serif">Коллекции</h2>
            {selectedCollection && (
              <button onClick={() => { setCollectionId(null); handleResetFilters(); }} className="min-h-11 text-sm underline">
                Весь каталог
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {collections.map((collection) => {
              const count = products.filter((p) => p.collectionId === collection.id).length;
              return (
                <button key={collection.id} aria-pressed={collectionId === collection.id}
                  onClick={() => { setCollectionId(collection.id); handleResetFilters(); }}
                  className="group overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white text-left cursor-pointer hover:border-[#E2A69B]/80 hover:shadow-[0_10px_24px_rgba(74,58,11,0.06)] transition-all duration-200 aria-pressed:ring-2 aria-pressed:ring-[var(--rose-accent)]">
                  {collection.cover_url ? (
                    <img src={collection.cover_url} {...imageAttributes(collection.cover_url)} alt="" sizes="(max-width: 640px) 48vw, 240px" loading="lazy" decoding="async" className="aspect-[3/2] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  ) : (
                    <div className="aspect-[3/2] w-full bg-gradient-to-br from-[#FAF6F0] via-[#F6EAE4] to-[#EFE7D8] border-b border-[#EFE7D8] flex flex-col items-center justify-center gap-1.5">
                      <span className="w-9 h-9 rounded-full bg-white/85 border border-[#E6DDD0] flex items-center justify-center text-[var(--rose-accent)] shadow-2xs">
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="font-serif text-[11px] tracking-[0.14em] uppercase text-[#4A3A0B]/70">AMINA KIDS</span>
                    </div>
                  )}
                  <span className="block p-3">
                    <span className="block text-sm font-semibold text-[#4A3A0B] group-hover:text-[var(--rose-accent)] transition-colors truncate">
                      {collection.name}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                      {formatModelCount(count)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {/* Title & Search bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E6DDD0] pb-5 sm:pb-6">
        <div>
          <h1 className="text-2xl sm:text-4xl font-serif text-[#4A3A0B] font-normal tracking-tight">
            {selectedCollection?.name ?? 'Коллекция AMINA KIDS'}
          </h1>
          <p className="text-xs sm:text-sm text-[#7A695D] mt-1 tabular-nums">
            Найдено <strong className="text-[#4A3A0B] font-semibold">{filteredProducts.length}</strong> моделей
          </p>
        </div>

        {/* Search input in catalog */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Искать в каталоге"
            placeholder="Искать в каталоге..."
            value={filters.searchQuery}
            onChange={(e) => updateSearchQuery(e.target.value)}
            className="w-full pl-9.5 pr-9 py-2.5 bg-white border border-[#E6DDD0] rounded-full text-base sm:text-xs text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] shadow-2xs placeholder-[#7A695D]/60 min-h-[44px]"
          />
          {filters.searchQuery && (
            <button
              onClick={() => updateSearchQuery('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[#4A3A0B] min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
              aria-label="Очистить поиск"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Grid */}
      <div className="flex flex-col lg:flex-row gap-6 sm:gap-8 items-start">
        {/* Desktop Sidebar Filters */}
        <aside className="hidden lg:flex w-64 border border-[#EBE3D6] p-5 rounded-[22px] flex-col gap-5 bg-white shrink-0 sticky top-24 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
          <div className="flex items-center justify-between border-b border-[#E8E0D5] pb-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#4A3A0B] flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#E2A69B]" />
              Фильтры
            </h3>
            {activeFiltersCount > 0 && (
              <button
                onClick={handleResetFilters}
                className="text-[11px] text-[var(--rose-accent)] hover:text-[var(--rose-accent-hover)] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Сбросить
              </button>
            )}
          </div>

          {/* Categories */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A695D]">Категория</span>
            <ul className="flex flex-col gap-1.5 text-xs font-medium">
              {[
                { id: 'all', label: 'Все модели' },
                { id: 'girls', label: 'Девочкам' },
                { id: 'boys', label: 'Мальчикам' },
                { id: 'babies', label: 'Малышам' },
                { id: 'accessories', label: 'Аксессуары' },
              ].map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => changeCategory(cat.id as ProductCategory | 'all')}
                    className={`w-full flex justify-between items-center py-1.5 px-2 rounded-lg text-left transition-colors cursor-pointer ${
                      filters.category === cat.id
                        ? 'bg-[#F8EBE8] text-[#4A3A0B] font-bold'
                        : 'text-[#4A3A0B]/80 hover:bg-[#FAF6F0] hover:text-[#4A3A0B]'
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span className="text-[10px] text-[#7A695D]">
                      {cat.id === 'all' ? products.length : products.filter((p) => p.category === cat.id).length}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {sizeFilter}
          {/* Age Group */}
          <div className="space-y-2 border-t border-[#E8E0D5] pt-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A695D]">Возраст</span>
            <div className="flex flex-col gap-1 text-xs">
              {AGE_OPTIONS.map((age) => (
                <button
                  key={age.id}
                  onClick={() => toggleAge(age.id)}
                  aria-pressed={filters.ageBands.includes(age.id)}
                  className={`text-left py-1.5 px-2 rounded-lg transition-colors cursor-pointer ${
                    filters.ageBands.includes(age.id)
                      ? 'bg-[#F8EBE8] text-[#4A3A0B] font-bold'
                      : 'text-[#4A3A0B]/80 hover:bg-[#FAF6F0]'
                  }`}
                >
                  {age.label}
                </button>
              ))}
            </div>
          </div>

          {/* Colors */}
          <div className="space-y-2.5 border-t border-[#E8E0D5] pt-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A695D]">Цветовая палитра</span>
            <div className="flex flex-wrap gap-2">
              {availableColors.map((c) => (
                <button
                  key={c.name}
                  onClick={() => toggleColorFilter(c.hex)}
                  title={c.name}
                  className={`w-6 h-6 rounded-full border transition-all cursor-pointer relative flex items-center justify-center ${
                    filters.colors.includes(c.hex)
                      ? 'ring-2 ring-offset-2 ring-[#4A3A0B] scale-110'
                      : 'border-black/15 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  aria-label={c.name}
                >
                  {filters.colors.includes(c.hex) && (
                    <Check className="w-3 h-3 text-white drop-shadow-sm" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Discount Only Toggle */}
          <div className="border-t border-[#E8E0D5] pt-4 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#4A3A0B]">
              Только со скидкой
            </span>
            <input
              type="checkbox"
              checked={filters.onlyDiscount}
              onChange={(e) => setFilters({ ...filters, onlyDiscount: e.target.checked })}
              className="accent-[#E2A69B] w-4 h-4 rounded cursor-pointer"
            />
          </div>

          {/* Quote Block */}
          <div className="mt-1 p-3.5 bg-[#FAF6F0] rounded-xl border border-[#E8E0D5]">
            <p className="text-[11px] leading-relaxed italic text-center text-[#7A695D]">
              «Одежда для прогулок, игр и отдыха.»
            </p>
          </div>
        </aside>

        {/* Catalog Content Area */}
        <div className="flex-1 space-y-4 sm:space-y-6 w-full">
          <h2 className="sr-only">Товары каталога</h2>
          {/* Top Control Bar (Mobile Filters toggle & Sorting & Grid Density) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 sm:p-3.5 rounded-2xl sm:rounded-3xl border border-[#E8E0D5]/80 shadow-[0_2px_10px_rgba(74,58,11,0.03)]">
            {/* Mobile Filter Trigger Button */}
            <button
              onClick={() => setMobileFilterOpen(true)}
              className="lg:hidden min-h-[44px] flex items-center gap-2 px-4 py-2 bg-[#FAF6F0] hover:bg-[#F8EBE8] text-[#4A3A0B] rounded-2xl text-xs font-bold border border-[#E8E0D5] active:scale-95 transition-all cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#E2A69B]" />
              <span>Фильтры</span>
              {activeFiltersCount > 0 && (
                <span className="min-w-[20px] h-[20px] px-1 rounded-full bg-[#4A3A0B] text-white text-[10px] flex items-center justify-center font-extrabold ml-0.5">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {/* Mobile View Toggle (1 col vs 2 col) */}
            <div className="sm:hidden flex items-center gap-1 bg-[#FAF6F0] p-1 rounded-2xl border border-[#E8E0D5]">
              <button
                onClick={() => setMobileGridCols(1)}
                className={`p-1.5 rounded-xl transition-colors ${
                  mobileGridCols === 1
                    ? 'bg-white text-[#4A3A0B] shadow-xs'
                    : 'text-[#7A695D] hover:text-[#4A3A0B]'
                }`}
                aria-label="1 колонка"
              >
                <Square className="w-4 h-4" />
              </button>
              <button
                onClick={() => setMobileGridCols(2)}
                className={`p-1.5 rounded-xl transition-colors ${
                  mobileGridCols === 2
                    ? 'bg-white text-[#4A3A0B] shadow-xs'
                    : 'text-[#7A695D] hover:text-[#4A3A0B]'
                }`}
                aria-label="2 колонки"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            {/* Sort Select */}
            <div className="flex items-center gap-2 text-xs text-[#7A695D] ml-auto">
              <span className="hidden sm:inline font-medium">Сортировка:</span>
              <select
                value={filters.sortBy}
                onChange={(e) => setFilters({ ...filters, sortBy: e.target.value as FilterState['sortBy'] })}
                className="bg-[#FAF6F0] border border-[#E8E0D5] rounded-2xl py-2 px-3.5 text-base sm:text-xs font-semibold text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] min-h-[44px] cursor-pointer"
              >
                <option value="popular">По популярности</option>
                <option value="rating">По рейтингу</option>
                <option value="price-asc">Сначала дешевле</option>
                <option value="price-desc">Сначала дороже</option>
                <option value="discount">По размеру скидки</option>
                <option value="newest">Новинки</option>
              </select>
            </div>
          </div>

            {/* Active filter chips */}
            {activeFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 p-1">
                <span className="text-xs text-[#7A695D] font-medium">Применено:</span>
                <AnimatePresence>
                  {filters.category !== 'all' && (
                    <motion.span
                      layout
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className="inline-flex items-center gap-1.5 pl-3 pr-1 py-0.5 bg-[#F8EBE8] text-[#4A3A0B] text-xs font-semibold rounded-full border border-[#E2A69B]/40"
                    >
                      <span>{categoryLabels[filters.category] ?? filters.category}</span>
                      <button
                        onClick={() => changeCategory('all')}
                        className="min-w-[28px] min-h-[28px] flex items-center justify-center hover:text-[#E2A69B] cursor-pointer"
                        aria-label="Удалить фильтр категории"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </motion.span>
                  )}
                  {filters.ageBands.length > 0 && (
                    <motion.span
                      layout
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className="inline-flex items-center gap-1.5 pl-3 pr-1 py-0.5 bg-[#FAF6F0] text-[#4A3A0B] text-xs font-semibold rounded-full border border-[#E8E0D5]"
                    >
                      <span>Возраст: {AGE_OPTIONS.filter(({ id }) => filters.ageBands.includes(id)).map(({ label }) => label).join(', ')}</span>
                      <button
                        onClick={() => setFilters({ ...filters, ageBands: [] })}
                        className="min-w-[28px] min-h-[28px] flex items-center justify-center hover:text-[#E2A69B] cursor-pointer"
                        aria-label="Удалить фильтр возраста"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </motion.span>
                  )}
                  {filters.colors.map((hex) => (
                    <motion.span
                      layout
                      key={hex}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className="inline-flex items-center gap-1.5 pl-3 pr-1 py-0.5 bg-[#FAF6F0] text-[#4A3A0B] text-xs font-semibold rounded-full border border-[#E8E0D5]"
                    >
                      <span className="w-2.5 h-2.5 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
                      <span>{availableColors.find((ac) => ac.hex === hex)?.name ?? hex}</span>
                      <button
                        onClick={() => toggleColorFilter(hex)}
                        className="min-w-[28px] min-h-[28px] flex items-center justify-center hover:text-[#E2A69B] cursor-pointer"
                        aria-label="Удалить фильтр цвета"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </motion.span>
                  ))}
                  {filters.onlyDiscount && (
                    <motion.span
                      layout
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className="inline-flex items-center gap-1.5 pl-3 pr-1 py-0.5 bg-[#F8EBE8] text-[#4A3A0B] text-xs font-semibold rounded-full border border-[#E2A69B]/40"
                    >
                      <span>Только скидки</span>
                      <button
                        onClick={() => setFilters({ ...filters, onlyDiscount: false })}
                        className="min-w-[28px] min-h-[28px] flex items-center justify-center hover:text-[#E2A69B] cursor-pointer"
                        aria-label="Удалить фильтр скидок"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </motion.span>
                  )}
                </AnimatePresence>
              <button
                onClick={handleResetFilters}
                className="text-xs text-[var(--rose-accent)] hover:text-[var(--rose-accent-hover)] font-bold ml-1 py-1 cursor-pointer transition-colors"
              >
                Сбросить всё
              </button>
            </div>
          )}

          {/* Product Cards Grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 sm:p-12 text-center border border-[#E8E0D5] space-y-4 shadow-sm">
              <div className="w-16 h-16 rounded-full bg-[#FAF6F0] text-[#E2A69B] flex items-center justify-center mx-auto border border-[#E8E0D5]">
                <Search className="w-7 h-7" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-[#4A3A0B]">Ничего не найдено</h3>
              <p className="text-xs sm:text-sm text-[#7A695D] max-w-sm mx-auto">
                Попробуйте изменить параметры или сбросить фильтры, чтобы увидеть модели
              </p>
              <button
                onClick={handleResetFilters}
                className="px-6 py-3 bg-[#4A3A0B] text-white text-xs font-bold rounded-xl hover:bg-[#2C2008] transition-colors cursor-pointer shadow-sm"
              >
                Сбросить фильтры
              </button>
            </div>
          ) : (
            <div
              className={`grid gap-3 sm:gap-6 ${
                mobileGridCols === 1 ? 'grid-cols-1' : 'grid-cols-2'
              } sm:grid-cols-2 lg:grid-cols-3`}
            >
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenQuickView={onOpenQuickView}
                  onAddToCart={(prod, col, sz) => onAddToCart(prod, col, sz)}
                  onToggleWishlist={onToggleWishlist}
                  isWishlisted={wishlistIds.includes(product.id)}
                  onSelectProduct={onSelectProduct}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filters Bottom Sheet */}
      <AnimatePresence>
        {mobileFilterOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Фильтры каталога"
          >
            {/* Backdrop */}
            <motion.div
              onClick={() => setMobileFilterOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-[#2C2008]/50 backdrop-blur-xs"
            />

            {/* Sheet Container */}
            <motion.div
              ref={filterSheetRef}
              initial={{ transform: 'translateY(100%)' }}
              animate={{ transform: 'translateY(0%)' }}
              exit={{ transform: 'translateY(100%)' }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
              className="relative bg-white rounded-t-3xl shadow-2xl max-h-[88dvh] overscroll-contain flex flex-col border-t border-[#E8E0D5] z-10"
            >
              {/* Mobile handle indicator */}
              <div className="w-12 h-1.5 bg-[#E8E0D5] rounded-full mx-auto mt-2.5 -mb-1 shrink-0" />

              {/* Sheet Handle & Header */}
              <div className="p-4 pb-3 border-b border-[#E8E0D5] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#E2A69B]" />
                  <h3 className="text-sm font-bold text-[#4A3A0B] uppercase tracking-wider">
                    Фильтры каталога
                  </h3>
                </div>
                <button
                  onClick={() => setMobileFilterOpen(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#7A695D] hover:text-[#4A3A0B] rounded-full hover:bg-[#FAF6F0] cursor-pointer"
                  aria-label="Закрыть фильтры"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Filter Content */}
              <div className="min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6 flex-1">
                {/* Category */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#4A3A0B] uppercase tracking-wider">
                    Категория
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { id: 'all', label: 'Все модели' },
                      { id: 'girls', label: 'Девочкам' },
                      { id: 'boys', label: 'Мальчикам' },
                      { id: 'babies', label: 'Малышам' },
                      { id: 'accessories', label: 'Аксессуары' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => changeCategory(cat.id as ProductCategory | 'all')}
                        className={`p-2.5 rounded-xl text-left font-semibold border transition-all cursor-pointer ${
                          filters.category === cat.id
                            ? 'bg-[#F8EBE8] border-[#E2A69B] text-[#4A3A0B] font-bold shadow-sm'
                            : 'bg-[#FAF6F0] border-[#E8E0D5] text-[#7A695D]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Age */}
                {sizeFilter}
                <div className="space-y-2 pt-4 border-t border-[#E8E0D5]">
                  <label className="text-xs font-bold text-[#4A3A0B] uppercase tracking-wider">
                    Возраст
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {AGE_OPTIONS.map((age) => (
                      <button
                        key={age.id}
                        onClick={() => toggleAge(age.id)}
                  aria-pressed={filters.ageBands.includes(age.id)}
                        className={`p-2.5 rounded-xl text-left font-semibold border transition-all cursor-pointer ${
                          filters.ageBands.includes(age.id)
                            ? 'bg-[#F8EBE8] border-[#E2A69B] text-[#4A3A0B] font-bold shadow-sm'
                            : 'bg-[#FAF6F0] border-[#E8E0D5] text-[#7A695D]'
                        }`}
                      >
                        {age.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Colors */}
                <div className="space-y-2 pt-4 border-t border-[#E8E0D5]">
                  <label className="text-xs font-bold text-[#4A3A0B] uppercase tracking-wider">
                    Цвет
                  </label>
                  <div className="flex flex-wrap gap-2.5">
                    {availableColors.map((c) => (
                      <button
                        key={c.name}
                        onClick={() => toggleColorFilter(c.hex)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                          filters.colors.includes(c.hex)
                            ? 'border-[#4A3A0B] bg-[#FAF6F0] font-bold ring-1 ring-[#4A3A0B]'
                            : 'border-[#E8E0D5] bg-white text-[#7A695D]'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full border border-black/10" style={{ backgroundColor: c.hex }} />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Discount checkbox */}
                <div className="pt-4 border-t border-[#E8E0D5] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#4A3A0B]">
                    Только со скидкой
                  </span>
                  <input
                    type="checkbox"
                    checked={filters.onlyDiscount}
                    onChange={(e) => setFilters({ ...filters, onlyDiscount: e.target.checked })}
                    className="accent-[#E2A69B] w-5 h-5 rounded cursor-pointer"
                  />
                </div>
              </div>

              {/* Sticky Bottom Actions */}
              <div className="p-4 border-t border-[#E8E0D5] bg-[#FAF6F0] flex items-center gap-3 pb-safe">
                <button
                  onClick={handleResetFilters}
                  className="py-3 px-4 border border-[#E8E0D5] bg-white text-[#7A695D] text-xs font-bold rounded-2xl hover:bg-[#F8EBE8] hover:text-[#4A3A0B] transition-colors min-h-[46px] cursor-pointer"
                >
                  Сбросить
                </button>
                <button
                  onClick={() => setMobileFilterOpen(false)}
                  className="flex-1 py-3 px-4 bg-[#4A3A0B] text-white text-xs font-extrabold rounded-2xl hover:bg-[#2C2008] transition-colors shadow-md min-h-[46px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Показать товары</span>
                  <span className="bg-[#E2A69B] text-white text-[11px] font-bold px-2 py-0.5 rounded-full">
                    {filteredProducts.length}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

