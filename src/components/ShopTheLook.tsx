import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { Product, ProductColor } from '../types';
import { formatPrice } from '../utils/format';
import { getProductSizes } from '../utils/productSizes';

interface ShopTheLookProps {
  products: Product[];
  onAddToCart: (product: Product, color: ProductColor, size: string) => void;
  onSelectProduct: (product: Product) => void;
}

interface LookPinSpec {
  id: 'cardigan' | 'dress' | 'hat';
  x: number;
  y: number;
  popoverSide: 'left' | 'right';
  shortLabel: string;
  keywordPattern: RegExp;
  fallbackId: string;
}

interface ResolvedLookPin extends LookPinSpec {
  product: Product;
}

const LOOK_PINS: LookPinSpec[] = [
  {
    id: 'cardigan',
    x: 37,
    y: 44,
    popoverSide: 'left',
    shortLabel: 'Кардиган',
    keywordPattern: /кардиган|джемпер|свитшот|трикотаж/i,
    fallbackId: 'ak-006',
  },
  {
    id: 'dress',
    x: 56,
    y: 63,
    popoverSide: 'right',
    shortLabel: 'Платье',
    keywordPattern: /платье «амина»|платье|сарафан/i,
    fallbackId: 'ak-001',
  },
  {
    id: 'hat',
    x: 64,
    y: 23,
    popoverSide: 'right',
    shortLabel: 'Шляпка',
    keywordPattern: /шляп|панам|головн/i,
    fallbackId: 'ak-007',
  },
];

const FALLBACK_COLOR: ProductColor = { name: 'Базовый', hex: '#F7F1E5' };

function resolveLookPins(products: Product[]): ResolvedLookPin[] {
  if (products.length === 0) return [];
  const inStockPool = products.filter((p) => p.inStock);
  const pool = inStockPool.length > 0 ? inStockPool : products;
  const usedIds = new Set<string>();

  return LOOK_PINS.map((pin) => {
    const available = pool.filter((p) => !usedIds.has(p.id));
    const candidates = available.length > 0 ? available : pool;

    const matchById = candidates.find((p) => p.id === pin.fallbackId);
    const matchByKeyword = candidates.find(
      (p) => pin.keywordPattern.test(p.name) || pin.keywordPattern.test(p.subcategory)
    );
    const chosen = matchById || matchByKeyword || candidates[0];
    if (!chosen) return null;

    usedIds.add(chosen.id);
    return { ...pin, product: chosen };
  }).filter((item): item is ResolvedLookPin => item !== null);
}

