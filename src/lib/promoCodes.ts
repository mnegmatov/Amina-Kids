import { supabase, isSupabaseConfigured } from './supabase';

export interface PromoDiscount {
  percentage: number | null;
  fixedAmount: number | null;
  minimumSubtotal: number;
}

export type PromoValidationResult =
  | { status: 'valid'; discount: PromoDiscount }
  | { status: 'needs_phone' | 'invalid' | 'unavailable'; message: string };

export function getPromoDiscount(subtotal: number, discount: PromoDiscount | null): number {
  const roundedSubtotal = Math.round(subtotal * 100) / 100;
  if (!discount || roundedSubtotal < discount.minimumSubtotal) return 0;
  const amount = discount.fixedAmount ?? Math.round(roundedSubtotal * (discount.percentage ?? 0) / 100);
  return Math.min(roundedSubtotal, amount);
}

export async function validatePromoCode(code: string, phone?: string): Promise<PromoValidationResult> {
  const unavailable = {
    status: 'unavailable',
    message: 'Не удалось проверить промокод. Попробуйте ещё раз.',
  } as const;

  if (!isSupabaseConfigured) return unavailable;
  try {
    const { data, error } = await supabase.rpc('validate_promo_code', {
      p_code: code.trim().toUpperCase(),
      p_phone: phone || null,
    }).maybeSingle();
    if (error) return unavailable;
    const row = data as {
      is_valid: boolean;
      needs_phone: boolean;
      discount_percentage: number | null;
      fixed_amount: number | null;
      minimum_subtotal: number;
    } | null;
    if (row?.needs_phone) {
      return { status: 'needs_phone', message: 'Индивидуальный код проверим по телефону при оформлении.' };
    }
    if (!row?.is_valid) {
      return { status: 'invalid', message: 'Промокод недействителен или недоступен для этого номера.' };
    }
    return {
      status: 'valid',
      discount: {
        percentage: row.discount_percentage,
        fixedAmount: row.fixed_amount,
        minimumSubtotal: row.minimum_subtotal,
      },
    };
  } catch {
    return unavailable;
  }
}

/**
 * Checks if a promo code's expires_at timestamp is expired.
 * For YYYY-MM-DD strings, considers it active until 23:59:59.999 of that local day.
 */
export function isPromoExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const trimmed = expiresAt.trim();
  if (!trimmed) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    return Date.now() > endOfDay;
  }
  const timestamp = new Date(trimmed).getTime();
  return !isNaN(timestamp) && Date.now() > timestamp;
}

/**
 * Normalizes an expiration date string (e.g. "2026-12-31" from an input[type="date"])
 * into an ISO timestamp representing the end of that day (23:59:59.999).
 */
export function normalizePromoExpiresAt(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  const trimmed = expiresAt.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999);
    return endOfDay.toISOString();
  }
  return trimmed;
}

/**
 * Converts an ISO timestamp from Supabase into a YYYY-MM-DD string
 * matching the user's local calendar day for HTML `<input type="date">`.
 */
export function formatPromoDateInput(expiresAt: string | null): string {
  if (!expiresAt) return '';
  const trimmed = expiresAt.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const d = new Date(trimmed);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}



