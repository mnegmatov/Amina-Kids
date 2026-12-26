import React, { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Tag,
  Star,
  LogOut,
  ExternalLink,
  Search,
  ArrowRight,
  X,
  Sparkles,
  Truck,
  UsersRound,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStaff } from './staff/staffContext';
import { navigate } from './navigation';

export type AdminPath =
  | '/admin'
  | '/admin/products'
  | '/admin/looks'
  | '/admin/orders'
  | '/admin/delivery'
  | '/admin/promo-codes'
  | '/admin/reviews'
  | '/admin/staff';

interface AdminShellProps {
  activePath: AdminPath;
  title: string;
  subtitle?: string;
  user?: User | null;
  pendingOrdersCount?: number;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  path: AdminPath;
  label: string;
  mobileLabel: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { path: '/admin', label: 'Обзор', mobileLabel: 'Обзор', keywords: 'дашборд статистика выручка сводка', icon: LayoutDashboard },
  { path: '/admin/orders', label: 'Заказы', mobileLabel: 'Заказы', keywords: 'доставка канбан клиенты whatsapp накладная', icon: ShoppingBag },
  { path: '/admin/delivery', label: 'Доставка', mobileLabel: 'Дост.', keywords: 'доставка тарифы курьер города бесплатно самовывоз', icon: Truck },
  { path: '/admin/products', label: 'Товары', mobileLabel: 'Товары', keywords: 'каталог модели остатки коллекции витрина', icon: Package },
  { path: '/admin/looks', label: 'Образы', mobileLabel: 'Образы', keywords: 'собери образ точки фото лукбук главная', icon: Sparkles },
  { path: '/admin/promo-codes', label: 'Промокоды', mobileLabel: 'Промо', keywords: 'скидки купоны акции', icon: Tag },
  { path: '/admin/staff', label: 'Сотрудники', mobileLabel: 'Штат', keywords: 'права роли журнал сотрудники', icon: UsersRound },
  { path: '/admin/reviews', label: 'Отзывы', mobileLabel: 'Отзывы', keywords: 'модерация оценки покупатели', icon: Star },
];

