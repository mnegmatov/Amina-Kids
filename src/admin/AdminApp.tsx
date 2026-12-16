import { StaffContext, useStaff } from './staff/staffContext';
import { AdminStaffPage } from './staff/AdminStaffPage';
import { StaffPasswordPage } from './staff/StaffPasswordPage';
import { supabase } from '../lib/supabase';
import React, { useEffect, useState } from 'react';
import { useAdminAuth } from './useAdminAuth';
import { navigate } from './navigation';
import { AdminTotp } from './AdminTotp';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminAccessDenied } from './AdminAccessDenied';
import { AdminDashboard } from './AdminDashboard';
import { AdminLoadingScreen } from './AdminLoadingScreen';
import { AdminProductsPage } from './products/AdminProductsPage';
import { AdminOrdersPage } from './orders/AdminOrdersPage';
import { AdminPromoCodesPage } from './promo/AdminPromoCodesPage';
import { AdminReviewsPage } from './reviews/AdminReviewsPage';
import { AdminLooksPage } from './looks/AdminLooksPage';

const LOGIN_PATH = '/admin/login';
const DASHBOARD_PATH = '/admin';
const PRODUCTS_PATH = '/admin/products';
const LOOKS_PATH = '/admin/looks';
const ORDERS_PATH = '/admin/orders';
const PROMO_CODES_PATH = '/admin/promo-codes';
const REVIEWS_PATH = '/admin/reviews';

function usePathname(): string {
  const [pathname, setPathname] = useState(window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return pathname;
}

export default function AdminApp() {
  const pathname = usePathname();
  return /^\/admin\/password\/?$/.test(pathname) ? <StaffPasswordPage /> : <AdminRoutes pathname={pathname} />;
}

function AdminRoutes({ pathname }: { pathname: string }) {
  const { status, user, factorId, staff } = useAdminAuth();
  const isOnLoginPath = pathname === LOGIN_PATH || pathname === `${LOGIN_PATH}/`;

  useEffect(() => {
    if (status === 'signed-out' && !isOnLoginPath) {
      navigate(LOGIN_PATH);
    } else if (status === 'admin' && isOnLoginPath) {
      navigate(staff?.role === 'seller' ? ORDERS_PATH : DASHBOARD_PATH);
    }
  }, [status, isOnLoginPath, staff?.role]);

  if (status === 'loading') {
    return <AdminLoadingScreen />;
  }

  if (status === 'forbidden') {
    return <AdminAccessDenied email={user?.email} />;
  }

  if (status === 'mfa-required') {
    return <main className="mx-auto max-w-md px-4 py-12"><AdminTotp factorId={factorId} /></main>;
  }

  if (status === 'mfa-enrollment') {
    return <main className="mx-auto max-w-md space-y-3 px-4 py-12">
      <p>Подключите приложение-аутентификатор для доступа к панели.</p>
      <AdminTotp />
      <button type="button" className="underline" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Выйти</button>
    </main>;
  }

  if (status === 'signed-out') return <AdminLoginPage />;

  return <StaffContext.Provider value={staff ?? null}>
    <AdminScreen pathname={pathname.replace(/\/$/, '')} user={user} />
  </StaffContext.Provider>;
}

function AdminScreen({ pathname, user }: { pathname: string; user: import('@supabase/supabase-js').User | null }) {
  const staff = useStaff();
  if (staff?.role === 'seller') {
    return pathname === ORDERS_PATH || pathname === DASHBOARD_PATH
      ? <AdminOrdersPage user={user} /> : <AdminAccessDenied email={user?.email} />;
  }
  if (pathname === '/admin/staff') {
    return staff?.role === 'owner' ? <AdminStaffPage user={user} /> : <AdminAccessDenied email={user?.email} />;
  }

  if (pathname === PRODUCTS_PATH || pathname === `${PRODUCTS_PATH}/`) {
    return <AdminProductsPage user={user} />;
  }

  if (pathname === LOOKS_PATH || pathname === `${LOOKS_PATH}/`) {
    return <AdminLooksPage user={user} />;
  }

  if (pathname === ORDERS_PATH || pathname === `${ORDERS_PATH}/`) {
    return <AdminOrdersPage user={user} />;
  }

  if (pathname === PROMO_CODES_PATH || pathname === `${PROMO_CODES_PATH}/`) {
    return <AdminPromoCodesPage user={user} />;
  }

  if (pathname === REVIEWS_PATH || pathname === `${REVIEWS_PATH}/`) {
    return <AdminReviewsPage user={user} />;
  }

  return <AdminDashboard user={user} />;
}
