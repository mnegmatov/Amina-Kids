import React, { useRef } from 'react';
import { ImageOff, Move } from 'lucide-react';
import type { Product } from '../../types';
import { clampPercent } from '../../lib/lookGeometry';
import type { ShopLookPinInput } from '../../lib/shopLooks';

export interface EditorLookPin extends ShopLookPinInput {
  key: string;
}

interface LookCanvasEditorProps {
  imageUrl: string | null;
  pins: EditorLookPin[];
  selectedKey: string | null;
  productsById: Map<string, Product>;
  onSelectPin: (key: string) => void;
  onAddPin: (xPercent: number, yPercent: number) => void;
  onMovePin: (key: string, xPercent: number, yPercent: number) => void;
  onImageDimensions?: (width: number, height: number) => void;
}

export const LookCanvasEditor: React.FC<LookCanvasEditorProps> = ({
  imageUrl,
  pins,
  selectedKey,
  productsById,
  onSelectPin,
  onAddPin,
  onMovePin,
  onImageDimensions,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    key: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const clientToPercent = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clampPercent(((clientX - rect.left) / rect.width) * 100),
      y: clampPercent(((clientY - rect.top) / rect.height) * 100),
    };
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if ((event.target as HTMLElement).closest('[data-editor-pin]')) return;
    const coords = clientToPercent(event.clientX, event.clientY);
    if (!coords) return;
    onAddPin(coords.x, coords.y);
  };

  if (!imageUrl) {
    return (
      <div className="aspect-[16/10] rounded-[22px] border border-dashed border-[#D8CBB9] bg-[#FAF6F0] flex flex-col items-center justify-center gap-2 p-6 text-center">
        <ImageOff className="w-8 h-8 text-[#C88B80]" />
        <p className="text-sm font-semibold text-[#4A3A0B]">Фотография образа ещё не выбрана</p>
        <p className="text-xs text-[#7A695D] max-w-xs">
          Загрузите фото образа выше, чтобы нажимать на нужные детали одежды и расставлять точки.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7A695D]">
        <span>Нажмите на любое место фотографии, чтобы добавить точку</span>
        <span className="inline-flex items-center gap-1 font-medium text-[#4A3A0B]">
          <Move className="w-3 h-3 text-[#C88B80]" />
          <span>Точки можно перетаскивать</span>
        </span>
      </div>

      <div
        ref={canvasRef}
        data-testid="look-canvas"
        onClick={handleCanvasClick}
        className="relative w-full rounded-[22px] overflow-hidden border border-[#EBE3D6] bg-[#EAE1D4] shadow-sm cursor-crosshair select-none"
      >
        <img
          src={imageUrl}
          alt="Холст редактора образа"
          draggable={false}
          onLoad={(event) => {
            const img = event.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              onImageDimensions?.(img.naturalWidth, img.naturalHeight);
            }
          }}
          className="w-full h-auto block select-none pointer-events-none"
        />

        {pins.map((pin, index) => {
          const isSelected = pin.key === selectedKey;
          const product = productsById.get(pin.product_id);
          const displayLabel = pin.label?.trim() || product?.name || `Точка ${index + 1}`;
          return (
            <button
              key={pin.key}
              type="button"
              data-editor-pin={pin.key}
              aria-label={`Точка ${index + 1}: ${displayLabel}`}
              aria-pressed={isSelected}
              style={{ left: `${pin.x_percent}%`, top: `${pin.y_percent}%` }}
              onPointerDown={(event) => {
                event.stopPropagation();
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // Ignore if pointer capture is unsupported in synthetic browser events.
                }
                dragRef.current = {
                  key: pin.key,
                  startX: event.clientX,
                  startY: event.clientY,
                  moved: false,
                };
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag || drag.key !== pin.key) return;
                if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) {
                  drag.moved = true;
                }
                if (drag.moved) {
                  const coords = clientToPercent(event.clientX, event.clientY);
                  if (coords) onMovePin(pin.key, coords.x, coords.y);
                }
              }}
              onPointerUp={(event) => {
                event.stopPropagation();
                try {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  }
                } catch {
                  // Ignore release errors on synthetic events.
                }
                const drag = dragRef.current;
                dragRef.current = null;
                if (drag?.moved) {
                  suppressClickRef.current = true;
                } else {
                  onSelectPin(pin.key);
                }
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (!suppressClickRef.current) onSelectPin(pin.key);
                suppressClickRef.current = false;
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center touch-none cursor-grab active:cursor-grabbing z-20 focus-visible:outline-none"
            >
              <span
                className={`w-7 h-7 rounded-full border-2 border-white shadow-[0_4px_14px_rgba(44,32,8,0.3)] flex items-center justify-center text-[11px] font-bold transition-transform ${
                  isSelected
                    ? 'bg-[#4A3A0B] text-[#F7F1E5] scale-110 ring-4 ring-[#E2A69B]/70'
                    : 'bg-[#E2A69B] text-white hover:scale-105'
                }`}
              >
                {index + 1}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
