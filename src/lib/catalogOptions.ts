import type { Product, ProductCategory, ProductColor } from '../types';

export const AGE_OPTIONS = [
  { id: '0-3m', label: '0–3 месяца', from: 0, to: 3 },
  { id: '3-6m', label: '3–6 месяцев', from: 3, to: 6 },
  { id: '6-9m', label: '6–9 месяцев', from: 6, to: 9 },
  { id: '9-12m', label: '9–12 месяцев', from: 9, to: 12 },
  { id: '12-18m', label: '12–18 месяцев', from: 12, to: 18 },
  { id: '18-24m', label: '18–24 месяца', from: 18, to: 24 },
  { id: '2-3y', label: '2–3 года', from: 24, to: 36 },
  { id: '3-4y', label: '3–4 года', from: 36, to: 48 },
  { id: '4-5y', label: '4–5 лет', from: 48, to: 60 },
  { id: '5-6y', label: '5–6 лет', from: 60, to: 72 },
  { id: '6-7y', label: '6–7 лет', from: 72, to: 84 },
  { id: '7-8y', label: '7–8 лет', from: 84, to: 96 },
  { id: '8-9y', label: '8–9 лет', from: 96, to: 108 },
  { id: '9-10y', label: '9–10 лет', from: 108, to: 120 },
  { id: '10-12y', label: '10–12 лет', from: 120, to: 144 },
  { id: '12-14y', label: '12–14 лет', from: 144, to: 168 },
  { id: '14-16y', label: '14–16 лет', from: 168, to: 192 },
] as const;
const PREVIOUS_AGE_OPTIONS = [
  { id: '0-6m', label: '0–6 месяцев', from: 0, to: 6 },
  { id: '6-12m', label: '6–12 месяцев', from: 6, to: 12 },
  { id: '1-2y', label: '1–2 года', from: 12, to: 24 },
  { id: '3-5y', label: '3–5 лет', from: 36, to: 60 },
  { id: '6-8y', label: '6–8 лет', from: 72, to: 96 },
  { id: '11-14y', label: '11–14 лет', from: 132, to: 168 },
] as const;
export const EDITOR_AGE_OPTIONS = [...AGE_OPTIONS, ...PREVIOUS_AGE_OPTIONS];
export type AgeBand = typeof EDITOR_AGE_OPTIONS[number]['id'];

export function ageBandsOverlap(left: AgeBand, right: AgeBand) {
  const a = EDITOR_AGE_OPTIONS.find(({ id }) => id === left);
  const b = EDITOR_AGE_OPTIONS.find(({ id }) => id === right);
  return Boolean(a && b && a.from < b.to && b.from < a.to);
}

export interface CatalogDetails {
  country?: string;
  packageContents?: string;
  ageBands?: AgeBand[];
  sizeAges?: { size: string; age: AgeBand }[];
  galleries?: { color: string; images: string[] }[];
  defaultColor?: string;
}

export const LEGACY_AGES: Record<string, AgeBand[]> = {
  '0-2': ['0-6m', '6-12m', '1-2y'],
  '2-5': ['2-3y', '3-5y'],
  '6-10': ['6-8y', '8-9y', '9-10y'],
};

export function productAgeBands(product: Product): AgeBand[] {
  const details = product.catalogDetails;
  const configured = [...(details?.ageBands ?? []), ...(details?.sizeAges?.map(({ age }) => age) ?? [])];
  return configured.length ? [...new Set(configured)] : LEGACY_AGES[product.ageGroup] ?? [];
}

export function imagesForColor(product: Product, color: ProductColor): string[] {
  const galleries = product.catalogDetails?.galleries;
  if (!galleries?.length) return product.images;
  return galleries.find((gallery) => gallery.color === color.name)?.images ?? [];
}

export function variantChoices(product: Product, color: ProductColor) {
  return product.sizes.map((size) => ({
    size,
    stock: product.variants
      ? product.variants.find((variant) => variant.color === color.name && variant.size === size)?.stock ?? 0
      : product.inStock ? 100 : 0,
    age: EDITOR_AGE_OPTIONS.find(({ id }) => id === product.catalogDetails?.sizeAges?.find((row) => row.size === size)?.age)?.label,
  }));
}

export function matchesCatalogVariant(product: Product, sizes: string[], colors: string[], ages: AgeBand[]) {
  if (!sizes.length && !colors.length && !ages.length) return true;
  const matchesAge = (size: string) => {
    const specific = product.catalogDetails?.sizeAges?.find((row) => row.size === size)?.age;
    const bands = specific ? [specific] : product.catalogDetails?.ageBands?.length
      ? product.catalogDetails.ageBands : LEGACY_AGES[product.ageGroup] ?? [];
    return !ages.length || ages.some((age) => bands.some((band) => ageBandsOverlap(band, age)));
  };
  if (!sizes.length && !colors.length) {
    return ages.some((age) => productAgeBands(product).some((band) => ageBandsOverlap(band, age)));
  }
  return product.colors.some((color) => {
    if (colors.length && !colors.includes(color.hex)) return false;
    return variantChoices(product, color).some(({ size, stock }) =>
      stock > 0 && (!sizes.length || sizes.includes(size)) && matchesAge(size));
  });
}

const CATEGORY_SEARCH_TERMS: Record<ProductCategory, string[]> = {
  girls: ['девочкам', 'девочек', 'девочка', 'для девочек'],
  boys: ['мальчикам', 'мальчиков', 'мальчик', 'для мальчиков'],
  babies: ['малышам', 'малышей', 'малыш', 'для малышей', 'новорожденным', 'новорождённым'],
  accessories: ['аксессуары', 'аксессуар', 'шапки', 'панамки', 'пледы'],
};

function normalizeSearchText(value: string): string {
  return value.trim().toLowerCase().replaceAll('ё', 'е');
}

export function matchesProductSearch(product: Product, rawQuery: string): boolean {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  if (normalizeSearchText(product.name).includes(query)) return true;
  if (normalizeSearchText(product.subcategory).includes(query)) return true;
  if (normalizeSearchText(product.category).includes(query)) return true;

  const categoryTerms = CATEGORY_SEARCH_TERMS[product.category] ?? [];
  if (
    categoryTerms.some((rawTerm) => {
      const term = normalizeSearchText(rawTerm);
      return term.includes(query) || query.includes(term);
    })
  ) {
    return true;
  }

  return product.colors.some((color) => normalizeSearchText(color.name).includes(query));
}
