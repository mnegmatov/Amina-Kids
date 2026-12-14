import type { CatalogDetails } from '../../lib/catalogOptions';
import { describeAdminError } from '../../lib/adminErrors';
import { supabase } from '../../lib/supabase';

/**
 * Raw `products` row, admin-facing. Unlike the shop's `lib/products.ts`
 * mapping, this keeps category_id/gender/age_group as plain strings
 * instead of silently substituting a fallback for unrecognized values —
 * an admin editing a product should see exactly what's in the database.
 */
export interface AdminProductRow {
  catalog_details?: CatalogDetails;
  show_on_home?: boolean;
  show_in_catalog?: boolean;
  collection_id?: string | null;
  archived_at?: string | null;
  id: string;
  name: string;
  category_id: string;
  subcategory: string;
  price: number;
  old_price: number | null;
  discount: number | null;
  rating: number;
  reviews_count: number;
  is_new: boolean;
  is_hit: boolean;
  in_stock: boolean;
  description: string | null;
  composition: string | null;
  care: string | null;
  gender: string;
  age_group: string;
  images: string[];
}

export interface AdminVariantRow {
  id: number;
  product_id: string;
  color_name: string;
  color_hex: string;
  size: string;
  stock_quantity: number;
}

export interface AdminProductListItem extends AdminProductRow {
  variantCount: number;
  totalStock: number;
  /** Variants with stock 1–3 (low, but not empty). */
  lowStockVariantCount: number;
}

export interface AdminStockSummary {
  totalProducts: number;
  activeProducts: number;
  productsOutOfStock: number;
  lowStockVariants: number;
  totalStockUnits: number;
  lowStockProducts: AdminProductListItem[];
}

/** What the create/edit form submits. `id` is omitted on update. */
export interface AdminProductInput {
  catalog_details?: CatalogDetails;
  show_on_home?: boolean;
  show_in_catalog?: boolean;
  collection_id?: string | null;
  id: string;
  name: string;
  category_id: string;
  subcategory: string;
  price: number;
  old_price: number | null;
  discount: number | null;
  rating: number;
  reviews_count: number;
  is_new: boolean;
  is_hit: boolean;
  in_stock: boolean;
  description: string | null;
  composition: string | null;
  care: string | null;
  gender: string;
  age_group: string;
  images: string[];
}

export interface AdminVariantInput {
  color_name: string;
  color_hex: string;
  size: string;
  stock_quantity: number;
}

interface RawProductRow {
  catalog_details?: CatalogDetails;
  show_on_home?: boolean;
  show_in_catalog?: boolean;
  collection_id?: string | null;
  archived_at?: string | null;
  id: string;
  name: string;
  category_id: string;
  subcategory: string;
  price: number | string;
  old_price: number | string | null;
  discount: number | null;
  rating: number | string;
  reviews_count: number;
  is_new: boolean;
  is_hit: boolean;
  in_stock: boolean;
  description: string | null;
  composition: string | null;
  care: string | null;
  gender: string;
  age_group: string;
  images: unknown;
}

function toNumber(value: number | string | null | undefined, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

function toImages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.length > 0);
}

function normalizeProductRow(row: RawProductRow): AdminProductRow {
  return {
    id: row.id,
    catalog_details: row.catalog_details,
    show_on_home: row.show_on_home ?? true,
    show_in_catalog: row.show_in_catalog ?? true,
    collection_id: row.collection_id ?? null,
    archived_at: row.archived_at ?? null,
    name: row.name,
    category_id: row.category_id,
    subcategory: row.subcategory,
    price: toNumber(row.price),
    old_price: row.old_price !== null ? toNumber(row.old_price) : null,
    discount: row.discount,
    rating: toNumber(row.rating),
    reviews_count: row.reviews_count ?? 0,
    is_new: row.is_new ?? false,
    is_hit: row.is_hit ?? false,
    in_stock: row.in_stock ?? true,
    description: row.description,
    composition: row.composition,
    care: row.care,
    gender: row.gender,
    age_group: row.age_group,
    images: toImages(row.images),
  };
}

/** Turns a raw/unknown Supabase error into a concrete Russian admin message. */
function toFriendlyMessage(error: unknown, fallback: string): string {
  return describeAdminError(error, fallback, {
    uniqueMessage: 'Товар с таким ID уже существует. Выберите другой ID.',
    foreignKeyMessage: 'Товар связан с другими записями. Архивируйте его, чтобы снять с продажи без потери истории.',
    permissionMessage:
      'Недостаточно прав. Убедитесь, что ваш аккаунт добавлен в admin_users и в Supabase выполнены нужные RLS-политики.',
    missingFunctionMessage:
      'Функция работы с товаром не создана в базе. Администратору нужно применить SQL-миграции supabase-admin-catalog-atomic.sql и supabase-admin-delete-hardening.sql.',
    invalidInputMessage: 'Проверьте данные товара: часть значений не прошла серверную проверку.',
  });
}

export class AdminProductsError extends Error {
  constructor(message: string, public cause?: unknown) {
    super(message);
    this.name = 'AdminProductsError';
  }
}

/**
 * Lists all products with a variant/stock summary for the admin table.
 */
