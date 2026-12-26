import { StaffContext, useStaff } from './staff/staffContext';
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useAdminAuth } from './useAdminAuth';
import { navigate } from './navigation';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminAccessDenied } from './AdminAccessDenied';
import { AdminLoadingScreen } from './AdminLoadingScreen';

const AdminStaffPage = lazy(() => import('./staff/AdminStaffPage').then((m) => ({ default: m.AdminStaffPage })));
const StaffPasswordPage = lazy(() => import('./staff/StaffPasswordPage').then((m) => ({ default: m.StaffPasswordPage })));
const AdminTotp = lazy(() => import('./AdminTotp').then((m) => ({ default: m.AdminTotp })));
const AdminDashboard = lazy(() => import('./AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminProductsPage = lazy(() => import('./products/AdminProductsPage').then((m) => ({ default: m.AdminProductsPage })));
const AdminOrdersPage = lazy(() => import('./orders/AdminOrdersPage').then((m) => ({ default: m.AdminOrdersPage })));
const AdminPromoCodesPage = lazy(() => import('./promo/AdminPromoCodesPage').then((m) => ({ default: m.AdminPromoCodesPage })));
const AdminReviewsPage = lazy(() => import('./reviews/AdminReviewsPage').then((m) => ({ default: m.AdminReviewsPage })));
const AdminLooksPage = lazy(() => import('./looks/AdminLooksPage').then((m) => ({ default: m.AdminLooksPage })));
const AdminDeliveryPage = lazy(() => import('./delivery/AdminDeliveryPage').then((m) => ({ default: m.AdminDeliveryPage })));

const LOGIN_PATH = '/admin/login';
const DASHBOARD_PATH = '/admin';
const PRODUCTS_PATH = '/admin/products';
const LOOKS_PATH = '/admin/looks';
const ORDERS_PATH = '/admin/orders';
const DELIVERY_PATH = '/admin/delivery';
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
  return (
    <Suspense fallback={<AdminLoadingScreen />}>
      {/^\/admin\/password\/?$/.test(pathname) ? <StaffPasswordPage /> : <AdminRoutes pathname={pathname} />}
    </Suspense>
  );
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

  if (pathname === DELIVERY_PATH || pathname === `${DELIVERY_PATH}/`) {
    return <AdminDeliveryPage user={user} />;
  }

  if (pathname === PROMO_CODES_PATH || pathname === `${PROMO_CODES_PATH}/`) {
    return <AdminPromoCodesPage user={user} />;
  }

  if (pathname === REVIEWS_PATH || pathname === `${REVIEWS_PATH}/`) {
    return <AdminReviewsPage user={user} />;
  }

  return <AdminDashboard user={user} />;
}
