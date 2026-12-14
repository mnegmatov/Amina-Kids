export type LookImageFit = 'cover' | 'contain';

export interface RenderedImageBox {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.round(Math.max(0, Math.min(100, value)) * 1000) / 1000;
}

/**
 * Computes the rendered image rectangle inside a container of size (boxW, boxH)
 * under CSS object-cover / object-contain with center alignment (50% 50%).
 */
export function getRenderedImageBox(
  naturalW: number,
  naturalH: number,
  boxW: number,
  boxH: number,
  fit: LookImageFit = 'cover',
): RenderedImageBox | null {
  if (naturalW <= 0 || naturalH <= 0 || boxW <= 0 || boxH <= 0) {
    return null;
  }
  const scale =
    fit === 'contain'
      ? Math.min(boxW / naturalW, boxH / naturalH)
      : Math.max(boxW / naturalW, boxH / naturalH);
  const width = naturalW * scale;
  const height = naturalH * scale;
  return {
    offsetX: (boxW - width) / 2,
    offsetY: (boxH - height) / 2,
    width,
    height,
  };
}

/**
 * Maps stored natural-image percentage coordinates (0..100) into percentage
 * coordinates relative to a container whose image uses `object-cover` or `object-contain`.
 */
export function naturalToContainerPercent(
  xNat: number,
  yNat: number,
  naturalW: number,
  naturalH: number,
  boxW: number,
  boxH: number,
  fit: LookImageFit = 'cover',
): { x: number; y: number; visible: boolean } {
  const box = getRenderedImageBox(naturalW, naturalH, boxW, boxH, fit);
  if (!box) {
    return { x: clampPercent(xNat), y: clampPercent(yNat), visible: true };
  }

  const px = box.offsetX + (xNat / 100) * box.width;
  const py = box.offsetY + (yNat / 100) * box.height;
  const x = (px / boxW) * 100;
  const y = (py / boxH) * 100;

  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    visible: x >= 0 && x <= 100 && y >= 0 && y <= 100,
  };
}

/**
 * Converts a pointer offset (px, py) inside a container into clamped percentage
 * coordinates (0..100) relative to the natural source image.
 */
export function containerPointToNaturalPercent(
  px: number,
  py: number,
  naturalW: number,
  naturalH: number,
  boxW: number,
  boxH: number,
  fit: LookImageFit = 'contain',
): { x: number; y: number } {
  const box = getRenderedImageBox(naturalW, naturalH, boxW, boxH, fit);
  if (!box) {
    if (boxW <= 0 || boxH <= 0) return { x: 50, y: 50 };
    return {
      x: clampPercent((px / boxW) * 100),
      y: clampPercent((py / boxH) * 100),
    };
  }

  return {
    x: clampPercent(((px - box.offsetX) / box.width) * 100),
    y: clampPercent(((py - box.offsetY) / box.height) * 100),
  };
}
