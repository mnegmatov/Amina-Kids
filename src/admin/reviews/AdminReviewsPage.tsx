import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, Star, Check, X, Trash2, MessageSquare } from 'lucide-react';
import { motion } from 'motion/react';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { AdminShell } from '../AdminShell';
import {
  AdminReview,
  ReviewStatus,
  fetchAdminReviews,
  setReviewStatus,
  deleteAdminReview,
  AdminReviewsError,
} from './adminReviews';

const STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: 'На модерации',
  approved: 'Одобрен',
  rejected: 'Отклонён',
};

const STATUS_STYLES: Record<ReviewStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-green-50 text-green-700',
  rejected: 'bg-red-50 text-red-600',
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

interface AdminReviewsPageProps {
  user?: User | null;
}

export const AdminReviewsPage: React.FC<AdminReviewsPageProps> = ({ user }) => {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | ReviewStatus>('pending');
  const [successMessage, setSuccessMessage] = useState('');
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const actioningRef = useRef(false);
  const deletingRef = useRef(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReviews(await fetchAdminReviews());
    } catch (err) {
      console.error('Failed to load reviews:', err);
      setError(err instanceof AdminReviewsError ? err.message : 'Не удалось загрузить отзывы.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  const handleSetStatus = async (review: AdminReview, status: ReviewStatus) => {
    if (actioningRef.current || deletingRef.current) return;
    actioningRef.current = true;
    setActioningId(review.id);
    try {
      await setReviewStatus(review.id, status);
      setSuccessMessage(status === 'approved' ? 'Отзыв опубликован.' : 'Отзыв отклонён.');
      loadReviews();
    } catch (err) {
      console.error('Failed to update review status:', err);
      setError(err instanceof AdminReviewsError ? err.message : 'Не удалось изменить статус отзыва.');
    } finally {
      actioningRef.current = false;
      setActioningId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteId || deletingRef.current || actioningRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await deleteAdminReview(pendingDeleteId);
      setPendingDeleteId(null);
      setSuccessMessage('Отзыв удалён.');
      loadReviews();
    } catch (err) {
      console.error('Failed to delete review:', err);
      setError(err instanceof AdminReviewsError ? err.message : 'Не удалось удалить отзыв.');
      setPendingDeleteId(null);
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  useBodyScrollLock(pendingDeleteId !== null);
  useFocusTrap(pendingDeleteId !== null, deleteDialogRef, () => {
    if (!deleting) setPendingDeleteId(null);
  });

  useEffect(() => {
    if (!pendingDeleteId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setPendingDeleteId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteId, deleting]);

  const visibleReviews = filter === 'all' ? reviews : reviews.filter((r) => r.status === filter);
  const pendingCount = reviews.filter((r) => r.status === 'pending').length;

  const FILTERS: { id: 'all' | ReviewStatus; label: string }[] = [
    { id: 'pending', label: `На модерации${pendingCount > 0 ? ` (${pendingCount})` : ''}` },
    { id: 'approved', label: 'Одобренные' },
    { id: 'rejected', label: 'Отклонённые' },
    { id: 'all', label: 'Все' },
  ];

  return (
    <AdminShell
      activePath="/admin/reviews"
      title="Отзывы"
      subtitle={loading ? 'Загружаем отзывы...' : `Всего отзывов: ${reviews.length}`}
      user={user}
    >
      <div>
        {successMessage && (
          <div className="mb-5 flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <p className="text-xs font-medium">{successMessage}</p>
          </div>
        )}

        <div className="mb-5">
          <div className="inline-flex items-center gap-1 p-1 bg-[#F2E9DB]/90 rounded-full border border-[#E6DDD0] overflow-x-auto max-w-full no-scrollbar">
            {FILTERS.map((f) => {
              const isActive = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`relative px-4 py-2 min-h-[38px] whitespace-nowrap rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                    isActive ? 'text-[#F7F1E5]' : 'text-[#4A3A0B]/75 hover:text-[#4A3A0B]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="admin-reviews-filter-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#4A3A0B] rounded-full shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{f.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="mb-5 flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-600">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="text-xs font-medium leading-relaxed">{error}</p>
            </div>
            <button
              onClick={loadReviews}
              className="shrink-0 text-[11px] font-bold text-red-600 hover:text-red-700 underline cursor-pointer"
            >
              Повторить
            </button>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-[#E8E0D5] p-10 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-[#E2A69B] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : visibleReviews.length === 0 ? (
          error ? null : (
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-10 flex flex-col items-center text-center gap-2 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <MessageSquare className="w-8 h-8 text-[#C88B80]" />
              <p className="font-serif text-base font-normal text-[#4A3A0B]">Отзывов нет</p>
            </div>
          )
        ) : (
          <div className="space-y-3.5">
            {visibleReviews.map((review) => (
              <div key={review.id} className="bg-white rounded-[22px] border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.025)] p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#4A3A0B]">{review.author}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${STATUS_STYLES[review.status]}`}
                      >
                        {STATUS_LABELS[review.status]}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#7A695D] mt-0.5">
                      Товар: <span className="font-mono text-[#4A3A0B] font-medium">{review.product_id}</span> · {formatDate(review.created_at)}
                    </p>
                    <div className="flex items-center gap-0.5 text-[#E2A69B] mt-1.5" aria-label={`Оценка ${review.rating} из 5`}>
                      {[...Array(review.rating)].map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                    <p className="text-xs text-[#4A3A0B] mt-2.5 max-w-2xl leading-relaxed bg-[#FAF6F0]/70 sm:bg-transparent p-3 sm:p-0 rounded-2xl sm:rounded-none">
                      {review.comment || 'Оценка без комментария'}
                    </p>
                  </div>

                  <div className="flex items-center justify-end sm:justify-start gap-2 pt-2 sm:pt-0 border-t border-[#F0E9E1] sm:border-0 shrink-0">
                    {review.status !== 'approved' && (
                      <button
                        onClick={() => handleSetStatus(review, 'approved')}
                        disabled={actioningId !== null || deleting}
                        className="flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-full bg-[#E8F5F0] text-[#2F7A43] text-xs font-semibold hover:bg-[#DCF0E7] transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer border border-[#CBE7DB]"
                      >
                        <Check className="w-3.5 h-3.5" /> <span>Одобрить</span>
                      </button>
                    )}
                    {review.status !== 'rejected' && (
                      <button
                        onClick={() => handleSetStatus(review, 'rejected')}
                        disabled={actioningId !== null || deleting}
                        className="flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-full bg-[#FCE9E7] text-[#A14D46] text-xs font-semibold hover:bg-[#F7D7D4] transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer border border-[#E8D1CD]"
                      >
                        <X className="w-3.5 h-3.5" /> <span>Отклонить</span>
                      </button>
                    )}
                    <button
                      disabled={actioningId !== null || deleting}
                      onClick={() => setPendingDeleteId(review.id)}
                      className="min-h-[40px] min-w-[40px] p-2 text-[#7A695D] hover:text-[#A14D46] hover:bg-[#FCE9E7] rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0"
                      title="Удалить"
                      aria-label="Удалить отзыв"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-safe"
          role="presentation"
        >
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => (deleting ? null : setPendingDeleteId(null))}
            role="presentation"
          />
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-review-dialog-title"
            className="relative w-full max-w-sm bg-white rounded-[24px] shadow-2xl p-6 border border-[#EBE3D6]"
          >
            <h3 id="delete-review-dialog-title" className="font-serif text-lg font-normal text-[#4A3A0B] mb-2">Удалить отзыв?</h3>
            <p className="text-xs text-[#7A695D] leading-relaxed mb-5">Действие необратимо.</p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                disabled={deleting}
                className="min-h-[42px] px-4 py-2 border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] rounded-full hover:bg-[#FAF6F0] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="min-h-[42px] px-5 py-2 bg-[#A14D46] text-white text-xs font-semibold rounded-full hover:bg-[#8B3E38] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Удаляем...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
};
