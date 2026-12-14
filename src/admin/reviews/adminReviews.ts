import { describeAdminError } from '../../lib/adminErrors';
import { supabase } from '../../lib/supabase';

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface AdminReview {
  id: string;
  product_id: string;
  author: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  created_at: string;
}

export class AdminReviewsError extends Error {
  constructor(message: string, public cause?: unknown) {
    super(message);
    this.name = 'AdminReviewsError';
  }
}

function toFriendlyMessage(error: unknown, fallback: string): string {
  return describeAdminError(error, fallback, {
    permissionMessage:
      'Недостаточно прав. Убедитесь, что ваш аккаунт добавлен в admin_users и выполнена миграция supabase-product-reviews-migration.sql.',
    missingColumnMessage:
      'Схема отзывов устарела (нет колонки status/purchase_verified). Примените миграции supabase-product-reviews-migration.sql и supabase-verified-reviews.sql.',
    missingTableMessage:
      'Таблица отзывов не найдена. Примените миграцию supabase-product-reviews-migration.sql.',
    checkMessage: 'Отзыв не прошёл проверку: оценка должна быть от 1 до 5, статус — допустимым.',
    invalidInputMessage: 'Не удалось применить операцию к отзыву: проверьте его статус и обновите страницу.',
  });
}

/**
 * Fetches reviews of every status for the moderation queue. Relies on the
 * "Admins can view all reviews" RLS policy — a non-admin authenticated
 * caller would only ever see approved rows through this same query, not an
 * error, so there's nothing extra to guard here client-side.
 */
export async function fetchAdminReviews(): Promise<AdminReview[]> {
  const { data, error } = await supabase
    .from('product_reviews')
    .select('id, product_id, author, rating, comment, status, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw new AdminReviewsError(toFriendlyMessage(error, 'Не удалось загрузить отзывы.'), error);
  }

  return (data ?? []) as AdminReview[];
}

export async function setReviewStatus(id: string, status: ReviewStatus): Promise<void> {
  const { data, error } = await supabase
    .from('product_reviews')
    .update({ status })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new AdminReviewsError(toFriendlyMessage(error, 'Не удалось изменить статус отзыва.'), error);
  }
  if (!data) {
    throw new AdminReviewsError('Отзыв не найден или уже удалён. Обновите список и повторите.');
  }
}

export async function deleteAdminReview(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('product_reviews')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new AdminReviewsError(toFriendlyMessage(error, 'Не удалось удалить отзыв.'), error);
  }
  if (!data) {
    throw new AdminReviewsError('Отзыв уже удалён или недоступен. Обновите список.');
  }
}
