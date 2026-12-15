import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ArrowLeft, Plus, Pencil, Trash2, AlertCircle, CheckCircle2, Tag } from 'lucide-react';
import { useBodyScrollLock } from '../../utils/useBodyScrollLock';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { AdminShell } from '../AdminShell';
import {
  AdminPromoCode,
  AdminPromoCodeInput,
  fetchAdminPromoCodes,
  createAdminPromoCode,
  updateAdminPromoCode,
  setAdminPromoCodeActive,
  deleteAdminPromoCode,
  AdminPromoCodesError,
} from './adminPromoCodes';
import { formatPromoDateInput } from '../../lib/promoCodes';
import { formatOrderAmount } from '../../utils/format';

function emptyForm(): AdminPromoCodeInput {
  return {
    code: '',
    discount_type: 'percentage',
    discount_value: '10',
    minimum_subtotal: '',
    assigned_phone: '',
    is_active: true,
    expires_at: null,
    usage_limit: null,
  };
}

function formatDiscount(promo: AdminPromoCode) {
  return promo.fixed_amount === null
    ? `${formatOrderAmount(promo.discount_percentage ?? 0)}%`
    : `${formatOrderAmount(promo.fixed_amount)} сомони`;
}

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    new Date(value)
  );
}

type View = { mode: 'list' } | { mode: 'create' } | { mode: 'edit'; promo: AdminPromoCode };

interface AdminPromoCodesPageProps {
  user?: User | null;
}

