import { imagesForColor, variantChoices } from '../lib/catalogOptions';
import { catalogImageAttributes } from '../lib/images';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Product, ProductColor } from '../types';
import { Heart, Check, X } from 'lucide-react';
import { formatPrice } from '../utils/format';
import { ProductRating } from './ProductRating';
import { AnimatePresence, m } from 'motion/react';

interface ProductCardProps {
  product: Product;
  priority?: boolean;
  imageSizes?: string;
  onOpenQuickView: (product: Product) => void;
  onAddToCart: (product: Product, color: ProductColor, size: string) => void;
  onToggleWishlist: (product: Product) => void;
  isWishlisted: boolean;
  onSelectProduct?: (product: Product) => void;
}

const FALLBACK_COLOR: ProductColor = { name: 'Базовый', hex: '#F7F1E5' };

export const ProductCard: React.FC<ProductCardProps> = React.memo(({
  product,
  priority = false,
  imageSizes = '(max-width: 640px) 48vw, (max-width: 1024px) 32vw, 280px',
  onOpenQuickView,
  onAddToCart,
  onToggleWishlist,
  isWishlisted,
  onSelectProduct,
}) => {
  const [selectedColor, setSelectedColor] = useState<ProductColor>(
    product.colors[0] ?? FALLBACK_COLOR
  );
  const availableSizes = useMemo(
    () => variantChoices(product, selectedColor).filter(({ stock }) => stock > 0),
    [product, selectedColor]
  );
  const isOutOfStock = !product.inStock || availableSizes.length === 0;
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [sizePickerOpen, setSizePickerOpen] = useState(false);
  const [addedSize, setAddedSize] = useState<string | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const images = useMemo(
    () => imagesForColor(product, selectedColor),
    [product, selectedColor]
  );
  const currentImage = images[activeImageIndex] ?? images[0] ?? '/editorial/photo-pending.png';

  const addWithSize = (size: string) => {
    onAddToCart(product, selectedColor, size);
    setSizePickerOpen(false);
    setAddedSize(size);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      addedTimerRef.current = null;
      setAddedSize((current) => (current === size ? null : current));
    }, 1600);
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock) return;
    if (availableSizes.length === 1) {
      addWithSize(availableSizes[0].size);
      return;
    }
    setSizePickerOpen(true);
  };

  const handleCardClick = () => {
    if (onSelectProduct) {
      onSelectProduct(product);
    } else {
      onOpenQuickView(product);
    }
  };

  const handleImagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || images.length <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(0.999, Math.max(0, (e.clientX - rect.left) / rect.width));
    const nextIndex = Math.floor(ratio * images.length);
    if (nextIndex !== activeImageIndex) {
      setActiveImageIndex(nextIndex);
    }
  };

  const handleImagePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || images.length <= 1) return;
    setActiveImageIndex(0);
  };

  return (
    <article
      className="flex flex-col group relative bg-white rounded-[22px] border border-[#EBE3D6] p-2.5 sm:p-3 shadow-[0_2px_10px_rgba(74,58,11,0.025)] hover:shadow-[0_14px_28px_rgba(74,58,11,0.07)] transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 hover:border-[#E2A69B]/70 select-none"
      aria-label={`Товар: ${product.name}, ${formatPrice(product.price)} с.`}
    >
      {/* Image Container with 4:5 aspect ratio */}
      <div
        onPointerMove={handleImagePointerMove}
        onPointerLeave={handleImagePointerLeave}
        className="relative aspect-[4/5] w-full bg-[#EFE7D8] rounded-[16px] overflow-hidden mb-2.5 sm:mb-3"
      >
        <button
          type="button"
          onClick={handleCardClick}
          className="block h-full w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#A14D46]"
          aria-label={`Открыть товар: ${product.name}`}
        >
          <img
            src={currentImage}
            {...catalogImageAttributes(currentImage)}
            alt={product.name}
            className="h-full w-full object-cover object-center transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.03]"
            sizes={imageSizes}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : undefined}
            decoding="async"
          />
        </button>

        {/* Minimal Discount Tag Only (clean editorial photo without badge clutter) */}
        {(product.discount ?? 0) > 0 && (
          <span className="absolute top-2.5 left-2.5 z-10 bg-white/92 backdrop-blur-xs text-[#A14D46] border border-[#E8E0D5] text-[10px] px-2 py-0.5 rounded-full font-semibold tabular-nums pointer-events-none">
            -{product.discount}%
          </span>
        )}

        {/* Multi-image Scrub Indicators */}
        {images.length > 1 && (
          <div
            aria-hidden="true"
            className="absolute bottom-2 inset-x-3 z-10 flex items-center gap-1 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200"
          >
            {images.map((_, idx) => (
              <span
                key={idx}
                className={`h-0.5 flex-1 rounded-full transition-all duration-200 ${
                  idx === activeImageIndex ? 'bg-white shadow-xs' : 'bg-white/45'
                }`}
              />
            ))}
          </div>
        )}

        {/* Subtle Heart Wishlist Button Top Right */}
        <m.button
          type="button"
          whileTap={{ scale: 0.88 }}
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product);
          }}
          className={`absolute top-2 right-2 w-9 h-9 flex items-center justify-center rounded-full backdrop-blur-md transition-all duration-150 z-20 cursor-pointer ${
            isWishlisted
              ? 'bg-[#E2A69B] text-white shadow-sm opacity-100'
              : 'bg-white/85 text-[#4A3A0B]/70 hover:text-[#E2A69B] hover:bg-white shadow-xs opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
          aria-label={isWishlisted ? 'Удалить из избранного' : 'Добавить в избранное'}
        >
          <m.span
            key={isWishlisted ? 'wishlisted' : 'unwishlisted'}
            initial={{ scale: 0.85 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', duration: 0.3, bounce: 0.25 }}
            className="flex items-center justify-center"
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </m.span>
        </m.button>
      </div>

      {/* Clean Info Stack matching Concept 2 */}
      <div className="flex flex-col flex-1 justify-between px-0.5">
        <div>
          {/* Tiny Color Swatch Dots */}
          {product.colors.length > 0 && (
            <div
              className="flex items-center gap-1.5 mb-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {product.colors.slice(0, 4).map((color) => {
                const isSelected = selectedColor.name === color.name;
                return (
                  <button
                    key={color.name}
                    type="button"
                    onClick={() => {
                      setSelectedColor(color);
                      setActiveImageIndex(0);
                      setSizePickerOpen(false);
                      setAddedSize(null);
                    }}
                    aria-pressed={isSelected}
                    title={color.name}
                    className="w-6 h-6 flex items-center justify-center cursor-pointer rounded-full shrink-0"
                    aria-label={`Выбрать цвет: ${color.name}`}
                  >
                    <span className="relative w-3 h-3 rounded-full block">
                      {isSelected && (
                        <span
                          className="absolute -inset-[2.5px] rounded-full ring-[1.5px] ring-[#E2A69B] pointer-events-none transition-opacity duration-200"
                        />
                      )}
                      <span
                        className={`w-full h-full rounded-full border block transition-transform ${
                          isSelected ? 'border-transparent' : 'border-[#DDD3C5] hover:scale-110'
                        }`}
                        style={{ backgroundColor: color.hex }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Title */}
          <h3 className="text-[13px] sm:text-sm font-semibold text-[#4A3A0B] group-hover:text-[#C88B80] transition-colors">
            <button
              type="button"
              onClick={handleCardClick}
              className="block w-full text-left line-clamp-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A14D46] rounded-sm"
            >
              {product.name}
            </button>
          </h3>

          <ProductRating rating={product.rating} count={product.reviewsCount} />

          {/* Price */}
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-[13px] sm:text-sm font-medium text-[var(--text-muted)] tabular-nums whitespace-nowrap">
              {formatPrice(product.price)} с.
            </span>
            {(product.oldPrice ?? 0) > 0 && (
              <span className="text-[11px] text-[var(--text-muted)]/65 line-through tabular-nums whitespace-nowrap">
                {formatPrice(product.oldPrice ?? 0)} с.
              </span>
            )}
          </div>
        </div>

        {/* Full-Width Tactile Pill CTA / Inline Size Picker / Out-of-Stock */}
        {isOutOfStock ? (
          <button
            type="button"
            disabled
            className="mt-3 w-full min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-full text-xs font-medium flex items-center justify-center bg-[#F2ECE2] text-[var(--text-muted)] border border-[#E6DDD0] cursor-not-allowed"
            aria-label={`Нет в наличии: ${product.name}`}
          >
            Нет в наличии
          </button>
        ) : sizePickerOpen && availableSizes.length > 1 ? (
          <div
            className="mt-3 p-2 rounded-2xl bg-[#FAF6F0] border border-[#E8E0D5] space-y-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-1 px-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Выберите размер
              </span>
              <button
                type="button"
                onClick={() => setSizePickerOpen(false)}
                aria-label="Отменить выбор размера"
                className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[#4A3A0B] hover:bg-white transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {availableSizes.map(({ size }) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => addWithSize(size)}
                  aria-label={`Добавить ${product.name}, размер ${size} в корзину`}
                  className="min-h-[30px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-[#E6DDD0] text-[#4A3A0B] hover:border-[#4A3A0B] hover:bg-[#4A3A0B] hover:text-[#F7F1E5] active:scale-95 transition-colors cursor-pointer"
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleAdd}
            className={`mt-3 w-full min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-full text-xs font-medium transition-all duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] flex items-center justify-center gap-1.5 cursor-pointer ${
              addedSize
                ? 'bg-[#4A3A0B] text-[#F7F1E5] border border-[#4A3A0B]'
                : 'bg-transparent text-[#4A3A0B] border border-[#4A3A0B]/45 hover:bg-[#4A3A0B] hover:text-[#F7F1E5] hover:border-[#4A3A0B]'
            }`}
            aria-label={
              availableSizes.length === 1
                ? `Добавить ${product.name}, размер ${availableSizes[0].size} в корзину`
                : `Добавить ${product.name} в корзину`
            }
          >
            <AnimatePresence mode="wait" initial={false}>
              {addedSize ? (
                <m.span
                  key="added"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Добавлено</span>
                </m.span>
              ) : (
                <m.span
                  key="idle"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.14 }}
                >
                  В корзину
                </m.span>
              )}
            </AnimatePresence>
          </button>
        )}
      </div>
    </article>
  );
});
