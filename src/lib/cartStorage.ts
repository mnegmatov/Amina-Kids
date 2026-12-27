import type { CartItem, Product, ProductColor } from '../types';
import { MAX_CART_QUANTITY } from './limits.ts';

const VALID_PRODUCT_CATEGORIES = ['girls', 'boys', 'babies', 'accessories'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isColor(value: unknown): value is ProductColor {
  return isRecord(value)
    && typeof value.name === 'string'
    && value.name.trim().length > 0
    && typeof value.hex === 'string'
    && /^#[0-9a-f]{3,8}$/i.test(value.hex);
}

export function normalizeStoredCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];
  const result: CartItem[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    const product = raw.product;
    if (!isRecord(product) || typeof product.id !== 'string' || !product.id.trim()) continue;
    if (typeof product.name !== 'string' || typeof product.price !== 'number' || !Number.isFinite(product.price) || product.price < 0) continue;
    if (typeof product.category !== 'string' || !VALID_PRODUCT_CATEGORIES.includes(product.category)) continue;
    if (!isColor(raw.selectedColor) || typeof raw.selectedSize !== 'string' || !raw.selectedSize.trim()) continue;
    const quantity = Math.round(Number(raw.quantity));
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    const safeQuantity = Math.min(MAX_CART_QUANTITY, quantity);
    const id = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id
      : `${product.id}-${raw.selectedColor.name}-${raw.selectedSize}`;
    const safeProduct = product as unknown as Product;
    result.push({
      id,
      product: {
        ...safeProduct,
        colors: Array.isArray(safeProduct.colors) ? safeProduct.colors.filter(isColor) : [],
        sizes: Array.isArray(safeProduct.sizes) ? safeProduct.sizes.filter((s): s is string => typeof s === 'string') : [],
        images: Array.isArray(safeProduct.images) ? safeProduct.images.filter((i): i is string => typeof i === 'string') : [],
        variants: Array.isArray(safeProduct.variants) ? safeProduct.variants.filter(isRecord).map((v) => ({
          color: String(v.color ?? ''),
          size: String(v.size ?? ''),
          stock: Math.max(0, Number(v.stock) || 0),
        })) : undefined,
      },
      selectedColor: raw.selectedColor,
      selectedSize: raw.selectedSize.trim(),
      quantity: safeQuantity,
    });
  }
  return result;
}

export function reconcileCartWithProducts(items: CartItem[], products: Product[]): CartItem[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.flatMap((item) => {
    const product = byId.get(item.product.id);
    if (!product) return [];
    const byName = product.colors.find((color) => color.name === item.selectedColor.name);
    const byHex = product.colors.find((color) => color.hex.toLowerCase() === item.selectedColor.hex.toLowerCase());
    const selectedColor = byName ?? byHex ?? item.selectedColor;
    return [{ ...item, product, selectedColor }];
  });
}

export function cartChanges(items: CartItem[], products: Product[]): string[] {
  const catalog = new Map(products.map(product => [product.id, product]));
  const notices: string[] = [];
  for (const item of items) {
    const product = catalog.get(item.product.id);
    const label = [item.product.name, item.selectedColor.name, item.selectedSize].join(' · ');
    if (!product) {
      notices.push(`${label} — больше нет в каталоге, товар убран из корзины.`);
      continue;
    }
    if (product.price !== item.product.price) {
      notices.push(`${label} — цена изменилась с ${item.product.price} до ${product.price} с.`);
    }
    const available = product.variants?.filter(v => v.color === item.selectedColor.name && v.stock > 0);
    if (available && !available.some(v => v.size === item.selectedSize)) {
      notices.push(`${label} — нет в наличии.` + (available.length ? ' Доступные размеры: ' + available.map(v=>v.size).join(', ') : ''));
    }
  }
  return notices;
}
