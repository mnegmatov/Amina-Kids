import { supabase } from './supabase';

export interface ProductCollection {
  id: string;
  name: string;
  cover_url: string;
  home_visible?: boolean;
  home_title?: string | null;
  home_product_ids?: string[];
}

export async function fetchProductCollections(): Promise<ProductCollection[]> {
  const { data, error } = await supabase.from('product_collections').select('*').order('name');
  if (error?.code === '42P01' || error?.code === 'PGRST205') return [];
  if (error) throw error;
  return data ?? [];
}

export async function saveProductCollection(id: string | null, name: string, coverUrl: string, home?: Pick<ProductCollection, 'home_visible' | 'home_title' | 'home_product_ids'>): Promise<void> {
  const row = { name, cover_url: coverUrl, ...home };
  const { error } = id
    ? await supabase.from('product_collections').update(row).eq('id', id)
    : await supabase.from('product_collections').insert(row);
  if (error) throw error;
}
