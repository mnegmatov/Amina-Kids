import { isSupabaseConfigured, supabase } from './supabase';

export interface PrivacyPolicy {
  version: string;
  body: string;
}

export async function fetchPrivacyPolicy(version?: string): Promise<PrivacyPolicy | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc('get_privacy_policy', { p_version: version ?? null }).maybeSingle();
  if (error) throw error;
  return data as PrivacyPolicy | null;
}