export const AdminShell: React.FC<AdminShellProps> = ({
  activePath,
  title,
  subtitle,
  user,
  pendingOrdersCount = 0,
  headerActions,
  children,
}) => {
  const staff = useStaff();
  const navigation = useMemo(() => NAV_ITEMS.filter((item) => {
    if (item.path === '/admin/staff') return staff?.role === 'owner';
    if (staff?.role === 'seller') return item.path === '/admin/orders';
    return true;
  }), [staff?.role]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (event.key === 'Escape' && commandOpen) {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen]);

  const commandResults = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return navigation;
    return navigation.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.includes(q),
    );
  }, [commandQuery, navigation]);

  const openPalette = () => {
    setCommandQuery('');
    setCommandOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#F7F1E5] text-[#4A3A0B] flex flex-col lg:flex-row">
      <a className="skip-content" href="#admin-main">К содержанию</a>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto bg-[#FAF6F0] border-r border-[#E6DDD0] px-4 py-6 justify-between">
        <div className="space-y-6">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="flex items-center gap-2.5 px-2 text-left cursor-pointer group"
          >
            <img
              src="/logo-bear.png"
              alt="Amina Kids"
              className="w-9 h-9 object-contain shrink-0 transition-transform group-hover:scale-105"
              width={36}
              height={36}
            />
            <div>
              <span className="font-serif text-base tracking-[0.06em] uppercase text-[#4A3A0B] block leading-none">
                Amina Kids
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C88B80] block mt-1">
                Amina OS · Бутик
              </span>
            </div>
          </button>

          {/* Quick Command Trigger */}
          <button
            type="button"
            onClick={openPalette}
            className="w-full min-h-[40px] px-3.5 py-2 rounded-full bg-white border border-[#E6DDD0] hover:border-[#C88B80] text-xs text-[#7A695D] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-[#7A695D]" />
              <span>Быстрый переход</span>
            </span>
            <kbd className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#FAF6F0] border border-[#E6DDD0] text-[#7A695D]">
              ⌘K
            </kbd>
          </button>

          {/* Navigation */}
          <nav className="space-y-1" aria-label="Разделы админки">
            {navigation.map((item) => {
              const Icon = item.icon;
              const isActive = activePath === item.path;
              const showBadge = item.path === '/admin/orders' && pendingOrdersCount > 0;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`relative w-full min-h-[42px] px-3.5 py-2.5 rounded-full text-xs font-medium flex items-center justify-between transition-colors cursor-pointer active:scale-[0.98] ${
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
                  <span className="relative z-10 flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {showBadge && (
                    <span className="relative z-10 min-w-[20px] h-5 px-1.5 rounded-full bg-[#E2A69B] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {pendingOrdersCount}
                    </span>
                  )}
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
            <span>Витрина магазина</span>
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
              <span className="max-[400px]:sr-only">Выйти</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slim Sticky Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#FAF6F0]/95 backdrop-blur-md border-b border-[#E6DDD0]">
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <img src="/logo-bear.png" alt="Amina Kids" className="w-7 h-7 object-contain" width={28} height={28} />
            <div>
              <span className="font-serif text-sm tracking-[0.06em] uppercase text-[#4A3A0B] block leading-none">
                Amina Kids
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C88B80] block mt-0.5">
                Amina OS
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openPalette}
              aria-label="Быстрый переход"
              className="min-h-11 min-w-11 rounded-full bg-white border border-[#E6DDD0] text-[#4A3A0B] inline-flex items-center justify-center cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
            <a
              href="/"
              className="min-h-11 min-w-11 justify-center px-2 rounded-full bg-white border border-[#E6DDD0] text-[11px] font-medium text-[#4A3A0B] inline-flex items-center gap-1"
            >
              <span className="max-[400px]:sr-only">Сайт</span>
              <ExternalLink className="w-4 h-4 text-[#7A695D]" />
            </a>
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="min-h-11 min-w-11 justify-center px-2 rounded-full border border-[#E6DDD0] bg-white text-[11px] font-medium text-[#7A695D] hover:text-[#4A3A0B] inline-flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="max-[400px]:sr-only">Выйти</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="admin-main" tabIndex={-1} className="flex-1 min-w-0 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-10">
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
      </main>

      {/* Native Mobile Bottom Tab Bar */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FAF6F0]/95 backdrop-blur-md border-t border-[#E6DDD0] px-1 pt-1.5 pb-safe"
        aria-label="Разделы админки (мобильная навигация)"
      >
        <div className={`grid gap-0 sm:gap-1 pb-1.5 ${navigation.length >= 8 ? 'grid-cols-8' : navigation.length === 7 ? 'grid-cols-7' : navigation.length === 1 ? 'grid-cols-1' : 'grid-cols-6'}`}>
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = activePath === item.path;
            const hasPending = item.path === '/admin/orders' && pendingOrdersCount > 0;
            return (
              <button
                key={item.path}
                type="button"
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => navigate(item.path)}
                className={`relative min-h-[48px] min-w-0 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#4A3A0B]' : 'text-[#7A695D]'
                }`}
              >
                <span
                  className={`relative px-2 py-1 rounded-full transition-colors ${
                    isActive ? 'bg-[#4A3A0B] text-[#F7F1E5]' : ''
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {hasPending && (
                    <span className="absolute -top-0.5 right-0.5 w-2 h-2 rounded-full bg-[#E2A69B] ring-2 ring-[#FAF6F0]" />
                  )}
                </span>
                <span className="max-w-full leading-tight">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Command Palette Modal (⌘K) */}
      <AnimatePresence>
        {commandOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-20 sm:pt-28" role="presentation">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#4A3A0B]/25 backdrop-blur-xs"
              onClick={() => setCommandOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Быстрый переход по админке"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 w-full max-w-md bg-white rounded-[24px] border border-[#EBE3D6] shadow-[0_24px_60px_rgba(74,58,11,0.16)] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#EFE7D8] flex items-center gap-2.5">
                <Search className="w-4 h-4 text-[#7A695D] shrink-0" />
                <input
                  autoFocus
                  value={commandQuery}
                  onChange={(event) => setCommandQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && commandResults[0]) {
                      navigate(commandResults[0].path);
                      setCommandOpen(false);
                    }
                  }}
                  placeholder="Куда перейти? (товары, заказы, промо...)"
                  className="flex-1 text-sm text-[#4A3A0B] placeholder:text-[#7A695D]/70 outline-none bg-transparent"
                />
                <button
                  type="button"
                  onClick={() => setCommandOpen(false)}
                  className="p-1.5 rounded-full text-[#7A695D] hover:bg-[#FAF6F0] cursor-pointer"
                  aria-label="Закрыть поиск"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-2 max-h-72 overflow-y-auto space-y-1">
                {commandResults.map((item) => {
                  const Icon = item.icon;
                  const active = activePath === item.path;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        navigate(item.path);
                        setCommandOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium flex items-center justify-between cursor-pointer transition-colors ${
                        active ? 'bg-[#FAF6F0] text-[#4A3A0B] font-semibold' : 'text-[#4A3A0B]/80 hover:bg-[#FAF6F0]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-[#C88B80]" />
                        <span>{item.label}</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#7A695D]" />
                    </button>
                  );
                })}
                <a
                  href="/"
                  className="w-full px-3.5 py-2.5 rounded-2xl text-xs font-medium text-[#7A695D] hover:text-[#4A3A0B] hover:bg-[#FAF6F0] flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <ExternalLink className="w-4 h-4 text-[#C88B80]" />
                    <span>Открыть витрину магазина</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
