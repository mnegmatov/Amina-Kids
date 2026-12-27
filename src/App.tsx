import { usePullToRefresh } from './utils/usePullToRefresh';
import { variantChoices } from './lib/catalogOptions';
import React, { lazy, Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  PageType,
  Product,
  ProductCategory,
  CartItem,
  ProductColor,
  ToastMessage,
} from './types';

import { isSupabaseConfigured } from './lib/supabase';
import { fetchProductsFromSupabase } from './lib/products';
import { fetchProductCollections, type ProductCollection } from './lib/collections';
import { fetchPublishedShopLooks, type ShopLook } from './lib/shopLooks';
import { validatePromoCode, type PromoDiscount } from './lib/promoCodes';
import { fetchPrivacyPolicy, type PrivacyPolicy } from './lib/privacyPolicy';
import { DEFAULT_DELIVERY_CONFIG, fetchDeliveryConfig, type DeliveryConfig } from './lib/delivery';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { Toast } from './components/Toast';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { MAX_CART_QUANTITY } from './lib/stockCheck';
import { cartChanges, normalizeStoredCart, reconcileCartWithProducts } from './lib/cartStorage';
import { applyPageSeo } from './lib/seo';

import { HomePage } from './pages/HomePage';
import { ProductsSkeleton } from './components/ProductsSkeleton';

const ProductModal = lazy(() => import('./components/ProductModal').then((module) => ({ default: module.ProductModal })));
const SizeChartModal = lazy(() => import('./components/SizeChartModal').then((module) => ({ default: module.SizeChartModal })));
const QuickBuyModal = lazy(() => import('./components/QuickBuyModal').then((module) => ({ default: module.QuickBuyModal })));
const CartDrawer = lazy(() => import('./components/CartDrawer').then((module) => ({ default: module.CartDrawer })));

const CatalogPage = lazy(() => import('./pages/CatalogPage').then((module) => ({ default: module.CatalogPage })));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage').then((module) => ({ default: module.ProductDetailPage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((module) => ({ default: module.CheckoutPage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((module) => ({ default: module.AboutPage })));
const ShippingPage = lazy(() => import('./pages/ShippingPage').then((module) => ({ default: module.ShippingPage })));
const ContactsPage = lazy(() => import('./pages/ContactsPage').then((module) => ({ default: module.ContactsPage })));
const WishlistPage = lazy(() => import('./pages/WishlistPage').then((module) => ({ default: module.WishlistPage })));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage').then((module) => ({ default: module.PrivacyPage })));

function useHasOpened(isOpen: boolean): boolean {
  const [hasOpened, setHasOpened] = useState(isOpen);
  useEffect(() => {
    if (isOpen && !hasOpened) {
      setHasOpened(true);
    }
  }, [isOpen, hasOpened]);
  return hasOpened || isOpen;
}

const VALID_PAGES: PageType[] = ['home', 'catalog', 'product', 'checkout', 'about', 'shipping', 'contacts', 'privacy', 'wishlist'];
const VALID_CATEGORIES: (ProductCategory | 'all')[] = ['all', 'girls', 'boys', 'babies', 'accessories'];

function parsePage(value: string | null): PageType | null {
  return value && (VALID_PAGES as string[]).includes(value) ? (value as PageType) : null;
}

function parseCategory(value: string | null): ProductCategory | 'all' {
  return value && (VALID_CATEGORIES as string[]).includes(value) ? (value as ProductCategory | 'all') : 'all';
}

