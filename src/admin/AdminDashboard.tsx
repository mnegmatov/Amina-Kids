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
  TrendingUp,
} from 'lucide-react';
import { navigate } from './navigation';
import { formatPrice } from '../utils/format';
import { AdminStockSummary, fetchAdminStockSummary } from './products/adminProducts';
import { AdminOrderStats, fetchAdminOrderStats } from './adminAnalytics';
import { AdminShell } from './AdminShell';

interface AdminDashboardProps {
  user: User | null;
}

const SECTIONS = [
  {
    title: 'Товары',
    description: 'Каталог моделей, цены, размеры, цвета и остатки на складе',
    icon: Package,
    path: '/admin/products' as const,
  },
  {
    title: 'Заказы',
    description: 'Обработка заявок, статусы доставки и накладные для курьеров',
    icon: ShoppingBag,
    path: '/admin/orders' as const,
  },
  {
    title: 'Промокоды',
    description: 'Процентные и фиксированные скидки, сроки действия и лимиты',
    icon: Tag,
    path: '/admin/promo-codes' as const,
  },
  {
    title: 'Отзывы',
    description: 'Модерация отзывов покупателей о качестве моделей',
    icon: Star,
    path: '/admin/reviews' as const,
  },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ user }) => {
  const [stock, setStock] = useState<AdminStockSummary | null>(null);
  const [orderStats, setOrderStats] = useState<AdminOrderStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAdminStockSummary()
      .then((summary) => {
        if (!cancelled) setStock(summary);
      })
      .catch(() => {
        if (!cancelled) setStock(null);
      });
    fetchAdminOrderStats()
      .then((stats) => {
        if (!cancelled) setOrderStats(stats);
      })
      .catch(() => {
        if (!cancelled) setOrderStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AdminShell
      activePath="/admin"
      title="Обзор магазина"
      subtitle="Сводка по заказам, выручке и состоянию склада"
      user={user}
    >
      {/* Orders & Revenue KPIs */}
      {orderStats && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A695D] mb-1.5">
                Заказов всего
              </p>
              <p className="text-2xl sm:text-3xl font-serif font-normal text-[#4A3A0B] tabular-nums">
                {orderStats.totalOrders}
              </p>
            </div>
            <div className="bg-white rounded-[22px] border border-amber-200/70 p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 mb-1.5">
                Новые
              </p>
              <p className="text-2xl sm:text-3xl font-serif font-normal text-amber-800 tabular-nums">
                {orderStats.pendingOrders}
              </p>
            </div>
            <div className="bg-white rounded-[22px] border border-emerald-200/70 p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mb-1.5">
                Доставлено
              </p>
              <p className="text-2xl sm:text-3xl font-serif font-normal text-emerald-800 tabular-nums">
                {orderStats.completedOrders}
              </p>
            </div>
            <div className="bg-white rounded-[22px] border border-rose-200/70 p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 mb-1.5">
                Отменено
              </p>
              <p className="text-2xl sm:text-3xl font-serif font-normal text-rose-800 tabular-nums">
                {orderStats.cancelledOrders}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-5 flex items-center justify-between shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A695D] mb-1">
                  Выручка сегодня
                </p>
                <p className="text-xl font-bold text-[#4A3A0B] tabular-nums">
                  {formatPrice(orderStats.revenueToday)} с.
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-5 flex items-center justify-between shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A695D] mb-1">
                  Выручка за месяц
                </p>
                <p className="text-xl font-bold text-[#4A3A0B] tabular-nums">
                  {formatPrice(orderStats.revenueThisMonth)} с.
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-[#F8EBE8] text-[#C88B80] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-5 flex items-center justify-between shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A695D] mb-1">
                  Выручка всего
                </p>
                <p className="text-xl font-bold text-[#4A3A0B] tabular-nums">
                  {formatPrice(orderStats.revenue)} с.
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-[#EFE7D8] text-[#4A3A0B] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stock Health Strip */}
      {stock && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A695D] mb-1">
              Моделей в базе
            </p>
            <p className="text-2xl font-serif font-normal text-[#4A3A0B] tabular-nums">
              {stock.totalProducts}
            </p>
          </div>
          <div className="bg-white rounded-[22px] border border-[#EBE3D6] p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A695D] mb-1 flex items-center gap-1.5">
              <Boxes className="w-3.5 h-3.5 text-[#C88B80]" /> Всего единиц
            </p>
            <p className="text-2xl font-serif font-normal text-[#4A3A0B] tabular-nums">
              {stock.totalStockUnits}
            </p>
          </div>
          <div
            className={`bg-white rounded-[22px] border p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] ${
              stock.lowStockVariants > 0 ? 'border-amber-200' : 'border-[#EBE3D6]'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 mb-1">
              Мало (1–3 шт.)
            </p>
            <p className="text-2xl font-serif font-normal text-amber-800 tabular-nums">
              {stock.lowStockVariants}
            </p>
          </div>
          <div
            className={`bg-white rounded-[22px] border p-5 shadow-[0_2px_10px_rgba(74,58,11,0.025)] ${
              stock.productsOutOfStock > 0 ? 'border-rose-200' : 'border-[#EBE3D6]'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 mb-1 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Нет в наличии
            </p>
            <p className="text-2xl font-serif font-normal text-rose-800 tabular-nums">
              {stock.productsOutOfStock}
            </p>
          </div>
        </div>
      )}

      {/* Quick Sections Grid */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C88B80] mb-3.5">
          Разделы управления
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
    </AdminShell>
  );
};