export const ShopTheLook: React.FC<ShopTheLookProps> = ({
  products,
  onAddToCart,
  onSelectProduct,
}) => {
  const resolvedPins = useMemo(() => resolveLookPins(products), [products]);
  const [activePinId, setActivePinId] = useState<LookPinSpec['id']>('dress');
  const [popoverOpen, setPopoverOpen] = useState<boolean>(true);
  const [selectedColors, setSelectedColors] = useState<Record<string, ProductColor>>({});
  const [addedPins, setAddedPins] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (resolvedPins.length === 0) return;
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

  if (products.length === 0 || resolvedPins.length === 0) {
    return null;
  }

  const activePin = resolvedPins.find((p) => p.id === activePinId) ?? resolvedPins[0];

  const getSelectedColor = (pin: ResolvedLookPin): ProductColor =>
    selectedColors[pin.id] ?? pin.product.colors[0] ?? FALLBACK_COLOR;

  const handlePinClick = (pinId: LookPinSpec['id']) => {
    if (activePinId === pinId) {
      setPopoverOpen((prev) => !prev);
    } else {
      setActivePinId(pinId);
      setPopoverOpen(true);
    }
  };

  const handleQuickAdd = (pin: ResolvedLookPin, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const color = getSelectedColor(pin);
    const size = getProductSizes(pin.product, color.name)[0] ?? 'Стандарт';
    onAddToCart(pin.product, color, size);
    setAddedPins((prev) => ({ ...prev, [pin.id]: true }));
    setTimeout(() => {
      setAddedPins((prev) => ({ ...prev, [pin.id]: false }));
    }, 1600);
  };

  const renderPopoverCard = (pin: ResolvedLookPin, showClose: boolean) => {
    const isAdded = Boolean(addedPins[pin.id]);
    const currentColor = getSelectedColor(pin);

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
              src={pin.product.images[0]}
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

            <p className="text-[13px] font-medium text-[#6E5D4F] tabular-nums mt-0.5">
              {formatPrice(pin.product.price)} с.
            </p>

            {pin.product.colors.length > 0 && (
              <div className="flex items-center gap-1.5 mt-2">
                {pin.product.colors.slice(0, 4).map((col) => {
                  const isColActive = currentColor.name === col.name;
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() =>
                        setSelectedColors((prev) => ({
                          ...prev,
                          [pin.id]: col,
                        }))
                      }
                      title={col.name}
                      aria-label={`Выбрать цвет: ${col.name}`}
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
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => handleQuickAdd(pin, e)}
          className={`mt-3 w-full min-h-[38px] px-4 py-2 rounded-full text-xs font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer ${
            isAdded
              ? 'bg-[#2C2008] text-[#F7F1E5]'
              : 'bg-[#4A3A0B] hover:bg-[#2C2008] text-[#F7F1E5]'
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
                В корзину
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </>
    );
  };

  return (
    <section id="shop-the-look" className="max-w-[960px] mx-auto px-4 sm:px-6 pt-7 sm:pt-10 scroll-mt-20">
      {/* Centered Editorial Heading */}
      <div className="text-center max-w-lg mx-auto">
        <h1 className="font-serif font-normal text-3xl sm:text-[40px] text-[#4A3A0B] tracking-tight leading-[1.15]">
          Собери образ
        </h1>
        <p className="text-xs sm:text-[13px] text-[#7A695D] mt-1.5">
          Готовые сочетания для маленьких моментов
        </p>
      </div>

      {/* Editorial Flat-lay Banner with Interactive Hotspots */}
      <div className="relative mt-6 sm:mt-7 w-full aspect-[16/10] sm:aspect-[2/1] rounded-[22px] sm:rounded-[26px] overflow-hidden shadow-[0_14px_40px_rgba(74,58,11,0.08)] bg-[#EAE1D4]">
        <img
          src="/catalog/look-main.jpg"
          alt="Готовый образ AMINA KIDS: кардиган, хлопковое платье и соломенная шляпка"
          className="w-full h-full object-cover select-none"
          loading="eager"
        />

        {/* Hotspot Pins */}
        {resolvedPins.map((pin) => {
          const isSelected = pin.id === activePin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onClick={() => handlePinClick(pin.id)}
              style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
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

        {/* Floating White Popover Card (sm+ screens) */}
        <AnimatePresence>
          {popoverOpen && activePin && (
            <motion.div
              key={activePin.id}
              initial={{ opacity: 0, scale: 0.94, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              style={{
                transformOrigin:
                  activePin.popoverSide === 'right' ? 'left center' : 'right center',
                top: `${Math.min(Math.max(activePin.y, 28), 66)}%`,
                ...(activePin.popoverSide === 'right'
                  ? { left: `calc(${activePin.x}% + 26px)` }
                  : { right: `calc(${100 - activePin.x}% + 26px)` }),
              }}
              className="hidden sm:block absolute -translate-y-1/2 z-30 w-[256px] sm:w-[272px] bg-white rounded-[18px] p-3.5 shadow-[0_16px_40px_rgba(44,32,8,0.16)] border border-[#EAE2D6]"
            >
              {/* Caret Pointer */}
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
      </div>

      {/* Mobile Docked Card + Quick Pin Switcher (< 640px) */}
      <div className="sm:hidden mt-3 space-y-2.5">
        <div className="flex items-center justify-center gap-1.5">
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
    </section>
  );
};
