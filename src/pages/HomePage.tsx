import type { ProductCollection } from '../lib/collections';
import type { ShopLook } from '../lib/shopLooks';
import { LEGACY_AGES, ageBandsOverlap, productAgeBands } from '../lib/catalogOptions';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { Product, ProductCategory, ProductColor } from '../types';
import { CATEGORIES_INFO } from '../data/categories';
import { imageAttributes } from '../lib/images';
import { ProductCard } from '../components/ProductCard';
import { ShopTheLook } from '../components/ShopTheLook';
import { ChevronLeft, ChevronRight, ArrowRight, ShieldCheck, Heart, Truck, RefreshCw } from 'lucide-react';

interface HomePageProps {
  products: Product[];
  allProducts?: Product[];
  collections: ProductCollection[];
  looks?: ShopLook[];
  allowOfflineLooks?: boolean;
  onNavigateToCatalog: (category?: ProductCategory) => void;
  onOpenQuickView: (product: Product) => void;
  onAddToCart: (product: Product, color: ProductColor, size: string) => void;
  onToggleWishlist: (product: Product) => void;
  wishlistIds: string[];
  onSelectProduct: (product: Product) => void;
}

const AGE_TABS: { id: '0-2' | '2-5' | '6-10'; label: string }[] = [
  { id: '0-2', label: '0–2 года' },
  { id: '2-5', label: '2–5 лет' },
  { id: '6-10', label: '6–10 лет' },
];

const BRAND_STANDARDS = [
  {
    icon: ShieldCheck,
    title: 'Хлопковые ткани',
    description: 'Натуральный состав и мягкие фактуры в каждой модели.',
  },
  {
    icon: Heart,
    title: 'Безопасные швы',
    description: 'Плоские наружные швы и отсутствие колючих ярлыков.',
  },
  {
    icon: Truck,
    title: 'Доставка по стране',
    description: 'Быстрая отправка по Таджикистану и самовывоз в Худжанде.',
  },
  {
    icon: RefreshCw,
    title: 'Примерка до оплаты',
    description: 'Заказывайте смежные размеры и оплачивайте только то, что подошло.',
  },
];

