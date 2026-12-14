import { supabase } from './supabase';

export interface ProductCollection {
  id: string;
  name: string;
  cover_url: string | null;
  home_visible?: boolean;
  home_title?: string | null;
  home_product_ids?: string[];
}

export interface DeleteCollectionResult {
  deleted: boolean;
  detached_products: number;
  moved_to_catalog: number;
  removed_cover_url: string | null;
}

export async function fetchProductCollections(): Promise<ProductCollection[]> {
  const { data, error } = await supabase.from('product_collections').select('*').order('name');
  if (error?.code === '42P01' || error?.code === 'PGRST205') return [];
  if (error) throw error;
  return data ?? [];
}

export async function saveProductCollection(
  id: string | null,
  name: string,
  coverUrl: string | null,
  home?: Pick<ProductCollection, 'home_visible' | 'home_title' | 'home_product_ids'>,
): Promise<void> {
  const row = { name, cover_url: coverUrl, ...home };
  const { error } = id
    ? await supabase.from('product_collections').update(row).eq('id', id)
    : await supabase.from('product_collections').insert(row);
  if (error) throw error;
}

export async function deleteProductCollection(id: string): Promise<DeleteCollectionResult> {
  const { data, error } = await supabase.rpc('delete_admin_product_collection', { p_id: id });
  if (error) throw error;
  const result = (data ?? {}) as Partial<DeleteCollectionResult>;
  return {
    deleted: Boolean(result.deleted),
    detached_products: Number(result.detached_products ?? 0),
    moved_to_catalog: Number(result.moved_to_catalog ?? 0),
    removed_cover_url: result.removed_cover_url ?? null,
  };
}