export async function fetchAdminProducts(): Promise<AdminProductListItem[]> {
  const [productsResult, variantsResult] = await Promise.all([
    supabase.from('products').select('*').order('created_at', { ascending: false }),
    supabase.from('product_variants').select('product_id, stock_quantity'),
  ]);

  if (productsResult.error) {
    throw new AdminProductsError(
      toFriendlyMessage(productsResult.error, 'Не удалось загрузить список товаров.'),
      productsResult.error
    );
  }
  if (variantsResult.error) {
    throw new AdminProductsError(
      toFriendlyMessage(variantsResult.error, 'Не удалось загрузить варианты товаров.'),
      variantsResult.error
    );
  }

  const rows = (productsResult.data ?? []) as RawProductRow[];
  const variants = (variantsResult.data ?? []) as { product_id: string; stock_quantity: number }[];

  const statsByProduct = new Map<string, { count: number; stock: number; low: number }>();
  for (const v of variants) {
    const qty = v.stock_quantity ?? 0;
    const current = statsByProduct.get(v.product_id) ?? { count: 0, stock: 0, low: 0 };
    current.count += 1;
    current.stock += qty;
    if (qty >= 1 && qty <= 3) current.low += 1;
    statsByProduct.set(v.product_id, current);
  }

  return rows.map((row) => {
    const stats = statsByProduct.get(row.id) ?? { count: 0, stock: 0, low: 0 };
    return {
      ...normalizeProductRow(row),
      variantCount: stats.count,
      totalStock: stats.stock,
      lowStockVariantCount: stats.low,
    };
  });
}

/** Dashboard stock snapshot derived from the same product/variant tables. */
export async function fetchAdminStockSummary(): Promise<AdminStockSummary> {
  const products = await fetchAdminProducts();
  const active = products.filter((p) => !p.archived_at);
  const productsOutOfStock = active.filter((p) => p.totalStock <= 0).length;
  const lowStockVariants = active.reduce((sum, p) => sum + p.lowStockVariantCount, 0);
  const totalStockUnits = active.reduce((sum, p) => sum + p.totalStock, 0);
  const lowStockProducts = active
    .filter((p) => p.lowStockVariantCount > 0 || p.totalStock <= 0)
    .sort((a, b) => a.totalStock - b.totalStock)
    .slice(0, 4);

  return {
    totalProducts: products.length,
    activeProducts: active.length,
    productsOutOfStock,
    lowStockVariants,
    totalStockUnits,
    lowStockProducts,
  };
}

/** Loads the variant rows for one product, for the edit form. */
export async function fetchAdminProductVariants(productId: string): Promise<AdminVariantRow[]> {
  const { data, error } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', productId)
    .order('id', { ascending: true });

  if (error) {
    throw new AdminProductsError(toFriendlyMessage(error, 'Не удалось загрузить варианты товара.'), error);
  }

  return (data ?? []) as AdminVariantRow[];
}

/** Save the product and its variants in one database transaction. */
export async function createAdminProduct(product: AdminProductInput, variants: AdminVariantInput[]): Promise<void> {
  const { error } = await supabase.rpc('save_admin_product_placement', {
    p_id: product.id, p_product: product, p_variants: variants, p_expected_variants: [], p_create: true,
  });
  if (error) throw new AdminProductsError(toFriendlyMessage(error, 'Не удалось создать товар.'), error);
}

export async function updateAdminProduct(
  id: string, product: Omit<AdminProductInput, 'id'>, variants: AdminVariantInput[],
  expectedVariants: AdminVariantRow[]
): Promise<void> {
  const { error } = await supabase.rpc('save_admin_product_placement', {
    p_id: id, p_product: product, p_variants: variants, p_expected_variants: expectedVariants, p_create: false,
  });
  if (error) {
    const message = error.code === '40001'
      ? 'Остатки изменились. Откройте товар заново и повторите изменения.'
      : toFriendlyMessage(error, 'Не удалось сохранить товар.');
    throw new AdminProductsError(message, error);
  }
}

export interface DeleteAdminProductResult {
  deleted: boolean;
  archived: boolean;
  reason: 'deleted' | 'order_history' | 'active_orders' | 'dependencies' | string;
  orderCount: number;
  activeOrders: number;
}

export async function deleteAdminProduct(id: string): Promise<DeleteAdminProductResult> {
  const { data, error } = await supabase.rpc('delete_admin_product', { p_id: id });
  if (error) {
    throw new AdminProductsError(
      toFriendlyMessage(error, 'Не удалось удалить товар.'),
      error,
    );
  }
  // Older database versions return void/null: parking as deleted keeps the
  // client compatible with a rollout where the SQL migration is not applied yet.
  if (!data || typeof data !== 'object') {
    return { deleted: true, archived: false, reason: 'deleted', orderCount: 0, activeOrders: 0 };
  }
  const result = data as Record<string, unknown>;
  const deleted = Boolean(result.deleted);
  const archived = Boolean(result.archived);
  return {
    deleted: deleted && !archived,
    archived,
    reason: String(result.reason ?? (deleted ? 'deleted' : archived ? 'dependencies' : 'not_deleted')),
    orderCount: Number(result.order_count ?? 0),
    activeOrders: Number(result.active_orders ?? 0),
  };
}

export async function setAdminProductArchived(id: string, archived: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_admin_product_archived', { p_id: id, p_archived: archived });
  if (error) throw new AdminProductsError(toFriendlyMessage(error, 'Не удалось изменить статус товара.'), error);
}

export async function saveVariantStock(variant: AdminVariantRow, stock: number) {
  const { error } = await supabase.rpc('set_admin_variant_stock', {
    p_product_id: variant.product_id, p_variant_id: variant.id,
    p_expected: variant.stock_quantity, p_stock: stock,
  });
  if (error) {
    throw new AdminProductsError(error.code === '40001'
      ? 'Остаток уже изменился. Обновите варианты и введите новое значение.'
      : toFriendlyMessage(error, 'Не удалось сохранить остаток.'), error);
  }
}
