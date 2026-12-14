import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import { Product, ProductColor } from '../types';
import { formatPrice } from '../utils/format';
import { imagesForColor, variantChoices } from '../lib/catalogOptions';
import { naturalToContainerPercent } from '../lib/lookGeometry';
import type { ShopLook } from '../lib/shopLooks';

interface ShopTheLookProps {
  products: Product[];
  looks?: ShopLook[];
  onAddToCart: (product: Product, color: ProductColor, size: string) => void;
  onSelectProduct: (product: Product) => void;
  /** Used by Admin Studio live preview so phone/desktop frames render exact mobile/desktop layouts regardless of host viewport. */
  previewMode?: 'mobile' | 'desktop';
  fallbackProducts?: Product[];
}

interface ResolvedLookPin {
  id: string;
  xNat: number;
  yNat: number;
  xBox: number;
  yBox: number;
  visible: boolean;
  popoverSide: 'left' | 'right';
  shortLabel: string;
  boundColorName: string | null;
  product: Product;
}

const FALLBACK_COLOR: ProductColor = { name: 'Базовый', hex: '#F7F1E5' };

const DEFAULT_LOOK: ShopLook = {
  id: 'default-look',
  title: 'Собери образ',
  subtitle: 'Готовые сочетания для маленьких моментов',
  image_url: '/catalog/look-main.jpg',
  image_width: 1408,
  image_height: 768,
  is_published: true,
  is_active: true,
  sort_order: 0,
  pins: [
    { id: 'cardigan', look_id: 'default-look', product_id: 'ak-006', color_name: null, label: 'Кардиган', x_percent: 37, y_percent: 44, sort_order: 1 },
    { id: 'dress', look_id: 'default-look', product_id: 'ak-001', color_name: 'Молочный', label: 'Платье', x_percent: 56, y_percent: 63, sort_order: 2 },
    { id: 'hat', look_id: 'default-look', product_id: 'ak-007', color_name: null, label: 'Шляпка', x_percent: 64, y_percent: 23, sort_order: 3 },
  ],
};

const DEFAULT_PIN_KEYWORDS: Record<string, RegExp> = {
  cardigan: /кардиган|джемпер|свитшот|трикотаж/i,
  dress: /платье «амина»|платье|сарафан/i,
  hat: /шляп|панам|головн/i,
};

function defaultLookForProducts(products: Product[]): ShopLook {
  const inStock = products.filter((product) => product.inStock);
  const pool = inStock.length ? inStock : products;
  const used = new Set<string>();
  const pins = DEFAULT_LOOK.pins.flatMap((pin) => {
    const unused = pool.filter((product) => !used.has(product.id));
    const candidates = unused.length ? unused : pool;
    const pattern = DEFAULT_PIN_KEYWORDS[pin.id];
    const product = candidates.find(({ id }) => id === pin.product_id)
      ?? candidates.find(({ name, subcategory }) => pattern.test(name) || pattern.test(subcategory))
      ?? candidates[0];
    if (!product) return [];
    used.add(product.id);
    return [{ ...pin, product_id: product.id, color_name: null }];
  });
  return { ...DEFAULT_LOOK, pins };
}

function sortLooksForStorefront(looks: ShopLook[]): ShopLook[] {
  return [...looks].sort((a, b) => {
    if (a.is_active !== b.is_active) return Number(b.is_active) - Number(a.is_active);
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.title.localeCompare(b.title, 'ru');
  });
}

function initialColorForPin(product: Product, boundColorName: string | null): ProductColor {
  if (boundColorName) {
    const match = product.colors.find(
      (c) => c.name.trim().toLowerCase() === boundColorName.trim().toLowerCase(),
    );
    if (match) return match;
  }
  const preferredName = product.catalogDetails?.defaultColor;
  if (preferredName) {
    const match = product.colors.find((c) => c.name === preferredName);
    if (match) return match;
  }
  return product.colors[0] ?? FALLBACK_COLOR;
}

