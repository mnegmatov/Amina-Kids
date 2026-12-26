import React, { useEffect, useState } from 'react';
import { useAdminAuth } from './useAdminAuth';
import { navigate } from './navigation';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminAccessDenied } from './AdminAccessDenied';
import { AdminDashboard } from './AdminDashboard';
import { AdminLoadingScreen } from './AdminLoadingScreen';
import { AdminProductsPage } from './products/AdminProductsPage';
import { AdminOrdersPage } from './orders/AdminOrdersPage';
import { AdminPromoCodesPage } from './promo/AdminPromoCodesPage';
import { AdminReviewsPage } from './reviews/AdminReviewsPage';
import { AdminLooksPage } from './looks/AdminLooksPage';
import { AdminDeliveryPage } from './delivery/AdminDeliveryPage';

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
  const { status, user } = useAdminAuth();
  const pathname = usePathname();
  const isOnLoginPath = pathname === LOGIN_PATH || pathname === `${LOGIN_PATH}/`;

  useEffect(() => {
    if (status === 'signed-out' && !isOnLoginPath) {
      navigate(LOGIN_PATH);
    } else if (status === 'admin' && isOnLoginPath) {
      navigate(DASHBOARD_PATH);
    }
  }, [status, isOnLoginPath]);

  if (status === 'loading') {
    return <AdminLoadingScreen />;
  }

  if (status === 'forbidden') {
    return <AdminAccessDenied email={user?.email} />;
  }

  if (status === 'signed-out') {
    return <AdminLoginPage />;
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