export const AdminPromoCodesPage: React.FC<AdminPromoCodesPageProps> = ({ user }) => {
  const [promoCodes, setPromoCodes] = useState<AdminPromoCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>({ mode: 'list' });
  const [successMessage, setSuccessMessage] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const deletingRef = useRef(false);
  const togglingRef = useRef(false);
  const deleteDialogRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState<AdminPromoCodeInput>(emptyForm());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadPromoCodes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPromoCodes(await fetchAdminPromoCodes());
    } catch (err) {
      console.error('Failed to load promo codes:', err);
      setError(err instanceof AdminPromoCodesError ? err.message : 'Не удалось загрузить промокоды.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPromoCodes();
  }, [loadPromoCodes]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  const openCreate = () => {
    setForm(emptyForm());
    setFormError('');
    setView({ mode: 'create' });
  };

  const openEdit = (promo: AdminPromoCode) => {
    setForm({
      code: promo.code,
      discount_type: promo.fixed_amount === null ? 'percentage' : 'fixed',
      discount_value: String(promo.fixed_amount ?? promo.discount_percentage),
      minimum_subtotal: promo.minimum_subtotal ? String(promo.minimum_subtotal) : '',
      assigned_phone: promo.assigned_phone ?? '',
      is_active: promo.is_active,
      expires_at: formatPromoDateInput(promo.expires_at) || null,
      usage_limit: promo.usage_limit,
    });
    setFormError('');
    setView({ mode: 'edit', promo });
  };

  const backToList = () => {
    setFormError('');
    setView({ mode: 'list' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || deletingRef.current) return;

    const trimmedCode = form.code.trim();
    if (!trimmedCode || trimmedCode.length > 64) {
      setFormError('Укажите код длиной до 64 символов.');
      return;
    }
    const discount = Number(form.discount_value);
    const fixed = form.discount_type === 'fixed';
    if (!Number.isFinite(discount) || discount <= 0 || discount > (fixed ? 9999999999.99 : 100)) {
      setFormError(fixed ? 'Укажите допустимую сумму скидки в сомони.' : 'Процент скидки должен быть больше 0 и не выше 100.');
      return;
    }
    if (form.minimum_subtotal && !/^\d+(\.\d{1,2})?$/.test(form.minimum_subtotal)) {
      setFormError('Укажите минимальную сумму с точностью до двух знаков после запятой.');
      return;
    }
    const assignedPhone = form.assigned_phone.trim();
    if (assignedPhone && (!/^[0-9+(). -]+$/.test(assignedPhone) || !/^\d{7,15}$/.test(assignedPhone.replace(/\D/g, '')))) {
      setFormError('Укажите телефон получателя промокода (от 7 до 15 цифр).');
      return;
    }
    if (form.usage_limit != null && (!Number.isInteger(form.usage_limit) || form.usage_limit <= 0)) {
      setFormError('Лимит использований должен быть положительным числом или пустым.');
      return;
    }

    setFormError('');
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (view.mode === 'edit') {
        await updateAdminPromoCode(view.promo, form);
      } else {
        await createAdminPromoCode(form);
      }
      setView({ mode: 'list' });
      setSuccessMessage(view.mode === 'edit' ? 'Промокод обновлён.' : 'Промокод создан.');
      loadPromoCodes();
    } catch (err) {
      console.error('Failed to save promo code:', err);
      setFormError(err instanceof AdminPromoCodesError ? err.message : 'Не удалось сохранить промокод.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (promo: AdminPromoCode) => {
    if (togglingRef.current || deletingRef.current || submittingRef.current) return;
    togglingRef.current = true;
    setTogglingId(promo.id);
    try {
      await setAdminPromoCodeActive(promo.id, !promo.is_active);
      loadPromoCodes();
    } catch (err) {
      console.error('Failed to toggle promo code:', err);
      setError(err instanceof AdminPromoCodesError ? err.message : 'Не удалось изменить статус промокода.');
    } finally {
      togglingRef.current = false;
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteId || deletingRef.current || togglingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await deleteAdminPromoCode(pendingDeleteId);
      setPendingDeleteId(null);
      setSuccessMessage('Промокод удалён.');
      loadPromoCodes();
    } catch (err) {
      console.error('Failed to delete promo code:', err);
      setError(err instanceof AdminPromoCodesError ? err.message : 'Не удалось удалить промокод.');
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

  const inputClass =
    'w-full px-4 py-2.5 min-h-[44px] rounded-2xl border border-[#E6DDD0] bg-[#FAF6F0]/60 text-sm text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] focus:bg-white transition-colors';
  const labelClass = 'block text-[11px] font-bold text-[#7A695D] uppercase tracking-wide mb-1.5';

  const headerActions =
    view.mode === 'list' ? (
      <button
        onClick={openCreate}
        className="flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] active:scale-[0.97] transition-all cursor-pointer shadow-xs"
      >
        <Plus className="w-4 h-4" />
        <span>Добавить промокод</span>
      </button>
    ) : (
      <button
        onClick={backToList}
        className="flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-white border border-[#E6DDD0] text-xs font-medium text-[#4A3A0B] rounded-full hover:bg-[#FAF6F0] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>К списку промокодов</span>
      </button>
    );

  return (
    <AdminShell
      activePath="/admin/promo-codes"
      title="Промокоды"
      subtitle={
        view.mode === 'list'
          ? loading
            ? 'Загрузка...'
            : `Всего промокодов: ${promoCodes.length}`
          : view.mode === 'create'
            ? 'Создание нового промокода'
            : 'Редактирование промокода'
      }
      user={user}
      headerActions={headerActions}
    >
      <div>
        {successMessage && (
          <div className="mb-5 flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <p className="text-xs font-medium">{successMessage}</p>
          </div>
        )}

        {(view.mode === 'create' || view.mode === 'edit') && (
          <form onSubmit={handleSubmit} className="bg-white rounded-[26px] border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.025)] p-5 sm:p-6 space-y-5 max-w-xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <label htmlFor="promo-code" className={labelClass}>Код</label>
                <input
                  id="promo-code"
                  type="text"
                  maxLength={64}
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="SUMMER15"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="promo-discount-type" className={labelClass}>Тип скидки</label>
                <select
                  id="promo-discount-type"
                  value={form.discount_type}
                  onChange={(e) => setForm({ ...form, discount_type: e.target.value === 'fixed' ? 'fixed' : 'percentage', discount_value: '' })}
                  className={inputClass}
                >
                  <option value="percentage">Процентная</option>
                  <option value="fixed">Фиксированная</option>
                </select>
              </div>
              <div>
                <label htmlFor="promo-discount-value" className={labelClass}>Скидка, {form.discount_type === 'fixed' ? 'сомони' : '%'}</label>
                <input
                  id="promo-discount-value"
                  type="number"
                  min={form.discount_type === 'fixed' ? '0.01' : '0'}
                  max={form.discount_type === 'fixed' ? '9999999999.99' : '100'}
                  step={form.discount_type === 'fixed' ? '0.01' : 'any'}
                  value={form.discount_value}
                  onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="promo-minimum" className={labelClass}>Минимальная сумма товаров, сомони</label>
                <input
                  id="promo-minimum"
                  type="number"
                  min="0"
                  max="9999999999.99"
                  step="0.01"
                  value={form.minimum_subtotal}
                  onChange={(e) => setForm({ ...form, minimum_subtotal: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="promo-phone" className={labelClass}>Телефон для индивидуального кода</label>
                <input
                  id="promo-phone"
                  type="tel"
                  maxLength={48}
                  value={form.assigned_phone}
                  onChange={(e) => setForm({ ...form, assigned_phone: e.target.value })}
                  placeholder="Для всех покупателей"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="promo-expiry" className={labelClass}>Действует до (необязательно)</label>
                <input
                  id="promo-expiry"
                  type="date"
                  value={form.expires_at ?? ''}
                  onChange={(e) => setForm({ ...form, expires_at: e.target.value || null })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="promo-limit" className={labelClass}>Лимит использований (необязательно)</label>
                <input
                  id="promo-limit"
                  type="number"
                  min="1"
                  value={form.usage_limit ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, usage_limit: e.target.value ? parseInt(e.target.value, 10) : null })
                  }
                  placeholder="Без ограничений"
                  className={inputClass}
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#4A3A0B] cursor-pointer w-fit min-h-[44px] py-1">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="w-4 h-4 accent-[#4A3A0B] cursor-pointer"
              />
              <span className="font-medium">Активен</span>
            </label>

            {formError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-[11px] font-medium leading-relaxed">{formError}</p>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-[#E8E0D5]">
              <button
                type="button"
                onClick={backToList}
                disabled={submitting}
                className="min-h-[44px] px-5 py-2.5 border border-[#E6DDD0] text-xs font-semibold text-[#7A695D] rounded-full hover:bg-[#FAF6F0] hover:text-[#4A3A0B] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-6 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer shadow-xs"
              >
                {submitting ? 'Сохраняем...' : view.mode === 'edit' ? 'Сохранить изменения' : 'Создать промокод'}
              </button>
            </div>
          </form>
        )}

        {view.mode === 'list' && (
          <>

            {error && (
              <div className="mb-5 flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-600">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium leading-relaxed">{error}</p>
                </div>
                <button
                  onClick={loadPromoCodes}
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
            ) : promoCodes.length === 0 ? (
              error ? null : (
                <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-10 flex flex-col items-center text-center gap-2 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
                  <Tag className="w-8 h-8 text-[#C88B80]" />
                  <p className="font-serif text-base font-normal text-[#4A3A0B]">Промокодов пока нет</p>
                  <p className="text-xs text-[#7A695D]">Нажмите «Добавить промокод», чтобы создать первый.</p>
                </div>
              )
            ) : (
              <>
                {/* Mobile Cards List (< md) */}
                <div className="md:hidden space-y-3">
                  {promoCodes.map((p) => (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl border border-[#E8E0D5] shadow-xs p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Tag className="w-4 h-4 text-[#E2A69B]" />
                          <span className="text-sm font-bold font-mono text-[#33261D] break-all">{p.code}</span>
                        </div>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F8EBE8] text-[#A14D46]">
                          -{formatDiscount(p)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-[#F0E9E1]">
                        {p.assigned_phone && <span className="text-[#7A695D]">Индивидуальный</span>}
                        {p.minimum_subtotal > 0 && <span className="text-[#7A695D]">От {formatOrderAmount(p.minimum_subtotal)} сомони</span>}
                        <div>
                          <span className="text-[11px] text-[#8A786A] block">Действует до:</span>
                          <span className="text-[#33261D] font-medium">{formatDate(p.expires_at)}</span>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#8A786A] block">Использовано:</span>
                          <span className="text-[#33261D] font-medium">
                            {p.usage_count}
                            {p.usage_limit != null ? ` / ${p.usage_limit}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#F0E9E1] flex items-center justify-between gap-2">
                        <button
                          onClick={() => handleToggleActive(p)}
                          disabled={togglingId !== null || deleting}
                          className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-[11px] font-bold uppercase transition-colors flex items-center justify-center cursor-pointer disabled:opacity-50 ${
                            p.is_active
                              ? 'bg-[#E8F5F0] text-[#2F7A43] hover:bg-[#DCF0E7] border border-[#CBE7DB]'
                              : 'bg-[#FCE9E7] text-[#A14D46] hover:bg-[#F7D7D4] border border-[#E8D1CD]'
                          }`}
                          title="Нажмите, чтобы изменить статус"
                        >
                          {togglingId === p.id ? 'Обновляем...' : p.is_active ? 'Активен' : 'Отключён'}
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEdit(p)}
                            className="min-h-[40px] min-w-[40px] p-2 text-[#7A695D] hover:text-[#4A3A0B] hover:bg-[#FAF6F0] rounded-full transition-colors flex items-center justify-center cursor-pointer"
                            title="Редактировать"
                            aria-label="Редактировать промокод"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setPendingDeleteId(p.id)}
                            className="min-h-[40px] min-w-[40px] p-2 text-[#7A695D] hover:text-[#A14D46] hover:bg-[#FCE9E7] rounded-full transition-colors flex items-center justify-center cursor-pointer"
                            title="Удалить"
                            aria-label="Удалить промокод"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table View (>= md) */}
                <div className="hidden md:block bg-white rounded-[22px] border border-[#EBE3D6] shadow-[0_2px_10px_rgba(74,58,11,0.025)] overflow-hidden overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="border-b border-[#E8E0D5] bg-[#FAF6F0]">
                        <th className="px-4 py-3 text-[10px] font-bold text-[#7A695D] uppercase tracking-wide">Код</th>
                        <th className="px-4 py-3 text-[10px] font-bold text-[#7A695D] uppercase tracking-wide">Скидка</th>
                        <th className="px-4 py-3 text-[10px] font-bold text-[#7A695D] uppercase tracking-wide">Действует до</th>
                        <th className="px-4 py-3 text-[10px] font-bold text-[#7A695D] uppercase tracking-wide">Использовано</th>
                        <th className="px-4 py-3 text-[10px] font-bold text-[#7A695D] uppercase tracking-wide">Статус</th>
                        <th className="px-4 py-3 text-[10px] font-bold text-[#7A695D] uppercase tracking-wide text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody>
                      {promoCodes.map((p) => (
                        <tr key={p.id} className="border-b border-[#E8E0D5] last:border-0 hover:bg-[#FAF6F0]/50">
                          <td className="px-4 py-3 text-sm font-bold text-[#33261D]">{p.code}</td>
                          <td className="px-4 py-3 text-xs text-[#33261D]">
                            -{formatDiscount(p)}
                            {p.assigned_phone && <span className="block text-[#7A695D]">Индивидуальный</span>}
                            {p.minimum_subtotal > 0 && <span className="block text-[#7A695D]">От {formatOrderAmount(p.minimum_subtotal)} сомони</span>}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#7A695D]">{formatDate(p.expires_at)}</td>
                          <td className="px-4 py-3 text-xs text-[#7A695D]">
                            {p.usage_count}
                            {p.usage_limit != null ? ` / ${p.usage_limit}` : ''}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleToggleActive(p)}
                              disabled={togglingId !== null || deleting}
                              className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full transition-colors disabled:opacity-50 cursor-pointer ${
                                p.is_active ? 'bg-green-50 text-green-700 hover:bg-green-100' : 'bg-red-50 text-red-600 hover:bg-red-100'
                              }`}
                              title="Нажмите, чтобы изменить статус"
                            >
                              {p.is_active ? 'Активен' : 'Отключён'}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEdit(p)}
                                className="p-2 text-[#7A695D] hover:text-[#E2A69B] transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                                title="Редактировать"
                                aria-label="Редактировать"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setPendingDeleteId(p.id)}
                                className="p-2 text-[#7A695D] hover:text-red-500 transition-colors cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                                title="Удалить"
                                aria-label="Удалить"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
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
            aria-labelledby="delete-promo-dialog-title"
            className="relative w-full max-w-sm bg-white rounded-[24px] shadow-2xl p-6 border border-[#EBE3D6]"
          >
            <h3 id="delete-promo-dialog-title" className="font-serif text-lg font-normal text-[#4A3A0B] mb-2">Удалить промокод?</h3>
            <p className="text-xs text-[#7A695D] leading-relaxed mb-5">
              Действие необратимо. Уже оформленные заказы с этим промокодом не изменятся.
            </p>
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
