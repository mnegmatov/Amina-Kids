import type { Product } from '../types';

export function getProductSizes(
  product: Pick<Product, 'sizes' | 'sizesByColor'>,
  colorName?: string
): readonly string[] {
  const byColor = product.sizesByColor;
  return byColor && colorName && Object.hasOwn(byColor, colorName)
    ? byColor[colorName]
    : product.sizes;
}

/** Format the label only. Cart and checkout must receive the original SKU size. */
export function formatSizeLabel(size: string): string {
  return size.trim().replace(/\s*,\s*/g, ', ');
}
