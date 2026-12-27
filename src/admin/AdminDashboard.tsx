import { useStaff } from './staff/staffContext';
import React, { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Package,
  ShoppingBag,
  Star,
  AlertTriangle,
  Boxes,
  Tag,
  ArrowUpRight,
  Plus,
  MessageCircle,
  Check,
  ImageOff,
  Sparkles,
  Truck,
} from 'lucide-react';
import { navigate } from './navigation';
import { formatOrderAmount } from '../utils/format';
import { describeAdminError } from '../lib/adminErrors';
import { AdminStockSummary, fetchAdminStockSummary } from './products/adminProducts';
import { getPrimaryProductImage } from './products/productImages';
import { AdminDashboardOrder, AdminOrderStats, DailyRevenuePoint, fetchAdminOrderStats } from './adminAnalytics';
import { DELIVERY_LABELS, ORDER_STATUS_LABELS, OrderStatus, updateAdminOrderStatus } from './orders/adminOrders';
import { AdminTotp } from './AdminTotp';
import { AdminShell } from './AdminShell';

interface AdminDashboardProps {
  user: User | null;
}

const SECTIONS = [
  {
    title: 'Товары',
    description: 'Студия каталога, коллекции, фото по цветам и остатки',
    icon: Package,
    path: '/admin/products' as const,
  },
  {
    title: 'Образы',
    description: 'Интерактивные образы «Собери образ» и точки товаров на фото',
    icon: Sparkles,
    path: '/admin/looks' as const,
  },
  {
    title: 'Заказы',
    description: 'Канбан, быстрая смена статусов, WhatsApp и накладные',
    icon: ShoppingBag,
    path: '/admin/orders' as const,
  },
  {
    title: 'Доставка',
    description: 'Порог бесплатной доставки, цены курьера и тарифы по городам',
    icon: Truck,
    path: '/admin/delivery' as const,
  },
  {
    title: 'Промокоды',
    description: 'Процентные и фиксированные скидки, сроки и лимиты',
    icon: Tag,
    path: '/admin/promo-codes' as const,
  },
  {
    title: 'Отзывы',
    description: 'Модерация отзывов и ссылки для покупателей',
    icon: Star,
    path: '/admin/reviews' as const,
  },
];

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: 'bg-[#FFF3D8] text-[#8B6508]',
  confirmed: 'bg-[#EAF3FF] text-[#31689E]',
  packing: 'bg-[#F3ECFF] text-[#7651A8]',
  shipped: 'bg-[#E8F5F0] text-[#317A61]',
  delivered: 'bg-[#E5F6E9] text-[#2F7A43]',
  cancelled: 'bg-[#FCE9E7] text-[#A14D46]',
};

function shortOrderCode(id: string) {
  return `#${id.slice(0, 6).toUpperCase()}`;
}

function whatsAppHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : null;
}

