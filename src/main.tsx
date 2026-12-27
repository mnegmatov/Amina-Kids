import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import {Component, StrictMode, Suspense, lazy, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';

// The shop uses in-memory page state, not real URLs. The admin area is the
// one exception — it needs a real, bookmarkable /admin URL so a direct
// visit without a session can be guarded. This is the only place that
// looks at window.location; nothing about the shop's own navigation changes.
const isAdminRoute = window.location.pathname.startsWith('/admin');

// Lazy-loaded so each visitor's bundle only contains the code for the app
// they're actually visiting: a shopper's browser never has to download the
// admin dashboard/products/orders code, and vice versa. Behavior is
// unchanged — this only affects which JS is fetched, not what renders.
const TrackingPage = lazy(() => import('./pages/TrackingPage'));
const ReviewInvitePage = lazy(() => import('./pages/ReviewInvitePage.tsx'));
const App = lazy(() => import('./App.tsx'));
const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));

class AppErrorBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  props: Readonly<{ children: ReactNode }>;

  constructor(props: {children: ReactNode}) {
    super(props);
    this.props = props;
  }

  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert" style={{minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px', textAlign: 'center', background: '#F7F1E5', color: '#4A3A0B', fontFamily: 'sans-serif'}}>
          <div style={{maxWidth: '420px'}}>
            <h1 style={{fontSize: '24px', marginBottom: '12px'}}>Не удалось загрузить страницу</h1>
            <p style={{fontSize: '14px', color: '#7A695D', marginBottom: '16px'}}>Проверьте соединение с интернетом и попробуйте обновить страницу.</p>
            <button type="button" onClick={() => window.location.reload()} style={{minHeight: '44px', padding: '10px 20px', border: 0, borderRadius: '999px', background: '#4A3A0B', color: '#F7F1E5', cursor: 'pointer'}}>
              Обновить
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
      <Suspense fallback={<div role="status" style={{minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#4A3A0B', background: '#F7F1E5', fontFamily: 'sans-serif'}}>Загружаем AMINA KIDS…</div>}>
        {location.pathname === '/track' ? <TrackingPage /> : isAdminRoute ? <AdminApp /> : window.location.pathname === '/review' ? <ReviewInvitePage /> : <App />}
      </Suspense>
      </LazyMotion>
      </MotionConfig>
    </AppErrorBoundary>
  </StrictMode>,
);