function CollectionCarousel({ title, children }: React.PropsWithChildren<{ title: string }>) {
  const track = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  const itemCount = React.Children.count(children);
  useEffect(() => {
    updateScrollState();
    const el = track.current;
    if (!el) return;
    el.addEventListener('scroll', updateScrollState, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollState) : null;
    observer?.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', updateScrollState);
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, itemCount]);

  const scroll = (direction: number) => track.current?.scrollBy({
    left: direction * track.current.clientWidth * 0.75,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
  return (
    <section aria-label={title} className="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-serif text-2xl text-[#4A3A0B]">{title}</h2>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!canScrollLeft}
            onClick={() => scroll(-1)}
            aria-label="Предыдущие товары"
            className="min-h-11 min-w-11 rounded-full border border-[#E6DDD0] bg-white text-[#4A3A0B] hover:border-[#4A3A0B] hover:bg-[#FAF6F0] active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:border-[#E6DDD0] disabled:hover:bg-white"
          >
            <ChevronLeft className="mx-auto size-5" />
          </button>
          <button
            type="button"
            disabled={!canScrollRight}
            onClick={() => scroll(1)}
            aria-label="Следующие товары"
            className="min-h-11 min-w-11 rounded-full border border-[#E6DDD0] bg-white text-[#4A3A0B] hover:border-[#4A3A0B] hover:bg-[#FAF6F0] active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:border-[#E6DDD0] disabled:hover:bg-white"
          >
            <ChevronRight className="mx-auto size-5" />
          </button>
        </div>
      </div>
      <div ref={track} data-no-pull-refresh className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 no-scrollbar">{children}</div>
    </section>
  );
}

export const HomePage: React.FC<HomePageProps> = ({
  products,
  allProducts,
  collections,
  looks,
  allowOfflineLooks = false,
  onNavigateToCatalog,
  onOpenQuickView,
  onAddToCart,
  onToggleWishlist,
  wishlistIds,
  onSelectProduct,
}) => {
  const [selectedAge, setSelectedAge] = useState<'0-2' | '2-5' | '6-10'>('2-5');

  const wishlistIdSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);

  const displayProducts = useMemo(() => {
    const ageFiltered = products
      .filter((p) =>
        productAgeBands(p).some((band) =>
          LEGACY_AGES[selectedAge]?.some((age) => ageBandsOverlap(age, band)),
        ),
      )
      .slice(0, 4);
    return ageFiltered.length > 0 ? ageFiltered : products.slice(0, 4);
  }, [products, selectedAge]);

  const homeCollections = useMemo(() => {
    const byId = new Map<string, Product>(products.map((product) => [product.id, product]));
    return collections
      .filter((collection) => collection.home_visible)
      .map((collection) => ({
        collection,
        items: [...new Set<string>(collection.home_product_ids ?? [])].flatMap((id) => {
          const product = byId.get(id);
          return product ? [product] : [];
        }),
      }))
      .filter(({ items }) => items.length > 0);
  }, [collections, products]);

  return (
    <div className="pb-16 sm:pb-20">
      {/* 1. Interactive Shop the Look Hero */}
      <ShopTheLook
        products={allProducts ?? products}
        looks={looks}
        allowOfflineFallback={allowOfflineLooks}
        onAddToCart={onAddToCart}
        onSelectProduct={onSelectProduct}
      />

      {/* 2. Tactile Age & Height Capsule Selector + 4-Card Showcase */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-7 sm:mt-9">
        <h2 className="sr-only">Популярные модели AMINA KIDS</h2>
        <div className="flex justify-center mb-6 sm:mb-7">
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#F2E9DB]/90 rounded-full border border-[#E6DDD0] shadow-2xs overflow-x-auto max-w-full no-scrollbar"
            role="tablist"
            aria-label="Фильтр по возрасту"
          >
            {AGE_TABS.map((tab) => {
              const isActive = selectedAge === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedAge(tab.id)}
                  className={`relative min-h-[38px] px-3 min-[380px]:px-4 sm:px-5 py-1.5 rounded-full text-[11px] min-[380px]:text-xs font-medium transition-colors duration-200 cursor-pointer shrink-0 active:scale-[0.97] ${
                    isActive ? 'text-[#F7F1E5]' : 'text-[#4A3A0B]/80 hover:text-[#4A3A0B]'
                  }`}
                >
                  {isActive && (
                    <span
                      className="absolute inset-0 bg-[#4A3A0B] rounded-full shadow-xs transition-opacity duration-200"
                    />
                  )}
                  <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <m.div
            key={selectedAge}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          >
            <div
              className={`grid grid-cols-2 gap-3.5 sm:gap-5 ${
                displayProducts.length === 3
                  ? 'lg:grid-cols-3'
                  : displayProducts.length <= 2
                    ? 'lg:grid-cols-2 max-w-2xl mx-auto'
                    : 'lg:grid-cols-4'
              }`}
            >
              {displayProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenQuickView={onOpenQuickView}
                  onAddToCart={onAddToCart}
                  onToggleWishlist={onToggleWishlist}
                  isWishlisted={wishlistIdSet.has(product.id)}
                  onSelectProduct={onSelectProduct}
                />
              ))}
            </div>
          </m.div>
        </AnimatePresence>

        <div className="flex justify-center mt-7">
          <button
            type="button"
            onClick={() => onNavigateToCatalog()}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white border border-[#E6DDD0] text-xs font-medium text-[#4A3A0B] hover:border-[#4A3A0B] hover:bg-[#FAF6F0] active:scale-[0.97] transition-all cursor-pointer shadow-2xs group"
          >
            <span>Смотреть весь каталог</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </section>

      {homeCollections.map(({ collection, items }) => (
        <CollectionCarousel key={collection.id} title={collection.home_title || collection.name}>
          {items.map((product) => (
            <div key={product.id} className="w-[45%] shrink-0 snap-start sm:w-[30%] lg:w-[23%]">
              <ProductCard
                product={product}
                onOpenQuickView={onOpenQuickView}
                onAddToCart={onAddToCart}
                onToggleWishlist={onToggleWishlist}
                isWishlisted={wishlistIdSet.has(product.id)}
                onSelectProduct={onSelectProduct}
              />
            </div>
          ))}
        </CollectionCarousel>
      ))}

      {/* 3. Editorial Categories */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-14 sm:mt-20">
        <div className="flex items-end justify-between mb-5 sm:mb-7 gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--rose-accent)]">
              Коллекции
            </p>
            <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#4A3A0B] mt-0.5">
              Разделы каталога
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToCatalog()}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-[#4A3A0B] flex items-center gap-1 group cursor-pointer transition-colors"
          >
            <span>Все категории</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {CATEGORIES_INFO.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigateToCatalog(cat.id as ProductCategory)}
              className="group relative block w-full aspect-[4/5] rounded-[22px] overflow-hidden cursor-pointer border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.03)] hover:shadow-[0_14px_28px_rgba(74,58,11,0.09)] transition-all duration-200 active:scale-[0.985] select-none bg-[#EFE7D8] text-left"
            >
              <img
                src={cat.image}
                {...imageAttributes(cat.image)}
                alt=""
                className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.03]"
                sizes="(max-width: 640px) 48vw, 220px"
                loading="lazy"
                decoding="async"
              />
              <span className="absolute inset-0 bg-gradient-to-t from-[#2C2008]/75 via-[#2C2008]/15 to-transparent flex flex-col justify-end p-3.5 sm:p-4 text-white">
                <span className="block text-base sm:text-lg font-serif font-normal leading-tight">
                  {cat.title}
                </span>
                <span className="block text-[11px] text-white/80 line-clamp-1 mt-0.5 hidden sm:block">
                  {cat.subtitle}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Calm Boutique Standards */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 mt-14 sm:mt-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {BRAND_STANDARDS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white p-5 rounded-[22px] border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.025)] space-y-2.5"
              >
                <div className="w-10 h-10 rounded-full bg-[#F8EBE8] flex items-center justify-center text-[var(--rose-accent)]">
                  <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <h3 className="font-semibold text-[13px] text-[#4A3A0B]">{item.title}</h3>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