export const ShopTheLook: React.FC<ShopTheLookProps> = ({
  products,
  looks,
  onAddToCart,
  onSelectProduct,
  previewMode,
  fallbackProducts,
}) => {
  const availableLooks = useMemo(() => {
    if (looks && looks.length > 0) return sortLooksForStorefront(looks);
    if (fallbackProducts) return [defaultLookForProducts(fallbackProducts)];
    return [];
  }, [looks, fallbackProducts]);

  const [lookIndex, setLookIndex] = useState(0);
  const safeLookIndex = availableLooks.length > 0 ? Math.min(lookIndex, availableLooks.length - 1) : 0;
  const currentLook = availableLooks[safeLookIndex] ?? null;

  useEffect(() => {
    setLookIndex(0);
  }, [availableLooks.length, availableLooks[0]?.id]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [loadedImgDims, setLoadedImgDims] = useState<{ url: string; width: number; height: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setBoxSize((prev) =>
        Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
          ? prev
          : { width: rect.width, height: rect.height },
      );
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [currentLook?.id, previewMode]);

  const naturalWidth =
    (loadedImgDims?.url === currentLook?.image_url ? loadedImgDims?.width : 0) ||
    currentLook?.image_width ||
    0;
  const naturalHeight =
    (loadedImgDims?.url === currentLook?.image_url ? loadedImgDims?.height : 0) ||
    currentLook?.image_height ||
    0;

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const resolvedPins: ResolvedLookPin[] = useMemo(() => {
    if (!currentLook) return [];
    return currentLook.pins
      .map((pin) => {
        const product = productsById.get(pin.product_id);
        if (!product) return null;
        const mapped = naturalToContainerPercent(
          pin.x_percent,
          pin.y_percent,
          naturalWidth,
          naturalHeight,
          boxSize.width,
          boxSize.height,
          'cover',
        );
        const side: 'left' | 'right' = mapped.x >= 52 ? 'left' : 'right';
        return {
          id: pin.id,
          xNat: pin.x_percent,
          yNat: pin.y_percent,
          xBox: mapped.x,
          yBox: mapped.y,
          visible: mapped.visible,
          popoverSide: side,
          shortLabel: pin.label?.trim() || product.subcategory || product.name,
          boundColorName: pin.color_name ?? null,
          product,
        };
      })
      .filter((item): item is ResolvedLookPin => item !== null);
  }, [currentLook, productsById, naturalWidth, naturalHeight, boxSize.width, boxSize.height]);

  const [activePinId, setActivePinId] = useState<string>('');
  const [popoverOpen, setPopoverOpen] = useState<boolean>(true);
  const [selectedColors, setSelectedColors] = useState<Record<string, ProductColor>>({});
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string | null>>({});
  const [addedPins, setAddedPins] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (resolvedPins.length === 0) {
      setActivePinId('');
      return;
    }
    if (!resolvedPins.some((p) => p.id === activePinId)) {
      setActivePinId(resolvedPins[0].id);
      setPopoverOpen(true);
    }
  }, [resolvedPins, activePinId]);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [popoverOpen]);

  // Swipe support for switching multiple published looks on touch devices
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  if (!currentLook) {
    return null;
  }

  const activePin = resolvedPins.find((p) => p.id === activePinId) ?? resolvedPins[0] ?? null;

  const getSelectedColor = (pin: ResolvedLookPin): ProductColor =>
    selectedColors[pin.id] ?? initialColorForPin(pin.product, pin.boundColorName);

  const handlePinClick = (pinId: string) => {
    if (activePinId === pinId) {
      setPopoverOpen((prev) => !prev);
    } else {
      setActivePinId(pinId);
      setPopoverOpen(true);
    }
  };

  const handleColorSelect = (pin: ResolvedLookPin, col: ProductColor) => {
    setSelectedColors((prev) => ({ ...prev, [pin.id]: col }));
    const chosenSize = selectedSizes[pin.id];
    if (chosenSize) {
      const stillInStock = variantChoices(pin.product, col).some((c) => c.size === chosenSize && c.stock > 0);
      if (!stillInStock) {
        setSelectedSizes((prev) => ({ ...prev, [pin.id]: null }));
      }
    }
  };

  const handleQuickAdd = (pin: ResolvedLookPin, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const color = getSelectedColor(pin);
    const size = selectedSizes[pin.id];
    if (!size) return;
    const valid = variantChoices(pin.product, color).some((c) => c.size === size && c.stock > 0);
    if (!valid || !pin.product.inStock) return;
    onAddToCart(pin.product, color, size);
    setAddedPins((prev) => ({ ...prev, [pin.id]: true }));
    setTimeout(() => {
      setAddedPins((prev) => ({ ...prev, [pin.id]: false }));
    }, 1600);
  };

  const goToLook = (nextIdx: number) => {
    if (availableLooks.length <= 1) return;
    const wrapped = (nextIdx + availableLooks.length) % availableLooks.length;
    setLookIndex(wrapped);
    setPopoverOpen(true);
  };

  const renderPopoverCard = (pin: ResolvedLookPin, showClose: boolean) => {
    const isAdded = Boolean(addedPins[pin.id]);
    const currentColor = getSelectedColor(pin);
    const colorPhotos = imagesForColor(pin.product, currentColor);
    const cardPhoto = colorPhotos[0] ?? '/editorial/photo-pending.png';
    const choices = variantChoices(pin.product, currentColor);
    const totalProductStock = pin.product.variants
      ? pin.product.variants.reduce((sum, v) => sum + v.stock, 0)
      : pin.product.inStock
        ? 100
        : 0;
    const isOutOfStock = !pin.product.inStock || totalProductStock <= 0;
    const selectedSize = selectedSizes[pin.id] ?? null;
    const colorHasStock = choices.some((c) => c.stock > 0);
    const canAdd = !isOutOfStock && Boolean(selectedSize);

    return (
      <>
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => onSelectProduct(pin.product)}
            className="w-14 h-16 rounded-xl overflow-hidden bg-[#EFE7D8] shrink-0 border border-[#EAE2D6] cursor-pointer"
            aria-label={`Открыть товар ${pin.product.name}`}
          >
            <img
              src={cardPhoto}
              alt={pin.product.name}
              className="w-full h-full object-cover"
            />
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-1.5">
              <button
                type="button"
                onClick={() => onSelectProduct(pin.product)}
                className="text-left text-[13px] font-semibold text-[#4A3A0B] hover:text-[#C88B80] transition-colors line-clamp-1 cursor-pointer"
              >
                {pin.product.name}
              </button>
              {showClose && (
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
                  aria-label="Скрыть карточку образа"
                  className="w-5 h-5 -mr-1 -mt-0.5 rounded-full flex items-center justify-center text-[#7A695D] hover:text-[#4A3A0B] hover:bg-[#FAF6F0] transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 mt-0.5">
              <p className="text-[13px] font-medium text-[#6E5D4F] tabular-nums">
                {formatPrice(pin.product.price)} с.
              </p>
              {isOutOfStock && (
                <span className="px-2 py-0.5 rounded-full bg-[#FCE9E7] text-[#A14D46] text-[10px] font-bold">
                  Нет в наличии
                </span>
              )}
            </div>

            {pin.product.colors.length > 0 && (
              <div className="flex items-center gap-1.5 mt-2">
                {pin.product.colors.slice(0, 5).map((col) => {
                  const isColActive = currentColor.name === col.name;
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => handleColorSelect(pin, col)}
                      title={col.name}
                      aria-label={`Выбрать цвет: ${col.name}`}
                      aria-pressed={isColActive}
                      className="w-4 h-4 rounded-full flex items-center justify-center cursor-pointer"
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full border block transition-transform ${
                          isColActive
                            ? 'ring-[1.5px] ring-offset-1 ring-[#E2A69B] border-transparent scale-110'
                            : 'border-[#DDD3C5]'
                        }`}
                        style={{ backgroundColor: col.hex }}
                      />
                    </button>
                  );
                })}
                <span className="text-[10px] text-[#7A695D] truncate ml-0.5">{currentColor.name}</span>
              </div>
            )}
          </div>
        </div>

        {/* Explicit Size Selector — never auto-adds first size */}
        {!isOutOfStock && (
          <div className="mt-2.5 pt-2.5 border-t border-[#F3ECE0] space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7A695D]">
              {!colorHasStock
                ? 'В этом цвете размеров нет'
                : selectedSize
                  ? `Размер: ${selectedSize}`
                  : 'Выберите размер'}
            </p>
            {colorHasStock && (
              <div className="flex flex-wrap gap-1">
                {choices.map((choice) => {
                  const disabled = choice.stock <= 0;
                  const active = selectedSize === choice.size;
                  return (
                    <button
                      key={choice.size}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSizes((prev) => ({
                          ...prev,
                          [pin.id]: active ? null : choice.size,
                        }));
                      }}
                      className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                        disabled
                          ? 'border-[#EFE7D8] bg-[#FAF6F0]/60 text-[#B8AAA0] line-through cursor-not-allowed'
                          : active
                            ? 'border-[#4A3A0B] bg-[#4A3A0B] text-[#F7F1E5] cursor-pointer'
                            : 'border-[#E6DDD0] bg-[#FAF6F0] text-[#4A3A0B] hover:border-[#C88B80] cursor-pointer'
                      }`}
                    >
                      {choice.size}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={!canAdd}
          onClick={(e) => handleQuickAdd(pin, e)}
          className={`mt-2.5 w-full min-h-[38px] px-4 py-2 rounded-full text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
            !canAdd
              ? 'bg-[#EFE7D8] text-[#7A695D] cursor-not-allowed'
              : isAdded
                ? 'bg-[#2C2008] text-[#F7F1E5] cursor-pointer active:scale-[0.97]'
                : 'bg-[#4A3A0B] hover:bg-[#2C2008] text-[#F7F1E5] cursor-pointer active:scale-[0.97]'
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            {isAdded ? (
              <motion.span
                key="added"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.14 }}
                className="inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Добавлено</span>
              </motion.span>
            ) : (
              <motion.span
                key="add"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.14 }}
              >
                {isOutOfStock ? 'Нет в наличии' : 'В корзину'}
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </>
    );
  };

  const bannerAspectClass =
    previewMode === 'mobile'
      ? 'aspect-[16/10] rounded-[22px]'
      : previewMode === 'desktop'
        ? 'aspect-[2/1] rounded-[26px]'
        : 'aspect-[16/10] sm:aspect-[2/1] rounded-[22px] sm:rounded-[26px]';

  const showDesktopPopover = previewMode !== 'mobile';
  const desktopPopoverVisibility = previewMode === 'desktop' ? 'block' : 'hidden sm:block';
  const mobileDockVisibility =
    previewMode === 'desktop' ? 'hidden' : previewMode === 'mobile' ? 'block' : 'sm:hidden';

  return (
    <section
      id="shop-the-look"
      className={previewMode ? 'w-full' : 'max-w-[960px] mx-auto px-4 sm:px-6 pt-7 sm:pt-10 scroll-mt-20'}
    >
      {/* Centered Editorial Heading */}
      <div className="text-center max-w-lg mx-auto">
        <h1 className="font-serif font-normal text-3xl sm:text-[40px] text-[#4A3A0B] tracking-tight leading-[1.15]">
          Собери образ
        </h1>
        <p className="text-xs sm:text-[13px] text-[#7A695D] mt-1.5">
          {currentLook.title && currentLook.title !== 'Собери образ'
            ? currentLook.title
            : currentLook.subtitle || 'Готовые сочетания для маленьких моментов'}
        </p>
        {currentLook.title && currentLook.title !== 'Собери образ' && currentLook.subtitle && (
          <p className="text-[11px] text-[#7A695D]/80 mt-0.5">{currentLook.subtitle}</p>
        )}
      </div>

      {/* Editorial Flat-lay Banner with Interactive Hotspots */}
      <div
        ref={containerRef}
        data-no-pull-refresh
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          if ((e.target as HTMLElement).closest('button')) return;
          swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          const start = swipeStartRef.current;
          swipeStartRef.current = null;
          if (!start || availableLooks.length <= 1) return;
          const endTouch = e.changedTouches[0];
          if (!endTouch) return;
          const dx = endTouch.clientX - start.x;
          const dy = endTouch.clientY - start.y;
          if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)) {
            goToLook(dx < 0 ? safeLookIndex + 1 : safeLookIndex - 1);
          }
        }}
        className={`relative mt-6 sm:mt-7 w-full ${bannerAspectClass} overflow-hidden shadow-[0_14px_40px_rgba(74,58,11,0.08)] bg-[#EAE1D4]`}
      >
        {currentLook.image_url ? (
          <img
            src={currentLook.image_url}
            alt={currentLook.title || 'Готовый образ AMINA KIDS'}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setLoadedImgDims({
                  url: currentLook.image_url!,
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                });
              }
            }}
            className="w-full h-full object-cover object-center select-none"
            loading="eager"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#FAF6F0] text-[#C88B80]">
            <ImageOff className="w-7 h-7" />
            <span className="text-xs text-[#7A695D]">Фотография образа не загружена</span>
          </div>
        )}

        {/* Hotspot Pins */}
        {resolvedPins.map((pin) => {
          if (!pin.visible) return null;
          const isSelected = activePin?.id === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              data-look-pin={pin.id}
              data-natural-x={pin.xNat}
              data-natural-y={pin.yNat}
              onClick={() => handlePinClick(pin.id)}
              style={{ left: `${pin.xBox}%`, top: `${pin.yBox}%` }}
              aria-label={`Показать товар: ${pin.product.name} (${pin.shortLabel})`}
              aria-pressed={isSelected}
              className="absolute -translate-x-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center z-20 cursor-pointer group focus-visible:outline-none"
            >
              {!isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute w-7 h-7 rounded-full bg-[#E2A69B]/70 animate-hotspot-pulse pointer-events-none"
                />
              )}
              <span
                className={`relative w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#E2A69B] border-2 border-white shadow-[0_4px_12px_rgba(44,32,8,0.28)] transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-110 group-active:scale-90 ${
                  isSelected ? 'scale-110 ring-4 ring-white/50' : ''
                }`}
              />
            </button>
          );
        })}

        {/* Floating White Popover Card (Desktop) */}
        {showDesktopPopover && (
          <AnimatePresence>
            {popoverOpen && activePin && activePin.visible && (
              <motion.div
                key={activePin.id}
                initial={{ opacity: 0, scale: 0.94, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                style={{
                  transformOrigin:
                    activePin.popoverSide === 'right' ? 'left center' : 'right center',
                  top: `${Math.min(Math.max(activePin.yBox, 26), 70)}%`,
                  ...(activePin.popoverSide === 'right'
                    ? { left: `calc(${activePin.xBox}% + 26px)` }
                    : { right: `calc(${100 - activePin.xBox}% + 26px)` }),
                }}
                className={`${desktopPopoverVisibility} absolute -translate-y-1/2 z-30 w-[264px] sm:w-[280px] bg-white rounded-[18px] p-3.5 shadow-[0_16px_40px_rgba(44,32,8,0.16)] border border-[#EAE2D6]`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rotate-45 border-[#EAE2D6] ${
                    activePin.popoverSide === 'right'
                      ? '-left-1.5 border-l border-b'
                      : '-right-1.5 border-r border-t'
                  }`}
                />
                {renderPopoverCard(activePin, true)}
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {/* Minimalist Carousel Arrows when multiple published looks exist */}
        {availableLooks.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => goToLook(safeLookIndex - 1)}
              aria-label="Предыдущий образ"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#4A3A0B] border border-[#E6DDD0] shadow-sm items-center justify-center transition-all cursor-pointer active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => goToLook(safeLookIndex + 1)}
              aria-label="Следующий образ"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#4A3A0B] border border-[#E6DDD0] shadow-sm items-center justify-center transition-all cursor-pointer active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Look Pagination Dots & Mobile Controls when > 1 look */}
      {availableLooks.length > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => goToLook(safeLookIndex - 1)}
            aria-label="Предыдущий образ (мобильный)"
            className="sm:hidden w-8 h-8 rounded-full bg-white border border-[#E6DDD0] text-[#4A3A0B] flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5" role="tablist" aria-label="Выбор образа">
            {availableLooks.map((item, idx) => {
              const selected = idx === safeLookIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={`Образ: ${item.title}`}
                  onClick={() => goToLook(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    selected ? 'w-6 bg-[#4A3A0B]' : 'w-2 bg-[#D8CBB9] hover:bg-[#C88B80]'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => goToLook(safeLookIndex + 1)}
            aria-label="Следующий образ (мобильный)"
            className="sm:hidden w-8 h-8 rounded-full bg-white border border-[#E6DDD0] text-[#4A3A0B] flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Docked Card + Quick Pin Switcher */}
      {activePin && (
        <div className={`${mobileDockVisibility} mt-3 space-y-2.5`}>
          <div className="flex items-center justify-center flex-wrap gap-1.5">
            {resolvedPins.map((pin) => {
              const isSelected = pin.id === activePin.id;
              return (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => {
                    setActivePinId(pin.id);
                    setPopoverOpen(true);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#4A3A0B] text-[#F7F1E5]'
                      : 'bg-white text-[#4A3A0B] border border-[#E8E0D5]'
                  }`}
                >
                  {pin.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-[18px] p-3.5 shadow-[0_8px_24px_rgba(74,58,11,0.06)] border border-[#EAE2D6]">
            {renderPopoverCard(activePin, false)}
          </div>
        </div>
      )}
    </section>
  );
};
