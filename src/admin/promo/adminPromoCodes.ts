import { supabase } from '../../lib/supabase';
import { formatPromoDateInput, normalizePromoExpiresAt } from '../../lib/promoCodes';

export interface AdminPromoCode {
  id: string;
  code: string;
  discount_percentage: number | null;
  fixed_amount: number | null;
  minimum_subtotal: number;
  assigned_phone: string | null;
  is_active: boolean;
  expires_at: string | null;
  usage_limit: number | null;
  usage_count: number;
  created_at: string;
}

/** What the create/edit form submits. */
export interface AdminPromoCodeInput {
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: string;
  minimum_subtotal: string;
  assigned_phone: string;
  is_active: boolean;
  /** ISO date string (yyyy-mm-dd) or null for no expiration. */
  expires_at: string | null;
  usage_limit: number | null;
}

export class AdminPromoCodesError extends Error {
  constructor(message: string, public cause?: unknown) {
    super(message);
    this.name = 'AdminPromoCodesError';
  }
}

function toFriendlyMessage(error: unknown, fallback: string): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'PGRST204' || code === '42703' || code === 'PGRST202') {
    return 'Промокоды недоступны: обновление базы магазина ещё не применено. Сообщите администратору магазина.';
  }
  if (code === 'PGRST116') return 'Промокод недоступен. Вернитесь к списку и обновите его.';
  if (code === '23505') return 'Такой промокод уже существует.';
  if (code === '23514' || code === '22003') return 'Проверьте скидку, минимальную сумму, телефон и лимит использований.';
  if (code === '42501' || code === '401') {
    return 'Недостаточно прав. Проверьте, что ваш аккаунт добавлен в admin_users.';
  }
  return fallback;
}

function promoValues(input: AdminPromoCodeInput) {
  return {
    code: input.code.trim().toUpperCase(),
    discount_percentage: input.discount_type === 'percentage' ? Number(input.discount_value) : null,
    fixed_amount: input.discount_type === 'fixed' ? Number(input.discount_value) : null,
    minimum_subtotal: Number(input.minimum_subtotal),
    assigned_phone: input.assigned_phone.replace(/\D/g, '') || null,
    is_active: input.is_active,
    usage_limit: input.usage_limit,
  };
}

export async function fetchAdminPromoCodes(): Promise<AdminPromoCode[]> {
  const { data, error } = await supabase
    .from('promo_codes')
    .select('id,code,discount_percentage,fixed_amount,minimum_subtotal,assigned_phone,is_active,expires_at,usage_limit,usage_count,created_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw new AdminPromoCodesError(toFriendlyMessage(error, 'Не удалось загрузить промокоды.'), error);
  }

  return (data ?? []) as AdminPromoCode[];
}

export async function createAdminPromoCode(input: AdminPromoCodeInput): Promise<void> {
  const { error } = await supabase.from('promo_codes').insert({
    ...promoValues(input),
    expires_at: normalizePromoExpiresAt(input.expires_at),
  });

  if (error) {
    throw new AdminPromoCodesError(toFriendlyMessage(error, 'Не удалось создать промокод.'), error);
  }
}

export async function updateAdminPromoCode(original: AdminPromoCode, input: AdminPromoCodeInput): Promise<void> {
  const expirationChanged = input.expires_at !== (formatPromoDateInput(original.expires_at) || null);
  const { error } = await supabase
    .from('promo_codes')
    .update({
      ...promoValues(input),
      ...(expirationChanged ? { expires_at: normalizePromoExpiresAt(input.expires_at) } : {}),
    })
    .eq('id', original.id)
    .select('id')
    .single();

  if (error) {
    throw new AdminPromoCodesError(toFriendlyMessage(error, 'Не удалось сохранить промокод.'), error);
  }
}

/** Convenience toggle used by the list's Active/Inactive switch. */
export async function setAdminPromoCodeActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('promo_codes')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('id')
    .single();

  if (error) {
    throw new AdminPromoCodesError(toFriendlyMessage(error, 'Не удалось изменить статус промокода.'), error);
  }
}

export async function deleteAdminPromoCode(id: string): Promise<void> {
  const { error } = await supabase
    .from('promo_codes')
    .delete()
    .eq('id', id)
    .select('id')
    .single();

  if (error) {
    throw new AdminPromoCodesError(toFriendlyMessage(error, 'Не удалось удалить промокод.'), error);
  }
}