export default function App() {
  const [activePage, setActivePage] = useState<PageType>(() => {
    const params = new URLSearchParams(location.search);
    const page = parsePage(params.get('page'));
    return params.get('product') || page === 'product' ? 'catalog' : page ?? 'home';
  });
  const [activeCategory, setActiveCategory] = useState<ProductCategory | 'all'>(
    () => parseCategory(new URLSearchParams(location.search).get('cat'))
  );
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Product catalog: loaded from Supabase, with the local PRODUCTS array
  // used for local demo mode only.
  const [products, setProducts] = useState<Product[]>([]);
  const [collections, setCollections] = useState<ProductCollection[]>([]);
  const [shopLooks, setShopLooks] = useState<ShopLook[]>([]);
  const [deliveryConfig, setDeliveryConfig] = useState<DeliveryConfig>(DEFAULT_DELIVERY_CONFIG);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsUsingFallback, setProductsUsingFallback] = useState(false);
  const [loadError, setLoadError] = useState('');
  const initialRouteRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const reportLoadError = (message: string) => {
      if (cancelled) return;
      setLoadError((current) => current.includes(message) ? current : [current, message].filter(Boolean).join(' '));
    };

    const loadProducts = async () => {
      if (refreshVersion === 0) setProductsLoading(true);
      setLoadError('');

      if (!isSupabaseConfigured) {
        const { PRODUCTS } = await import('./data/products');
        if (cancelled) return;
        const productIds = new Set(PRODUCTS.map((product) => product.id));
        setProducts(PRODUCTS);
        setProductsUsingFallback(true);
        const notices = cartChanges(cartRef.current, PRODUCTS);
        if (notices.length) setChanges(notices);
        setCartItems((current) => reconcileCartWithProducts(current, PRODUCTS));
        setWishlistIds((current) => current.filter((id) => productIds.has(id)));
        setProductsLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        const fetched = await fetchProductsFromSupabase();

        if (cancelled) return;

        const fetchedIds = new Set(fetched.map((product) => product.id));
        setProducts(fetched);
        setProductsUsingFallback(false);
        const notices = cartChanges(cartRef.current, fetched);
        if (notices.length) setChanges(notices);
        setCartItems((current) => reconcileCartWithProducts(current, fetched));
        setWishlistIds((current) => current.filter((id) => fetchedIds.has(id)));
      } catch (error) {
        console.error('Failed to load products from Supabase:', error);

        if (cancelled) return;

        if (refreshVersion === 0) {
          setProducts([]);
          setProductsUsingFallback(false);
        }
        reportLoadError('Не удалось загрузить каталог.');
      } finally {
        if (!cancelled) {
          setProductsLoading(false);
          setRefreshing(false);
        }
      }
    };

    void loadProducts();
    if (isSupabaseConfigured) {
      fetchProductCollections().then((rows) => {
        if (!cancelled) setCollections(rows);
      }).catch(() => {
        reportLoadError('Не удалось загрузить коллекции.');
      });
      fetchPublishedShopLooks().then((rows) => {
        if (!cancelled) setShopLooks(rows);
      }).catch((err) => {
        console.error('Failed to load shop looks:', err);
        reportLoadError('Не удалось загрузить образы.');
      });
      fetchDeliveryConfig().then((config) => {
        if (!cancelled) setDeliveryConfig(config);
      }).catch(() => {
        if (!cancelled) setDeliveryConfig(DEFAULT_DELIVERY_CONFIG);
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshVersion]);

  // Browser History & URL synchronization (Back / Forward button support)
  useEffect(() => {
    if (productsLoading) return;
    const params = new URLSearchParams(window.location.search);
    const routeKey = `${params.get('product') ?? ''}|${params.get('page') ?? ''}|${params.get('cat') ?? ''}`;
    if (initialRouteRef.current === routeKey) return;
    initialRouteRef.current = routeKey;

    const productId = params.get('product');
    const pageParam = parsePage(params.get('page'));
    const catParam = parseCategory(params.get('cat'));

    if (productId) {
      const found = products.find((p) => p.id === productId);
      if (found) {
        setSelectedProduct(found);
        setActivePage('product');
        return;
      }
      setSelectedProduct(null);
      setActivePage('catalog');
      return;
    }

    if (pageParam && pageParam !== 'product') {
      setActivePage(pageParam);
      if (pageParam === 'catalog') setActiveCategory(catParam);
    } else if (pageParam === 'product') {
      setSelectedProduct(null);
      setActivePage('catalog');
    }
  }, [products, productsLoading]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as { productId?: string; page?: string; category?: string } | null;
      const params = new URLSearchParams(window.location.search);
      const productId = state?.productId || params.get('product');
      const pageParam = state?.page || params.get('page');
      const parsedPage = parsePage(pageParam) ?? 'home';
      const category = parseCategory(state?.category || params.get('cat'));

      if (productId && products.length > 0) {
        const found = products.find((p) => p.id === productId);
        if (found) {
          setSelectedProduct(found);
          setActivePage('product');
          return;
        }
      }

      setSelectedProduct(null);
      setActivePage(parsedPage === 'product' ? 'catalog' : parsedPage);
      if (parsedPage === 'catalog') {
        setActiveCategory(category);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [products]);

  // Modals & Drawers
  const [quickViewProduct, setQuickViewProduct] =
    useState<Product | null>(null);

  const [quickBuyItem, setQuickBuyItem] = useState<{
    product: Product;
    color: ProductColor;
    size: string;
    quantity: number;
  } | null>(null);

  const [sizeChartOpen, setSizeChartOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  usePullToRefresh(
    !productsLoading && !refreshing && activePage !== 'checkout'
      && !quickViewProduct && !quickBuyItem && !sizeChartOpen && !cartDrawerOpen,
    () => {
      setRefreshing(true);
      setRefreshVersion((version) => version + 1);
    }
  );

  // Cart & Wishlist State
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('amina_cart');
      return saved ? normalizeStoredCart(JSON.parse(saved)) : [];
    } catch {
      return [];
    }
  });

  const cartRef = useRef(cartItems);
  useEffect(() => { cartRef.current = cartItems; }, [cartItems]);
  const [changes, setChanges] = useState<string[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('amina_wishlist');
      const parsed: unknown = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
    } catch {
      return [];
    }
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Set<number>>(new Set());
  const toastCounterRef = useRef(0);
  const cartItemsRef = useRef<CartItem[]>(cartItems);
  const wishlistIdSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);
  const wishlistIdSetRef = useRef<Set<string>>(wishlistIdSet);

  useEffect(() => {
    cartItemsRef.current = cartItems;
  }, [cartItems]);

  useEffect(() => {
    wishlistIdSetRef.current = wishlistIdSet;
  }, [wishlistIdSet]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const hasOpenedProductModal = useHasOpened(quickViewProduct !== null);
  const hasOpenedSizeChart = useHasOpened(sizeChartOpen);
  const hasOpenedQuickBuy = useHasOpened(quickBuyItem !== null);
  const hasOpenedCartDrawer = useHasOpened(cartDrawerOpen);

  // Promo Code State
  const [promoCode, setPromoCode] = useState<string>('');
  const [promoDiscount, setPromoDiscount] = useState<PromoDiscount | null>(null);
  const [promoNeedsPhone, setPromoNeedsPhone] = useState(false);
  const [privacyPolicy, setPrivacyPolicy] = useState<PrivacyPolicy | null>();
  const [privacyRevision, setPrivacyRevision] = useState(0);
  const loadedPrivacyRevisionRef = useRef<number>(-1);
  const needsPrivacyPolicy = activePage === 'checkout' || activePage === 'privacy' || quickBuyItem !== null || privacyRevision > 0;

  useEffect(() => {
    if (!needsPrivacyPolicy || loadedPrivacyRevisionRef.current === privacyRevision) return;
    let cancelled = false;
    setPrivacyPolicy(undefined);
    fetchPrivacyPolicy().then((policy) => {
      if (!cancelled) {
        loadedPrivacyRevisionRef.current = privacyRevision;
        setPrivacyPolicy(policy);
      }
    }).catch((error) => {
      console.error('Failed to load privacy policy:', error);
      if (!cancelled) setPrivacyPolicy(undefined);
    });
    return () => { cancelled = true; };
  }, [needsPrivacyPolicy, privacyRevision]);

  const reloadPrivacyPolicy = useCallback(() => setPrivacyRevision((revision) => revision + 1), []);

  // Validated against the `promo_codes` table via `validate_promo_code()` —
  // see lib/promoCodes.ts. This is a preview only; create_order_secure()
  // re-validates and applies the discount server-side regardless of what
  // the client believes it is.
  const handleApplyPromo = useCallback(async (
    code: string
  ): Promise<{ success: boolean; message: string }> => {
    const result = await validatePromoCode(code);

    if (result.status === 'unavailable') {
      return { success: false, message: result.message };
    }

    const accepted = result.status === 'valid' || result.status === 'needs_phone';
    setPromoCode(accepted ? code.trim().toUpperCase() : '');
    setPromoNeedsPhone(result.status === 'needs_phone');
    setPromoDiscount(result.status === 'valid' ? result.discount : null);

    if (result.status !== 'valid') return { success: accepted, message: result.message };
    const { percentage, fixedAmount, minimumSubtotal } = result.discount;
    const amount = fixedAmount === null ? `${percentage}%` : `${fixedAmount} сомони`;
    const minimum = minimumSubtotal > 0 ? ` при сумме товаров от ${minimumSubtotal} сомони` : '';
    return { success: true, message: `Промокод принят. Скидка ${amount}${minimum}.` };
  }, []);

  const handleClearCart = useCallback(() => {
    setChanges([]);
    setCartItems([]);
    setPromoCode('');
    setPromoDiscount(null);
    setPromoNeedsPhone(false);
  }, []);

  // Persist Cart
  useEffect(() => {
    try {
      localStorage.setItem('amina_cart', JSON.stringify(cartItems));
    } catch {
      // Ignore localStorage errors
    }
  }, [cartItems]);

  // Persist Wishlist
  useEffect(() => {
    try {
      localStorage.setItem(
        'amina_wishlist',
        JSON.stringify(wishlistIds)
      );
    } catch {
      // Ignore localStorage errors
    }
  }, [wishlistIds]);


  // Toast Helpers
  const addToast = useCallback((
    title: string,
    message: string,
    type: 'success' | 'info' = 'success'
  ) => {
    toastCounterRef.current += 1;
    const id = `toast-${Date.now()}-${toastCounterRef.current}`;

    setToasts((prev) => [
      ...prev,
      {
        id,
        title,
        message,
        type,
      },
    ]);

    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(timerId);
      setToasts((prev) =>
        prev.filter((toast) => toast.id !== id)
      );
    }, 3500);
    toastTimersRef.current.add(timerId);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) =>
      prev.filter((toast) => toast.id !== id)
    );
  }, []);

  // Cart Actions
  const handleAddToCart = useCallback((
    product: Product,
    selectedColor: ProductColor,
    selectedSize: string,
    quantity: number = 1
  ) => {
    const stock = variantChoices(product, selectedColor).find(({ size }) => size === selectedSize)?.stock ?? 0;
    if (stock <= 0) {
      addToast('Нет в наличии', 'Выберите другой цвет или размер.', 'info');
      return;
    }
    const limit = Math.min(MAX_CART_QUANTITY, stock);
    const itemId = `${product.id}-${selectedColor.name}-${selectedSize}`;
    if ((cartItemsRef.current.find(({ id }) => id === itemId)?.quantity ?? 0) >= limit) {
      addToast('Достигнут доступный остаток', 'Этот вариант уже добавлен в корзину.', 'info');
      return;
    }

    setCartItems((prev) => {
      const existing = prev.find(
        (item) => item.id === itemId
      );

      if (existing) {
        return prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                quantity: Math.min(limit, item.quantity + quantity),
              }
            : item
        );
      }

      return [
        ...prev,
        {
          id: itemId,
          product,
          selectedColor,
          selectedSize,
          quantity: Math.min(limit, Math.max(1, quantity)),
        },
      ];
    });

    addToast(
      'Товар добавлен в корзину',
      `${product.name} (${selectedColor.name}, ${selectedSize})`
    );
  }, [addToast]);

  const handleRemoveCartItem = useCallback((cartItemId: string) => {
    setCartItems((prev) =>
      prev.filter((item) => item.id !== cartItemId)
    );

    addToast(
      'Удалено',
      'Товар удален из корзины',
      'info'
    );
  }, [addToast]);

  const handleUpdateCartQuantity = useCallback((
    cartItemId: string,
    newQuantity: number
  ) => {
    if (newQuantity <= 0) {
      handleRemoveCartItem(cartItemId);
      return;
    }

    setCartItems((prev) =>
      prev.map((item) =>
        item.id === cartItemId
            ? {
                ...item,
                quantity: Math.min(MAX_CART_QUANTITY, newQuantity),
              }
          : item
      )
    );
  }, [handleRemoveCartItem]);

  // Wishlist Actions
  const handleToggleWishlist = useCallback((product: Product) => {
    if (wishlistIdSetRef.current.has(product.id)) {
      setWishlistIds((prev) =>
        prev.filter((id) => id !== product.id)
      );

      addToast(
        'Избранное',
        `«${product.name}» удален из избранного`,
        'info'
      );
    } else {
      setWishlistIds((prev) => [
        ...prev,
        product.id,
      ]);

      addToast(
        'Избранное',
        `«${product.name}» добавлен в избранное`,
        'success'
      );
    }
  }, [addToast]);

  // Navigation with Browser History support (Back/Forward buttons)
  const handleNavigate = useCallback((
    page: PageType,
    category?: ProductCategory,
    pushHistory: boolean = true
  ) => {
    setActivePage(page);
    setSelectedProduct(null);

    const targetCategory = category ?? 'all';
    if (page === 'catalog') {
      setActiveCategory(targetCategory);
      setCatalogSearchQuery('');
    }

    if (pushHistory) {
      const params = new URLSearchParams();
      if (page !== 'home') {
        params.set('page', page);
        if (page === 'catalog' && targetCategory !== 'all') {
          params.set('cat', targetCategory);
        }
      }
      const query = params.toString();
      const newUrl = query ? `?${query}` : window.location.pathname;
      window.history.pushState(
        { page, category: targetCategory, productId: null },
        '',
        newUrl
      );
    }

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }, []);

  const handleSearchInCatalog = useCallback((query: string) => {
    setCatalogSearchQuery(query.trim());
    setActivePage('catalog');
    setSelectedProduct(null);
    setActiveCategory('all');
    window.history.pushState(
      { page: 'catalog', category: 'all', productId: null },
      '',
      '?page=catalog'
    );
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }, []);

  const handleSelectProduct = useCallback((product: Product, pushHistory: boolean = true) => {
    setSelectedProduct(product);
    setActivePage('product');

    if (pushHistory) {
      const params = new URLSearchParams();
      params.set('product', product.id);
      const newUrl = `?${params.toString()}`;
      window.history.pushState(
        { page: 'product', productId: product.id },
        '',
        newUrl
      );
    }

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }, []);

  const handleOpenQuickView = useCallback((product: Product) => setQuickViewProduct(product), []);
  const handleCloseQuickView = useCallback(() => setQuickViewProduct(null), []);
  const handleOpenCart = useCallback(() => setCartDrawerOpen(true), []);
  const handleCloseCart = useCallback(() => setCartDrawerOpen(false), []);
  const handleOpenSizeChart = useCallback(() => setSizeChartOpen(true), []);
  const handleCloseSizeChart = useCallback(() => setSizeChartOpen(false), []);
  const handleNavigateHome = useCallback(() => handleNavigate('home'), [handleNavigate]);
  const handleNavigateToCatalog = useCallback((category?: ProductCategory) => handleNavigate('catalog', category), [handleNavigate]);
  const handleOpenQuickBuy = useCallback((
    product: Product,
    color: ProductColor,
    size: string,
    quantity: number
  ) => {
    setQuickBuyItem({ product, color, size, quantity });
  }, []);
  const handleCloseQuickBuy = useCallback(() => setQuickBuyItem(null), []);
  const handleQuickBuyFromModal = useCallback((
    product: Product,
    color: ProductColor,
    size: string,
    quantity: number
  ) => {
    setQuickViewProduct(null);
    setQuickBuyItem({ product, color, size, quantity });
  }, []);
  const handleQuickBuySuccess = useCallback((message: string) => {
    addToast('Заказ принят!', message, 'success');
  }, [addToast]);

  // Calculations
  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [cartItems]
  );

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const catalogProducts = useMemo(
    () => products.filter((product) => product.showInCatalog !== false),
    [products]
  );
  const homeProducts = useMemo(
    () => products.filter((product) => product.showOnHome !== false),
    [products]
  );
  const relatedProducts = useMemo(
    () =>
      selectedProduct?.collectionId
        ? products.filter((product) => product.collectionId === selectedProduct.collectionId)
        : catalogProducts,
    [selectedProduct?.collectionId, products, catalogProducts]
  );
  const wishlistProducts = useMemo(
    () => products.filter((product) => wishlistIdSet.has(product.id)),
    [products, wishlistIdSet]
  );

  const handleCatalogCategoryChange = useCallback((category: ProductCategory | 'all') => {
    setActiveCategory(category);
    if (activePage !== 'catalog') return;
    const params = new URLSearchParams(window.location.search);
    if (category === 'all') params.delete('cat');
    else params.set('cat', category);
    const query = params.toString();
    window.history.pushState(
      { page: 'catalog', category, productId: null },
      '',
      query ? `?${query}` : window.location.pathname,
    );
  }, [activePage]);

  useEffect(() => {
    const titleProduct = activePage === 'product' ? selectedProduct : null;
    applyPageSeo({
      page: activePage,
      product: titleProduct,
      category: activePage === 'catalog' ? activeCategory : undefined,
      path: window.location.pathname,
      search: window.location.search,
    });
  }, [activePage, activeCategory, selectedProduct]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F1E5] text-[#4A3A0B] font-sans antialiased selection:bg-[#E2A69B] selection:text-[#2C2008]">
      <a className="skip-content" href="#shop-main">К содержанию</a>
      {/* Header */}
      <Header
        activePage={activePage}
        onNavigate={handleNavigate}
        cartCount={cartCount}
        cartTotal={cartTotal}
        wishlistCount={wishlistProducts.length}
        onOpenCart={handleOpenCart}
        products={catalogProducts}
        onSelectProduct={handleSelectProduct}
        onSearchInCatalog={handleSearchInCatalog}
      />

      {refreshing && <p role="status" className="p-2 text-center text-xs">Обновляем витрину…</p>}
      {loadError && (
        <div role="alert" className="mx-auto mt-3 flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8D1CD] bg-[#FCE9E7] px-4 py-3 text-xs text-[#A14D46]">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setRefreshVersion((version) => version + 1)}
            className="min-h-[36px] rounded-full bg-white px-3.5 py-1.5 font-semibold underline"
          >
            Повторить
          </button>
        </div>
      )}
      {/* Main Content */}
      <main id="shop-main" tabIndex={-1} className="flex-1">
        {productsLoading && (activePage === 'home' || activePage === 'catalog' || activePage === 'wishlist') ? (
          <ProductsSkeleton />
        ) : (
          <Suspense fallback={<ProductsSkeleton />}>
          <>
        {activePage === 'home' && (
          <HomePage
            collections={collections}
            products={homeProducts}
            allProducts={products}
            looks={shopLooks}
            allowOfflineLooks
            onNavigateToCatalog={handleNavigateToCatalog}
            onOpenQuickView={handleOpenQuickView}
            onAddToCart={handleAddToCart}
            onToggleWishlist={handleToggleWishlist}
            wishlistIds={wishlistIds}
            onSelectProduct={handleSelectProduct}
          />
        )}

        {activePage === 'catalog' && (
          <CatalogPage
            products={products}
            collections={collections}
            initialCategory={activeCategory}
            onCategoryChange={handleCatalogCategoryChange}
            initialSearchQuery={catalogSearchQuery}
            onSearchQueryChange={setCatalogSearchQuery}
            onOpenQuickView={handleOpenQuickView}
            onAddToCart={handleAddToCart}
            onToggleWishlist={handleToggleWishlist}
            wishlistIds={wishlistIds}
            onSelectProduct={handleSelectProduct}
          />
        )}

        {activePage === 'product' &&
          selectedProduct && (
            <ProductDetailPage
              key={selectedProduct.id}
              product={products.find(({ id }) => id === selectedProduct.id) ?? selectedProduct}
              allProducts={relatedProducts}
              onAddToCart={handleAddToCart}
              onToggleWishlist={handleToggleWishlist}
              isWishlisted={wishlistIdSet.has(selectedProduct.id)}
              onOpenSizeChart={handleOpenSizeChart}
              onOpenQuickBuy={handleOpenQuickBuy}
              onNavigateToCatalog={handleNavigateToCatalog}
              onSelectProduct={handleSelectProduct}
              onOpenQuickView={handleOpenQuickView}
              wishlistIds={wishlistIds}
              deliveryConfig={deliveryConfig}
            />
          )}

        {activePage === 'checkout' && (
          <CheckoutPage
            cartItems={cartItems}
            onClearCart={handleClearCart}
            onNavigateHome={handleNavigateHome}
            onNavigateToCatalog={handleNavigateToCatalog}
            promoCode={promoCode}
            promoDiscount={promoDiscount}
            promoNeedsPhone={promoNeedsPhone}
            privacyPolicy={privacyPolicy}
            onPrivacyPolicyChanged={reloadPrivacyPolicy}
            deliveryConfig={deliveryConfig}
          />
        )}

        {activePage === 'privacy' && <PrivacyPage current={privacyPolicy} />}

        {activePage === 'about' && (
          <AboutPage />
        )}

        {activePage === 'shipping' && (
          <ShippingPage deliveryConfig={deliveryConfig} />
        )}

        {activePage === 'contacts' && (
          <ContactsPage />
        )}

        {activePage === 'wishlist' && (
          <WishlistPage
            wishlistProducts={wishlistProducts}
            onOpenQuickView={handleOpenQuickView}
            onAddToCart={handleAddToCart}
            onToggleWishlist={handleToggleWishlist}
            onNavigateToCatalog={handleNavigateToCatalog}
            onSelectProduct={handleSelectProduct}
          />
        )}
          </>
          </Suspense>
        )}
      </main>

      {/* Footer */}
      <Footer onNavigate={handleNavigate} />

      {/* Quick View Modal */}
      {hasOpenedProductModal && (
        <Suspense fallback={null}>
          <ProductModal
            key={quickViewProduct ? `quick-view-${quickViewProduct.id}` : 'quick-view-none'}
            product={quickViewProduct}
            onClose={handleCloseQuickView}
            onAddToCart={handleAddToCart}
            onToggleWishlist={handleToggleWishlist}
            isWishlisted={quickViewProduct ? wishlistIdSet.has(quickViewProduct.id) : false}
            onOpenSizeChart={handleOpenSizeChart}
            onOpenQuickBuy={handleQuickBuyFromModal}
          />
        </Suspense>
      )}

      {/* Size Chart Modal */}
      {hasOpenedSizeChart && (
        <Suspense fallback={null}>
          <SizeChartModal
            isOpen={sizeChartOpen}
            onClose={handleCloseSizeChart}
          />
        </Suspense>
      )}

      {/* Quick Buy Modal */}
      {hasOpenedQuickBuy && (
        <Suspense fallback={null}>
          <QuickBuyModal
            key={
              quickBuyItem
                ? `quick-buy-${quickBuyItem.product.id}-${quickBuyItem.color.name}-${quickBuyItem.size}`
                : 'quick-buy-none'
            }
            item={quickBuyItem}
            privacyPolicy={privacyPolicy}
            onPrivacyPolicyChanged={reloadPrivacyPolicy}
            deliveryConfig={deliveryConfig}
            onClose={handleCloseQuickBuy}
            onSuccess={handleQuickBuySuccess}
          />
        </Suspense>
      )}

      {/* Cart Drawer */}
      {hasOpenedCartDrawer && (
        <Suspense fallback={null}>
          <CartDrawer
            changes={changes}
            dismissChanges={() => setChanges([])}
            isOpen={cartDrawerOpen}
            onClose={handleCloseCart}
            cartItems={cartItems}
            deliveryConfig={deliveryConfig}
            onUpdateQuantity={handleUpdateCartQuantity}
            onRemoveItem={handleRemoveCartItem}
            onProceedToCheckout={() => handleNavigate('checkout')}
            onNavigateToCatalog={handleNavigateToCatalog}
            promoDiscount={promoDiscount}
            onApplyPromo={handleApplyPromo}
          />
        </Suspense>
      )}

      {/* WhatsApp Floating Contact Button */}
      <WhatsAppFloat />

      {/* Toast Notifications */}
      <Toast
        toasts={toasts}
        onDismiss={removeToast}
      />
    </div>
  );
}
