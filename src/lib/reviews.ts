import { supabase } from './supabase';
import { ProductReview } from '../types';

interface SupabaseReviewRow {
  id: string;
  author: string;
  rating: number;
  review_date: string;
  comment: string;
  purchase_verified?: boolean;
}

function formatReviewDate(isoDate: string): string {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }).format(
    new Date(isoDate)
  );
}

/**
 * Fetches only `approved` reviews for a product — enforced by RLS
 * (`status = 'approved'` in the SELECT policy), not by this filter, so
 * there's no way for a client bug here to leak pending/rejected reviews.
 * See supabase-product-reviews-migration.sql.
 */
export async function fetchApprovedReviews(productId: string): Promise<ProductReview[]> {
  const { data, error } = await supabase
    .from('product_reviews')
    .select('id, author, rating, review_date, comment, purchase_verified')
    .eq('product_id', productId)
    .eq('status', 'approved')
    .order('review_date', { ascending: false });

  if (error) throw error;

  return ((data ?? []) as SupabaseReviewRow[]).map((row) => ({
    id: row.id,
    author: row.author,
    rating: row.rating,
    date: formatReviewDate(row.review_date),
    comment: row.comment,
    verified: row.purchase_verified === true,
  }));
}


export interface ReviewInviteProduct {
  product_id: string;
  product_name: string;
}

export async function fetchReviewInviteProducts(token: string): Promise<ReviewInviteProduct[]> {
  const { data, error } = await supabase.rpc('get_review_invite_products', { p_token: token });
  if (error) throw error;
  return data ?? [];
}

export async function submitPurchaseReview(token: string, productId: string, author: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('submit_purchase_review', {
    p_token: token, p_product_id: productId, p_author: author, p_rating: rating, p_comment: comment,
  });
  if (error) throw error;
}

export async function issueReviewInvite(orderId: string): Promise<string> {
  const { data, error } = await supabase.rpc('issue_review_invite', { p_order_id: orderId });
  if (error) throw error;
  return new URL('/review#' + data, window.location.origin).href;
}