function buildSparkPath(points: DailyRevenuePoint[], width: number, height: number, padY = 6): string {
  if (points.length === 0) return `M 0 ${height - padY} L ${width} ${height - padY}`;
  const max = Math.max(...points.map((p) => p.amount), 0);
  if (max <= 0) return `M 0 ${height - padY} L ${width} ${height - padY}`;

  const usableHeight = height - padY * 2;
  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? width : (idx / (points.length - 1)) * width;
    const y = padY + (1 - p.amount / max) * usableHeight;
    return { x, y };
  });

  return coords
    .map((pt, idx) => (idx === 0 ? `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : `L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`))
    .join(' ');
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ user }) => {
  const staff = useStaff();
  const [stock, setStock] = useState<AdminStockSummary | null>(null);
  const [orderStats, setOrderStats] = useState<AdminOrderStats | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [queueError, setQueueError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    const failures: string[] = [];
    const report = (message: string) => {
      if (cancelled) return;
      failures.push(message);
      setLoadError(failures.join(' '));
    };
    fetchAdminStockSummary()
      .then((summary) => {
        if (!cancelled) setStock(summary);
      })
      .catch((error) => {
        if (!cancelled) setStock(null);
        report(describeAdminError(error, 'Не удалось загрузить сводку по складу.'));
      });
    fetchAdminOrderStats()
      .then((stats) => {
        if (!cancelled) setOrderStats(stats);
      })
      .catch((error) => {
        if (!cancelled) setOrderStats(null);
        report(describeAdminError(error, 'Не удалось загрузить статистику заказов.'));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleQuickConfirm = async (order: AdminDashboardOrder) => {
    if (confirmingId || order.status !== 'pending') return;
    setConfirmingId(order.id);
    setQueueError('');
    try {
      await updateAdminOrderStatus(order.id, 'confirmed', 'pending');
      setOrderStats((current) => {
        if (!current) return current;
        return {
          ...current,
          pendingOrders: Math.max(0, current.pendingOrders - 1),
          recentOrders: current.recentOrders.map((item) =>
            item.id === order.id ? { ...item, status: 'confirmed' } : item,
          ),
        };
      });
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'Не удалось подтвердить заказ.');
    } finally {
      setConfirmingId(null);
    }
  };

  const sparkLine = orderStats ? buildSparkPath(orderStats.dailyRevenue, 108, 42) : '';
  const areaLine = orderStats ? buildSparkPath(orderStats.dailyRevenue, 460, 128, 12) : '';
  const areaFill = areaLine ? `${areaLine} L 460 128 L 0 128 Z` : '';
  const firstDateLabel = orderStats?.dailyRevenue[0]?.label ?? '';
  const midDateLabel = orderStats?.dailyRevenue[7]?.label ?? '';
  const lastDateLabel = orderStats?.dailyRevenue[orderStats.dailyRevenue.length - 1]?.label ?? '';

  return (
    <AdminShell
      activePath="/admin"
      title="Кабинет бутика"
      subtitle="Выручка, живая очередь заказов и контроль остатков в одном окне"
      user={user}
      pendingOrdersCount={orderStats?.pendingOrders}
      headerActions={
        <button
          type="button"
          onClick={() => navigate('/admin/products')}
          className="flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] active:scale-[0.97] transition-all cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Новый товар</span>
        </button>
      }
    >
      {loadError && (
        <div role="alert" className="mb-5 flex items-start justify-between gap-3 rounded-2xl border border-[#E8D1CD] bg-[#FCE9E7] px-4 py-3 text-[#A14D46]">
          <p className="text-xs font-medium leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="shrink-0 text-[11px] font-bold underline cursor-pointer"
          >
            Повторить
          </button>
        </div>
      )}

      {/* Top KPI Strip */}
      {(orderStats || stock) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {orderStats && (
            <>
              <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-4 sm:p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A695D]">
                      Доставлено из заказов этого месяца
                    </p>
                    <p className="text-xl sm:text-2xl font-serif font-normal text-[#4A3A0B] tabular-nums mt-1">
                      {formatOrderAmount(orderStats.revenueThisMonth)} с.
                    </p>
                  </div>
                  <svg width="72" height="34" viewBox="0 0 108 42" className="hidden sm:block shrink-0" aria-hidden="true">
                    <path d={sparkLine} fill="none" stroke="#E2A69B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <p className="text-[11px] text-[#7A695D] tabular-nums">
                  Из оформленных сегодня: {formatOrderAmount(orderStats.revenueToday)} с.
                  {orderStats.deliveredToday != null && <span className="block">Доставлено сегодня по дате выдачи: {formatOrderAmount(orderStats.deliveredToday)} с.</span>}
                </p>
              </div>

              <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-4 sm:p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A695D]">
                    Новые заказы
                  </p>
                  {orderStats.pendingOrders > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF3D8] text-[#8B6508] text-[10px] font-bold">
                      Ожидают
                    </span>
                  )}
                </div>
                <p className="text-2xl sm:text-3xl font-serif font-normal text-[#4A3A0B] tabular-nums">
                  {orderStats.pendingOrders}
                </p>
                <p className="text-[11px] text-[#7A695D] tabular-nums">
                  Всего: {orderStats.totalOrders} · Выдано: {orderStats.completedOrders}
                </p>
              </div>
            </>
          )}

          {stock && (
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-4 sm:p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A695D]">
                  Остатки
                </p>
                {stock.lowStockVariants > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#F8EBE8] text-[#B7766A] text-[10px] font-bold">
                    Мало: {stock.lowStockVariants}
                  </span>
                )}
              </div>
              <p className="text-2xl sm:text-3xl font-serif font-normal text-[#4A3A0B] tabular-nums">
                {stock.totalStockUnits} шт.
              </p>
              <p className="text-[11px] text-[#7A695D] tabular-nums">
                Активных моделей: {stock.activeProducts}
              </p>
            </div>
          )}

          {orderStats && (
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-4 sm:p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7A695D]">
                  Средний чек
                </p>
                <span className="w-6 h-6 rounded-full bg-[#FAF6F0] text-[#C88B80] inline-flex items-center justify-center">
                  <Boxes className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-2xl sm:text-3xl font-serif font-normal text-[#4A3A0B] tabular-nums">
                {formatOrderAmount(orderStats.averageOrderValue)} с.
              </p>
              <p className="text-[11px] text-[#7A695D] tabular-nums">
                Оформлено без отменённых: {formatOrderAmount(orderStats.orderedTotal)} с.
              </p>
            </div>
          )}
        </div>
      )}

      {orderStats?.buyers != null && (
        <details className="mb-5 rounded-3xl border border-[#EBE3D6] bg-white p-5 text-sm text-[#4A3A0B]">
          <summary className="cursor-pointer font-serif text-xl">Покупатели и спрос за всё время</summary>
          <div className="mt-4 grid gap-5 sm:grid-cols-3">
            <div className="space-y-2">
              <p>Повторные покупки · {orderStats.repeatBuyers} из {orderStats.buyers} клиентов</p>
              <p className="text-xs text-[#7A695D]">Учитываются карточки клиентов с двумя и более доставленными заказами.</p>
              <p>Отменено · {orderStats.cancelledOrders} из {orderStats.totalOrders} заказов</p>
            </div>
            {(['sizes','colors'] as const).map(key => (
              <div key={key}>
                <h3 className="mb-2 font-semibold">{key === 'sizes' ? 'Размеры' : 'Цвета'} · доставлено</h3>
                {!orderStats[key]?.length && <p>Пока нет данных</p>}
                {orderStats[key]?.map(row => <div key={row.label} className="flex justify-between gap-2 border-b border-[#EFE7D8] py-1">
                  <span>{row.label}</span><span>{row.units} шт.</span>
                </div>)}
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Amina OS 2-Column Live Workspace: Order Queue + Sales & Low Stock */}
      {(orderStats || stock) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Live Order Queue */}
          <section className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 sm:p-6 shadow-[0_2px_12px_rgba(74,58,11,0.025)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-serif text-xl font-normal text-[#4A3A0B]">Очередь заказов</h2>
                  <p className="text-xs text-[#7A695D] mt-0.5">Свежие заявки и быстрое подтверждение в 1 клик</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/admin/orders')}
                  className="text-xs font-semibold text-[#C88B80] hover:text-[#4A3A0B] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                >
                  <span>Все заказы</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {queueError && (
                <p role="alert" className="mb-3 text-xs font-medium text-[#A14D46] bg-[#FCE9E7] rounded-2xl px-3.5 py-2.5">
                  {queueError}
                </p>
              )}

              {!orderStats || orderStats.recentOrders.length === 0 ? (
                <div className="rounded-[18px] bg-[#FAF6F0] border border-[#EFE7D8] py-10 px-5 text-center space-y-2">
                  <ShoppingBag className="w-8 h-8 mx-auto text-[#C88B80]/70" />
                  <p className="text-sm font-semibold text-[#4A3A0B]">Новых заказов пока нет</p>
                  <p className="text-xs text-[#7A695D]">Как только покупатель оформит заказ, он сразу появится здесь.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {orderStats.recentOrders.slice(0, 4).map((order) => {
                    const waUrl = whatsAppHref(order.phone);
                    return (
                      <div
                        key={order.id}
                        className="rounded-[18px] bg-[#FAF6F0] border border-[#EFE7D8] p-3.5 sm:p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-[#4A3A0B]">{shortOrderCode(order.id)}</span>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLES[order.status] ?? STATUS_STYLES.pending}`}>
                              {ORDER_STATUS_LABELS[order.status] ?? order.status}
                            </span>
                          </div>
                          <span className="text-sm font-bold text-[#4A3A0B] tabular-nums whitespace-nowrap">
                            {formatOrderAmount(order.total_amount)} с.
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#4A3A0B] truncate">{order.full_name || 'Покупатель'}</p>
                            <p className="text-[11px] text-[#7A695D] truncate">
                              {order.city || 'Таджикистан'} · {DELIVERY_LABELS[order.delivery_method] ?? order.delivery_method}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {order.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={confirmingId === order.id}
                              onClick={() => void handleQuickConfirm(order)}
                              className="flex-1 min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] text-[#F7F1E5] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{confirmingId === order.id ? 'Подтверждаем...' : 'Подтвердить'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => navigate('/admin/orders')}
                              className="flex-1 min-h-[38px] px-3.5 py-1.5 rounded-full bg-white border border-[#E6DDD0] hover:border-[#4A3A0B] text-[#4A3A0B] text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              Открыть заказ
                            </button>
                          )}

                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#E8F5F0] border border-[#CBE7DB] text-[#2F7A43] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#DCF0E7] transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right: 14-Day Sales Chart + Low Stock Alerts */}
          <section className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 sm:p-6 shadow-[0_2px_12px_rgba(74,58,11,0.025)] flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="font-serif text-xl font-normal text-[#4A3A0B]">Динамика продаж</h2>
                  <p className="text-xs text-[#7A695D] mt-0.5">Выручка по завершённым заказам за 14 дней по дате оформления</p>
                </div>
                <a href="/admin/orders?tab=sales" className="inline-flex min-h-11 shrink-0 items-center text-xs font-semibold underline">
                  История продаж
                </a>
              </div>

              <div className="rounded-[18px] bg-[#FAF6F0]/70 border border-[#EFE7D8] p-3.5">
                <svg viewBox="0 0 460 132" className="w-full h-28 overflow-visible" role="img" aria-label="График выручки за 14 дней">
                  <defs>
                    <linearGradient id="aminaRevenueArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E2A69B" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="#F7F1E5" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="36" x2="460" y2="36" stroke="#EFE7D8" strokeWidth="1" />
                  <line x1="0" y1="82" x2="460" y2="82" stroke="#EFE7D8" strokeWidth="1" />
                  {areaFill && <path d={areaFill} fill="url(#aminaRevenueArea)" />}
                  {areaLine && (
                    <path
                      d={areaLine}
                      fill="none"
                      stroke="#E2A69B"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#7A695D] mt-1">
                  <span>{firstDateLabel}</span>
                  <span>{midDateLabel}</span>
                  <span className="text-[#4A3A0B]">{lastDateLabel}</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#EFE7D8]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#7A695D] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#C88B80]" />
                  <span>Заканчиваются на складе</span>
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('/admin/products')}
                  className="text-xs font-semibold text-[#C88B80] hover:text-[#4A3A0B] cursor-pointer"
                >
                  Склад →
                </button>
              </div>

              {!stock || stock.lowStockProducts.length === 0 ? (
                <div className="rounded-2xl bg-[#E8F5F0]/70 border border-[#CBE7DB] px-4 py-3 text-xs font-medium text-[#2F7A43]">
                  Все активные модели в достаточном количестве.
                </div>
              ) : (
                <div className="space-y-2">
                  {stock.lowStockProducts.map((item) => {
                    const thumbUrl = getPrimaryProductImage(item);
                    return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate('/admin/products')}
                      className="w-full rounded-2xl bg-[#FAF6F0] hover:bg-[#EFE7D8]/70 border border-[#EFE7D8] px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt=""
                            className="w-9 h-9 rounded-xl object-cover border border-[#EBE3D6] shrink-0"
                            loading="lazy"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-xl bg-white border border-[#EBE3D6] text-[#C88B80] flex items-center justify-center shrink-0">
                            <ImageOff className="w-4 h-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#4A3A0B] truncate">{item.name}</p>
                          <p className="text-[11px] text-[#7A695D]">Остаток: {item.totalStock} шт.</p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          item.totalStock <= 0
                            ? 'bg-[#FCE9E7] text-[#A14D46]'
                            : 'bg-[#FFF3D8] text-[#8B6508]'
                        }`}
                      >
                        {item.totalStock <= 0 ? 'Закончился' : `Мало: ${item.lowStockVariantCount}`}
                      </span>
                    </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Quick Sections Grid */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C88B80] mb-3.5">
          Разделы управления
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SECTIONS.map(({ title, description, icon: Icon, path }) => (
            <div
              key={title}
              onClick={() => navigate(path)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate(path);
                }
              }}
              className="group bg-white rounded-[22px] border border-[#EBE3D6] p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] hover:shadow-[0_14px_28px_rgba(74,58,11,0.07)] hover:border-[#E2A69B]/70 hover:-translate-y-0.5 active:scale-[0.985] transition-all cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-full bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#7A695D]/50 group-hover:text-[#4A3A0B] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </div>
                <h3 className="text-base font-serif font-normal text-[#4A3A0B] mb-1">{title}</h3>
                <p className="text-xs text-[#7A695D] leading-relaxed">{description}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-[#F2E9DB]">
                <span className="text-[11px] font-semibold text-[#4A3A0B] group-hover:text-[#C88B80] transition-colors">
                  Перейти →
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
      {staff?.role === 'owner' && <div className="mt-6">
        {user?.factors?.some(({ status, factor_type }) => status === 'verified' && factor_type === 'totp')
          ? <p className="text-sm text-[#4A3A0B]">Двухэтапный вход подключён.</p>
          : <AdminTotp />}
      </div>}
    </AdminShell>
  );
};
