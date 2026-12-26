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
const EDITOR_AGE_BY_ID = new Map<AgeBand, typeof EDITOR_AGE_OPTIONS[number]>(
  EDITOR_AGE_OPTIONS.map((option) => [option.id, option]),
);

export function ageBandsOverlap(left: AgeBand, right: AgeBand) {
  const a = EDITOR_AGE_BY_ID.get(left);
  const b = EDITOR_AGE_BY_ID.get(right);
  return Boolean(a && b && a.from < b.to && b.from < a.to);
}

export type AgeRange = readonly [minimum: number, maximum: number];

export const AGE_STOPS: readonly number[] = [AGE_OPTIONS[0].from, ...AGE_OPTIONS.map(({ to }) => to)];
export const FULL_AGE_RANGE: AgeRange = [AGE_STOPS[0], AGE_STOPS[AGE_STOPS.length - 1]];

export function ageRangeForBands(bands: AgeBand[]): AgeRange | null {
  const intervals = EDITOR_AGE_OPTIONS.filter(({ id }) => bands.includes(id));
  if (!intervals.length) return null;
  return [Math.min(...intervals.map(({ from }) => from)), Math.max(...intervals.map(({ to }) => to))];
}

export function ageBandsForRange([min, max]: AgeRange): AgeBand[] {
  // 11 years is the only legacy boundary absent from the current stops.
  if (min === 132 && max >= 168) {
    return ['11-14y', ...AGE_OPTIONS.filter(({ from, to }) => from >= 168 && to <= max).map(({ id }) => id)];
  }
  return AGE_OPTIONS.filter(({ from, to }) => from < max && min < to).map(({ id }) => id);
}

const agePlural = new Intl.PluralRules('ru');
export function formatAge(months: number): string {
  const inYears = months >= 24;
  const count = inYears ? months / 12 : months;
  const category = agePlural.select(count);
  const unit = inYears
    ? category === 'one' ? 'год' : category === 'few' ? 'года' : 'лет'
    : category === 'one' ? 'месяц' : category === 'few' ? 'месяца' : 'месяцев';
  return `${count} ${unit}`;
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
    age: (() => {
      const id = product.catalogDetails?.sizeAges?.find((row) => row.size === size)?.age;
      return id ? EDITOR_AGE_BY_ID.get(id)?.label : undefined;
    })(),
  }));
}

export function matchesCatalogVariant(product: Product, sizes: string[], colors: string[], ageRange: AgeRange | null) {
  if (!sizes.length && !colors.length && !ageRange) return true;
  const matchesRange = (bands: AgeBand[]) => !ageRange || EDITOR_AGE_OPTIONS.some(
    ({ id, from, to }) => bands.includes(id) && from < ageRange[1] && ageRange[0] < to,
  );
  const matchesAge = (size: string) => {
    const specific = product.catalogDetails?.sizeAges?.find((row) => row.size === size)?.age;
    const bands = specific ? [specific] : product.catalogDetails?.ageBands?.length
      ? product.catalogDetails.ageBands : LEGACY_AGES[product.ageGroup] ?? [];
    return matchesRange(bands);
  };
  if (!sizes.length && !colors.length) {
    return matchesRange(productAgeBands(product));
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

const NORMALIZED_CATEGORY_SEARCH_TERMS: Record<ProductCategory, string[]> = Object.fromEntries(
  Object.entries(CATEGORY_SEARCH_TERMS).map(([category, terms]) => [
    category,
    terms.map(normalizeSearchText),
  ]),
) as Record<ProductCategory, string[]>;

export function matchesProductSearch(product: Product, rawQuery: string): boolean {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  if (normalizeSearchText(product.name).includes(query)) return true;
  if (normalizeSearchText(product.subcategory).includes(query)) return true;
  if (normalizeSearchText(product.category).includes(query)) return true;

  const categoryTerms = NORMALIZED_CATEGORY_SEARCH_TERMS[product.category] ?? [];
  if (categoryTerms.some((term) => term.includes(query) || query.includes(term))) {
    return true;
  }

  return product.colors.some((color) => normalizeSearchText(color.name).includes(query));
}
