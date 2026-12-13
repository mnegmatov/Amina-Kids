import React from 'react';
import type { User } from '@supabase/supabase-js';
import { motion } from 'motion/react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Tag,
  Star,
  LogOut,
  ExternalLink,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { navigate } from './navigation';

export type AdminPath =
  | '/admin'
  | '/admin/products'
  | '/admin/orders'
  | '/admin/promo-codes'
  | '/admin/reviews';

interface AdminShellProps {
  activePath: AdminPath;
  title: string;
  subtitle?: string;
  user?: User | null;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS: { path: AdminPath; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { path: '/admin', label: 'Обзор', icon: LayoutDashboard },
  { path: '/admin/products', label: 'Товары', icon: Package },
  { path: '/admin/orders', label: 'Заказы', icon: ShoppingBag },
  { path: '/admin/promo-codes', label: 'Промокоды', icon: Tag },
  { path: '/admin/reviews', label: 'Отзывы', icon: Star },
];

export const AdminShell: React.FC<AdminShellProps> = ({
  activePath,
  title,
  subtitle,
  user,
  headerActions,
  children,
}) => {
  return (
    <div className="min-h-screen bg-[#F7F1E5] text-[#4A3A0B] flex flex-col lg:flex-row">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen bg-[#FAF6F0] border-r border-[#E6DDD0] px-4 py-6 justify-between">
        <div className="space-y-8">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="flex items-center gap-2.5 px-2 text-left cursor-pointer group"
          >
            <img
              src="/logo-bear.png"
              alt="Amina Kids"
              className="w-8 h-8 object-contain shrink-0 transition-transform group-hover:scale-105"
              width={32}
              height={32}
            />
            <div>
              <span className="font-serif text-base tracking-[0.06em] uppercase text-[#4A3A0B] block leading-none">
                Amina Kids
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C88B80] block mt-1">
                Управление бутиком
              </span>
            </div>
          </button>

          {/* Navigation */}
          <nav className="space-y-1" aria-label="Разделы админки">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePath === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`relative w-full min-h-[42px] px-3.5 py-2.5 rounded-full text-xs font-medium flex items-center gap-3 transition-colors cursor-pointer active:scale-[0.98] ${
                    isActive
                      ? 'text-[#F7F1E5]'
                      : 'text-[#4A3A0B]/75 hover:text-[#4A3A0B] hover:bg-[#EFE7D8]/70'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="admin-sidebar-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#4A3A0B] rounded-full shadow-xs"
                    />
                  )}
                  <Icon className="w-4 h-4 relative z-10 shrink-0" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Storefront Link & Account */}
        <div className="space-y-3 pt-4 border-t border-[#E6DDD0]">
          <a
            href="/"
            className="w-full min-h-[40px] px-3.5 py-2 rounded-full bg-white border border-[#E6DDD0] text-xs font-medium text-[#4A3A0B] hover:border-[#4A3A0B] transition-colors flex items-center justify-between"
          >
            <span>Открыть магазин</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#7A695D]" />
          </a>

          <div className="px-2 space-y-2">
            {user?.email && (
              <p className="text-[11px] text-[#7A695D] truncate" title={user.email}>
                {user.email}
              </p>
            )}
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="w-full min-h-[38px] px-3.5 py-2 rounded-full border border-[#E6DDD0] bg-white/70 hover:bg-white text-[#7A695D] hover:text-[#4A3A0B] text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Выйти</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header & Capsule Nav */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#FAF6F0]/95 backdrop-blur-md border-b border-[#E6DDD0]">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <img src="/logo-bear.png" alt="Amina Kids" className="w-7 h-7 object-contain" width={28} height={28} />
            <span className="font-serif text-base tracking-[0.06em] uppercase text-[#4A3A0B]">
              Amina Kids
            </span>
          </button>

          <div className="flex items-center gap-2">
            <a
              href="/"
              className="min-h-[36px] px-3 rounded-full bg-white border border-[#E6DDD0] text-[11px] font-medium text-[#4A3A0B] inline-flex items-center gap-1"
            >
              <span>Сайт</span>
              <ExternalLink className="w-3 h-3 text-[#7A695D]" />
            </a>
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="min-h-[36px] px-3 rounded-full border border-[#E6DDD0] bg-white text-[11px] font-medium text-[#7A695D] hover:text-[#4A3A0B] inline-flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span>Выйти</span>
            </button>
          </div>
        </div>

        <nav
          className="px-4 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          aria-label="Разделы админки (мобильная навигация)"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activePath === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`relative min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#4A3A0B] text-[#F7F1E5]'
                    : 'bg-white text-[#4A3A0B]/80 border border-[#E6DDD0]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-6 sm:space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E6DDD0] pb-5">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-normal text-[#4A3A0B] tracking-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-[#7A695D] mt-1">{subtitle}</p>
              )}
            </div>
            {headerActions && <div className="flex items-center gap-2.5 shrink-0">{headerActions}</div>}
          </div>

          {children}
        </div>
      </div>
    </div>
  );
};
