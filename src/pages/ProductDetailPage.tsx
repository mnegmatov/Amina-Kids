import { imagesForColor, variantChoices } from '../lib/catalogOptions';
import { imageAttributes } from '../lib/images';
import { DEFAULT_DELIVERY_CONFIG, minDeliveryFee, type DeliveryConfig } from '../lib/deliveryMath';
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Product, ProductColor, ProductReview } from '../types';
import { ProductCard } from '../components/ProductCard';
import { ProductRating } from '../components/ProductRating';
import { CATEGORIES_INFO } from '../data/categories';
import { isCatalogIllustration } from '../data/catalogImages';
import { Star, Heart, ShoppingBag, MapPin, Truck, Check, ChevronRight, ChevronLeft, Zap, ArrowLeft } from 'lucide-react';
import { formatPrice } from '../utils/format';
import { fetchApprovedReviews } from '../lib/reviews';
import { AnimatePresence, m } from 'motion/react';

interface ProductDetailPageProps {
  product: Product;
  allProducts: Product[];
  onAddToCart: (product: Product, color: ProductColor, size: string, quantity: number) => void;
  onToggleWishlist: (product: Product) => void;
  isWishlisted: boolean;
  onOpenSizeChart: () => void;
  onOpenQuickBuy: (product: Product, color: ProductColor, size: string, quantity: number) => void;
  onNavigateToCatalog: () => void;
  onSelectProduct: (product: Product) => void;
  onOpenQuickView: (product: Product) => void;
  wishlistIds: string[];
  deliveryConfig?: DeliveryConfig;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  allProducts,
  onAddToCart,
  onToggleWishlist,
  isWishlisted,
  onOpenSizeChart,
  onOpenQuickBuy,
  onNavigateToCatalog,
  onSelectProduct,
  onOpenQuickView,
  wishlistIds,
  deliveryConfig = DEFAULT_DELIVERY_CONFIG,
}) => {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedColor, setSelectedColor] = useState<ProductColor>(product.colors[0] || { name: 'Основной', hex: '#E2A69B' });
  const [selectedSize, setSelectedSize] = useState<string>(product.colors[0] ? variantChoices(product, product.colors[0]).find(({ stock }) => stock > 0)?.size ?? '' : '');
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<'desc' | 'composition' | 'shipping' | 'reviews'>('desc');
  const [added, setAdded] = useState(false);

  // Sync state if product changes
  useEffect(() => {
    setActiveImageIndex(0);
    if (product.colors.length > 0) setSelectedColor(product.colors[0]);
    if (product.sizes.length > 0) setSelectedSize(product.colors[0] ? variantChoices(product, product.colors[0]).find(({ stock }) => stock > 0)?.size ?? '' : '');
    setQuantity(1);
  }, [product.id]);

  // Mobile Sticky Buy Bar trigger via IntersectionObserver
  const mainCtaRef = useRef<HTMLDivElement>(null);
  const sizeSectionRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);

  useEffect(() => {
    const target = mainCtaRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        // If the main purchase block is NOT intersecting and is above the viewport, show sticky bar
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0.1 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Touch Swipe for mobile gallery with vertical scroll protection
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);
  const touchEndY = useRef<number | null>(null);

  const choices = useMemo(
    () => (product && selectedColor ? variantChoices(product, selectedColor) : []),
    [product, selectedColor],
  );
  const availableStock = choices.find(({ size }) => size === selectedSize)?.stock ?? 0;
  const hasColorStock = choices.some(({ stock }) => stock > 0);
  const isOutOfStock = !product.inStock || !hasColorStock;
  const needsSize = product.inStock && hasColorStock && !selectedSize;
  const canPurchase = Boolean(selectedSize) && product.inStock && availableStock > 0 && quantity <= availableStock;
  const gallery = useMemo(
    () => (product && selectedColor ? imagesForColor(product, selectedColor) : []),
    [product, selectedColor],
  );
  const activeImage = gallery[activeImageIndex] ?? gallery[0];
  const wishlistIdSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const chooseColor = (color: ProductColor) => {
    if (!product || color.name === selectedColor?.name) return;
    setSelectedColor(color);
    setActiveImageIndex(0);
    setQuantity(1);
    setAdded(false);
    if (!variantChoices(product, color).some(({ size, stock }) => size === selectedSize && stock > 0)) {
      setSelectedSize('');
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    touchEndX.current = null;
    touchEndY.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
    touchEndY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = () => {
    if (
      touchStartX.current === null ||
      touchEndX.current === null ||
      touchStartY.current === null ||
      touchEndY.current === null
    ) {
      return;
    }
    const diffX = touchStartX.current - touchEndX.current;
    const diffY = touchStartY.current - touchEndY.current;
    const minSwipeDistance = 45;

    // If the movement was predominantly horizontal, change image
    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > minSwipeDistance) {
      if (diffX > 0 && activeImageIndex < gallery.length - 1) {
        setActiveImageIndex((prev) => prev + 1);
      } else if (diffX < 0 && activeImageIndex > 0) {
        setActiveImageIndex((prev) => prev - 1);
      }
    }
  };

  // Reviews are loaded from Supabase (approved only — see lib/reviews.ts)
  const [reviewsList, setReviewsList] = useState<ProductReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsRevision, setReviewsRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setReviewsLoading(true);
    setReviewsError('');
    setReviewsList([]);
    fetchApprovedReviews(product.id)
      .then((reviews) => {
        if (!cancelled) setReviewsList(reviews);
      })
      .catch((err) => {
        console.error('Failed to load reviews:', err);
        if (!cancelled) setReviewsError('Не удалось загрузить отзывы.');
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [product.id, reviewsRevision]);

  const handleAddToCart = () => {
    if (!availableStock || quantity > availableStock) return;
    onAddToCart(product, selectedColor, selectedSize, quantity);
    setAdded(true);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      addedTimerRef.current = null;
      setAdded(false);
    }, 2000);
  };

  const similarProducts = useMemo(
    () => allProducts.filter((p) => p.category === product.category && p.id !== product.id).slice(0, 4),
    [allProducts, product.category, product.id],
  );


  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-8 space-y-8 sm:space-y-12 pb-28 sm:pb-20 lg:pb-10">
      {/* Top Bar: Back Button & Breadcrumbs */}
      <div className="flex items-center gap-3 overflow-x-auto pb-1 no-scrollbar select-none">
        <button
          onClick={() => {
            const state = window.history.state as { page?: string } | null;
            if (state?.page === 'product') {
              window.history.back();
            } else {
              onNavigateToCatalog();
            }
          }}
          className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-bold text-[#4A3A0B] hover:text-[var(--rose-accent)] hover:border-[#E2A69B] bg-white px-3.5 py-1.5 rounded-full border border-[#E8E0D5] shadow-xs active:scale-95 transition-all cursor-pointer shrink-0"
          aria-label="Вернуться назад"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--rose-accent)]" />
          <span>Назад</span>
        </button>

        <nav className="flex items-center gap-2 text-xs text-[var(--text-muted)] overflow-x-auto" aria-label="Хлебные крошки">
          <button onClick={onNavigateToCatalog} className="hover:text-[#4A3A0B] transition-colors cursor-pointer shrink-0">
            Каталог
          </button>
          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]/60" />
          <span className="shrink-0">{CATEGORIES_INFO.find((c) => c.id === product.category)?.title ?? product.category}</span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]/60" />
          <span className="text-[#4A3A0B] font-semibold truncate max-w-[200px] sm:max-w-none">{product.name}</span>
        </nav>
      </div>

      {/* Main Product Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 sm:gap-12 items-start">
        {/* Gallery Section */}
        <div className="space-y-3 sm:space-y-4">
          <div
            className="aspect-[4/5] rounded-2xl sm:rounded-3xl overflow-hidden bg-[#F8EBE8]/40 border border-[#E8E0D5] relative shadow-sm select-none"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {activeImage ? (
            <img
              src={activeImage}
              {...imageAttributes(activeImage)}
              sizes="(max-width: 1024px) 92vw, 560px"
              alt={product.name}
              className={`w-full h-full transition-opacity duration-300 ${isCatalogIllustration(activeImage ?? '') ? 'bg-[#F6ECDE] object-contain' : 'object-cover'}`}
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
            ) : <p className="grid h-full place-items-center px-6 text-center text-sm text-[var(--text-muted)]">Фото этого цвета пока нет</p>}

            {isCatalogIllustration(activeImage ?? '') && (
              <span className="absolute bottom-3 left-3 z-10 rounded-full bg-white/95 px-3 py-1 text-xs text-[var(--text-muted)]">
                Иллюстрация товара
              </span>
            )}

            {/* Badges */}
            <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-col gap-1.5 z-10 pointer-events-none">
              {(product.discount ?? 0) > 0 && (
                <span className="bg-[var(--rose-accent)] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full shadow-sm tabular-nums">
                  -{product.discount}% СКИДКА
                </span>
              )}
              {product.isHit && (
                <span className="bg-[#4A3A0B] text-white text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-sm">
                  ХИТ
                </span>
              )}
            </div>

            {/* Wishlist Button on Image */}
            <button
              onClick={() => onToggleWishlist(product)}
              className={`absolute top-3 right-3 sm:top-4 sm:right-4 w-10 h-10 rounded-full flex items-center justify-center transition-all z-10 cursor-pointer shadow-sm ${
                isWishlisted
                  ? 'bg-[var(--rose-accent)] text-white'
                  : 'bg-white/90 backdrop-blur-sm text-[var(--text-muted)] hover:text-[#4A3A0B]'
              }`}
              aria-label={isWishlisted ? 'Удалить из избранного' : 'Добавить в избранное'}
            >
              <Heart className={`w-5 h-5 ${isWishlisted ? 'fill-current' : ''}`} />
            </button>

            {/* Mobile Swipe Left / Right Navigation Arrows */}
            {gallery.length > 1 && (
              <>
                {activeImageIndex > 0 && (
                  <button
                    onClick={() => setActiveImageIndex((prev) => prev - 1)}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/85 text-[#4A3A0B] flex items-center justify-center shadow-md hover:bg-white active:scale-90 transition-all cursor-pointer z-10"
                    aria-label="Предыдущее фото"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                {activeImageIndex < gallery.length - 1 && (
                  <button
                    onClick={() => setActiveImageIndex((prev) => prev + 1)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/85 text-[#4A3A0B] flex items-center justify-center shadow-md hover:bg-white active:scale-90 transition-all cursor-pointer z-10"
                    aria-label="Следующее фото"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </>
            )}

            {/* Mobile Image Counter Badge */}
            {gallery.length > 1 && (
              <div className="absolute bottom-3 right-3 bg-black/60 backdrop-blur-md text-white text-[11px] font-bold px-2.5 py-1 rounded-full pointer-events-none z-10">
                {activeImageIndex + 1} / {gallery.length}
              </div>
            )}

            {/* Mobile Dots Indicator */}
            {gallery.length > 1 && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10 sm:hidden">
                {gallery.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveImageIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      activeImageIndex === idx ? 'w-5 bg-white' : 'w-1.5 bg-white/50'
                    }`}
                    aria-label={`Перейти к фото ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Thumbnails Strip */}
          {gallery.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1.5 no-scrollbar">
              {gallery.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-16 h-20 sm:w-20 sm:h-24 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer bg-[#FAF6F0] ${
                    activeImageIndex === idx
                      ? 'border-[#4A3A0B] shadow-sm scale-102'
                      : 'border-[#E8E0D5] opacity-70 hover:opacity-100'
                  }`}
                  aria-label={`Показать фото ${idx + 1}`}
                >
                  <img src={img} {...imageAttributes(img)} sizes="96px" alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Purchase Column */}
        <div className="space-y-6">
          <div>
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1.5">
              <span className="font-bold text-[var(--rose-accent)] uppercase tracking-wider text-[11px]">
                {product.subcategory}
              </span>
              <ProductRating rating={product.rating} count={product.reviewsCount} />
            </div>

            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#4A3A0B] leading-tight">
              {product.name}
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-1">Артикул: <span className="font-mono">{product.id}</span></p>
          </div>

          {/* Price & Stock Card */}
          <div className="flex items-baseline justify-between gap-3 flex-wrap p-4 bg-[#FAF6F0] rounded-2xl border border-[#E8E0D5]">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-2xl sm:text-3xl font-extrabold text-[#4A3A0B] tabular-nums">
                {formatPrice(product.price)} сомони
              </span>
              {(product.oldPrice ?? 0) > 0 && (
                <span className="text-xs sm:text-sm text-[var(--text-muted)] line-through tabular-nums">
                  {formatPrice(product.oldPrice ?? 0)} сомони
                </span>
              )}
            </div>
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border shrink-0 ${product.inStock && (selectedSize ? availableStock > 0 : hasColorStock) ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-[var(--rose-accent)] bg-[#FCE9E7] border-[#E8D1CD]'}`}>
              <span className={`w-2 h-2 rounded-full ${product.inStock && (selectedSize ? availableStock > 0 : hasColorStock) ? 'bg-emerald-500' : 'bg-[var(--rose-accent)]'}`} />
              {product.inStock && (selectedSize ? availableStock > 0 : hasColorStock) ? 'В наличии' : 'Нет в наличии'}
            </span>
          </div>

          {/* Color Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#4A3A0B]">
              <span>Цвет: <strong className="text-[var(--rose-accent)] font-bold">{selectedColor.name}</strong></span>
            </div>
            <div className="flex flex-wrap gap-2">
              {product.colors.map((c) => {
                const isSelected = selectedColor.name === c.name;
                return (
                  <button
                    key={c.name}
                    onClick={() => chooseColor(c)}
                    className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 ${
                      isSelected
                        ? 'border-[#4A3A0B] bg-white text-[#4A3A0B] shadow-sm ring-1 ring-[#4A3A0B]'
                        : 'border-[#E8E0D5] bg-[#FAF6F0] text-[var(--text-muted)] hover:border-[#E2A69B]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.name}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#4A3A0B] ml-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size Selection */}
          <div ref={sizeSectionRef} className="space-y-2 scroll-mt-24">
            <div className="flex items-center justify-between text-xs font-semibold text-[#4A3A0B]">
              <span>Размер</span>
              <button
                type="button"
                onClick={onOpenSizeChart}
                className="text-[11px] font-semibold text-[var(--rose-accent)] hover:text-[var(--rose-accent-hover)] underline underline-offset-2 cursor-pointer"
              >
                Таблица размеров
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {choices.map(({ size: s, stock, age }) => {
                const isSelected = selectedSize === s;
                return (
                  <button
                    key={s}
                    disabled={stock === 0}
                    aria-pressed={selectedSize === s}
                    onClick={() => { setSelectedSize(s); setQuantity(1); }}
                    className={`min-w-[48px] min-h-[44px] py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:line-through disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-[#4A3A0B] text-white shadow-sm'
                        : 'bg-[#FAF6F0] text-[#4A3A0B] border border-[#E8E0D5] hover:border-[#E2A69B]'
                    }`}
                  >
                    {s}{age && <span className="ml-1 font-normal">· {age}</span>}{stock === 0 && <span className="sr-only"> Нет в наличии</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity */}
          <div className="flex items-center flex-wrap gap-3 sm:gap-4">
            <span className="text-xs font-bold text-[#4A3A0B]">Количество:</span>
            <div className="flex items-center border border-[#E8E0D5] rounded-xl bg-[#FAF6F0] overflow-hidden">
              <button
                disabled={quantity <= 1 || !canPurchase}
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-sm font-bold text-[var(--text-muted)] hover:text-[#4A3A0B] active:bg-[#F0EBE1] cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                aria-label="Уменьшить количество"
              >
                -
              </button>
              <div className="px-3 min-w-[28px] text-center overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <m.span
                    key={quantity}
                    initial={{ y: 6, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -6, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="inline-block text-sm font-extrabold text-[#4A3A0B] tabular-nums"
                  >
                    {quantity}
                  </m.span>
                </AnimatePresence>
              </div>
              <button
                disabled={quantity >= availableStock || quantity >= 100 || !canPurchase}
                onClick={() => setQuantity(Math.min(100, availableStock, quantity + 1))}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-sm font-bold text-[var(--text-muted)] hover:text-[#4A3A0B] active:bg-[#F0EBE1] cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                aria-label="Увеличить количество"
              >
                +
              </button>
            </div>
            {selectedSize && availableStock > 0 && availableStock <= 3 && (
              <span className="text-xs font-semibold text-amber-700 tabular-nums">
                Осталось: {availableStock} шт.
              </span>
            )}
          </div>

          {/* Main CTA Buttons Block */}
          <div ref={mainCtaRef} className="space-y-3 pt-4 border-t border-[#E8E0D5]">
            {needsSize && (
              <p className="text-xs font-medium text-[var(--rose-accent)]">
                Выберите размер, чтобы добавить товар в корзину
              </p>
            )}
            {isOutOfStock && (
              <p className="text-xs font-medium text-[var(--text-muted)]">
                В выбранном цвете товар временно отсутствует
              </p>
            )}
            <div className="flex gap-3">
              <button
                disabled={!canPurchase}
                onClick={handleAddToCart}
                className={`flex-1 min-h-[48px] py-3.5 px-6 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[var(--rose-accent)] ${
                  added
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--rose-accent)] text-white hover:bg-[var(--rose-accent-hover)] active:scale-[0.99]'
                }`}
              >
                {added ? (
                  <>
                    <Check className="w-4 h-4" />
                    Добавлено в корзину ({quantity} шт.)
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    Добавить в корзину
                  </>
                )}
              </button>

              <button
                onClick={() => onToggleWishlist(product)}
                className={`min-w-[48px] min-h-[48px] p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-center ${
                  isWishlisted
                    ? 'bg-[var(--rose-accent)] border-[var(--rose-accent)] text-white'
                    : 'border-[#E8E0D5] bg-white text-[var(--text-muted)] hover:text-[var(--rose-accent)] hover:border-[#E2A69B]'
                }`}
                title="В избранное"
                aria-label="В избранное"
              >
                <Heart className={`w-5 h-5 ${isWishlisted ? 'fill-current' : ''}`} />
              </button>
            </div>

            <button
              disabled={!canPurchase}
              onClick={() => onOpenQuickBuy(product, selectedColor, selectedSize, quantity)}
              className="w-full min-h-[46px] py-3 bg-[#4A3A0B] text-white text-xs font-bold rounded-2xl hover:bg-[#2C2008] transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#4A3A0B]"
            >
              <Zap className="w-4 h-4 text-[#E2A69B]" />
              <span>Быстрая покупка в 1 клик</span>
            </button>
          </div>

          {(product.catalogDetails?.country || product.catalogDetails?.packageContents) && (
            <dl className="space-y-2 rounded-2xl bg-[#FAF6F0] p-4 text-sm">
              {product.catalogDetails.country && <div><dt className="font-bold">Страна производства</dt><dd>{product.catalogDetails.country}</dd></div>}
              {product.catalogDetails.packageContents && <div><dt className="font-bold">Комплектация</dt><dd className="whitespace-pre-line">{product.catalogDetails.packageContents}</dd></div>}
            </dl>
          )}

          {/* Guarantee info */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#FAF6F0] rounded-2xl border border-[#E8E0D5] text-xs text-[#4A3A0B]">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#E2A69B] shrink-0" />
              <span className="font-semibold text-[11px] sm:text-xs">Самовывоз в Худжанде</span>
            </div>
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#E2A69B] shrink-0" />
              <span className="font-semibold text-[11px] sm:text-xs">Доставка по всему Таджикистану</span>
            </div>
          </div>
        </div>
      </div>

      {/* Details Tabs */}
      <div className="bg-white rounded-3xl border border-[#E8E0D5] p-5 sm:p-8 shadow-sm">
        <div
          role="tablist"
          aria-label="Информация о товаре"
          className="flex bg-[#FAF6F0] p-1.5 rounded-2xl border border-[#E8E0D5] gap-1 overflow-x-auto no-scrollbar mb-6"
        >
          {[
            { id: 'desc', label: 'Описание' },
            { id: 'composition', label: 'Состав и уход' },
            { id: 'shipping', label: 'Доставка и возврат' },
            { id: 'reviews', label: `Отзывы (${reviewsList.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`min-h-[40px] py-2 px-3.5 sm:px-4 text-xs font-bold transition-all rounded-xl shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-[#4A3A0B] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[#4A3A0B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="text-xs text-[#4A3A0B] leading-relaxed">
          {activeTab === 'desc' && (
            <div key="desc" className="space-y-4 max-w-2xl animate-fade-in">
              <p className="text-xs sm:text-sm text-[#4A3A0B] leading-relaxed">{product.description}</p>
              <p className="text-xs text-[var(--text-muted)]">
                В карточке товара указаны состав изделия и рекомендации по уходу.
              </p>
            </div>
          )}

          {activeTab === 'composition' && (
            <div key="composition" className="space-y-3 max-w-xl animate-fade-in">
              <div>
                <strong className="block text-[#4A3A0B] mb-1 font-bold">Материал:</strong>
                <p className="text-[var(--text-muted)]">{product.composition}</p>
              </div>
              <div className="pt-2 border-t border-[#E8E0D5]">
                <strong className="block text-[#4A3A0B] mb-1 font-bold">Рекомендации по уходу:</strong>
                <p className="text-[var(--text-muted)]">{product.care}</p>
              </div>
            </div>
          )}

          {activeTab === 'shipping' && (
            <div key="shipping" className="space-y-2.5 max-w-xl animate-fade-in text-[#4A3A0B]">
              <p>• Курьером или в пункт выдачи от {formatPrice(minDeliveryFee(deliveryConfig, 'pickup'))} сомони (зависит от города)</p>
              {deliveryConfig.settings.freeShippingEnabled && deliveryConfig.settings.freeShippingThreshold > 0 && (
                <p>• Бесплатная доставка при заказе от {formatPrice(deliveryConfig.settings.freeShippingThreshold)} сомони</p>
              )}
              {deliveryConfig.settings.showroomEnabled && (
                <p>• Бесплатный самовывоз в магазине ({deliveryConfig.settings.showroomCity})</p>
              )}
              <p>• Примерка перед покупкой в пунктах выдачи</p>
              <p>• Возврат не подошедших товаров в течение 14 дней</p>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div key="reviews" className="space-y-8 animate-fade-in">
              {/* Existing Reviews */}
              <div className="space-y-3">
                {reviewsLoading ? (
                  <div className="space-y-3">
                    {[1, 2].map((n) => (
                      <div key={n} className="p-4 bg-[#FAF6F0] rounded-2xl border border-[#E8E0D5] space-y-2.5 animate-pulse">
                        <div className="flex items-center justify-between">
                          <div className="h-4 bg-[#E8E0D5] rounded w-28" />
                          <div className="h-3 bg-[#E8E0D5] rounded w-16" />
                        </div>
                        <div className="h-3.5 bg-[#E8E0D5] rounded w-20" />
                        <div className="h-3 bg-[#E8E0D5] rounded w-3/4" />
                      </div>
                    ))}
                  </div>
                ) : reviewsError ? (
                  <div role="alert" className="flex flex-wrap items-center gap-2 text-[var(--rose-accent)]">
                    <span>{reviewsError}</span>
                    <button
                      type="button"
                      onClick={() => setReviewsRevision((value) => value + 1)}
                      className="font-semibold underline cursor-pointer"
                    >
                      Повторить
                    </button>
                  </div>
                ) : reviewsList.length === 0 ? (
                  <p className="text-[var(--text-muted)]">Отзывов пока нет. Будьте первым!</p>
                ) : (
                  reviewsList.map((rev) => (
                    <div key={rev.id} className="p-4 bg-[#FAF6F0] rounded-2xl border border-[#E8E0D5] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#4A3A0B]">{rev.author}
                          {rev.verified && <span className="ml-2 text-xs font-medium text-emerald-800">Проверенная покупка</span>}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">{rev.date}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[var(--rose-accent)]">
                        {[...Array(rev.rating)].map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-current" />
                        ))}
                      </div>
                      {rev.comment && <p className="text-xs text-[#4A3A0B]">{rev.comment}</p>}
                    </div>
                  ))
                )}
              </div>

              <p className="text-sm text-[var(--text-muted)]">Оставить отзыв можно по персональной ссылке после получения заказа.</p>
            </div>
          )}
        </div>
      </div>

      {/* Similar products carousel */}
      {similarProducts.length > 0 && (
        <section className="space-y-6">
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-[#4A3A0B]">С этим покупают</h2>
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {similarProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                onOpenQuickView={onOpenQuickView}
                onAddToCart={(prod, col, sz) => onAddToCart(prod, col, sz, 1)}
                onToggleWishlist={onToggleWishlist}
                isWishlisted={wishlistIdSet.has(p.id)}
                onSelectProduct={onSelectProduct}
              />
            ))}
          </div>
        </section>
      )}

      {/* Mobile Sticky Buy Bar (Visible on mobile when main CTA scrolled past) */}
      <AnimatePresence>
        {showStickyBar && (
          <m.div
            initial={{ transform: 'translateY(100%)', opacity: 0 }}
            animate={{ transform: 'translateY(0%)', opacity: 1 }}
            exit={{ transform: 'translateY(100%)', opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-[#E8E0D5] p-3 pb-safe z-40 lg:hidden shadow-[0_-4px_20px_rgba(74,58,11,0.08)]"
          >
            <div className="flex items-center justify-between gap-3 max-w-lg mx-auto">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={activeImage ?? "/logo-bear.png"}
                  {...imageAttributes(activeImage)}
                  sizes="64px"
                  alt={product.name}
                  className="w-14 h-14 object-cover rounded-xl"
                  loading="lazy"
                  decoding="async"
                />
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-[#4A3A0B] truncate leading-tight">{product.name}</h4>
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                    <span className="font-extrabold text-[#4A3A0B] tabular-nums">{formatPrice(product.price)} с.</span>
                    <span>•</span>
                    <span className="truncate">
                      {selectedSize ? selectedSize : needsSize ? 'Размер не выбран' : 'Нет в наличии'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {needsSize ? (
                  <button
                    type="button"
                    onClick={() => sizeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    className="min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer bg-[#4A3A0B] text-white hover:bg-[#2C2008]"
                  >
                    <span>Выбрать размер</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canPurchase}
                    onClick={handleAddToCart}
                    className={`min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      added
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--rose-accent)] text-white hover:bg-[var(--rose-accent-hover)]'
                    }`}
                  >
                    {added ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>В корзине</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>В корзину</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
