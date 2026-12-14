import { usePullToRefresh } from './utils/usePullToRefresh';
import { variantChoices } from './lib/catalogOptions';
import React, { useState, useEffect } from 'react';
import {
  PageType,
  Product,
  ProductCategory,
  CartItem,
  ProductColor,
  ToastMessage,
} from './types';

import { PRODUCTS } from './data/products';
import { isSupabaseConfigured } from './lib/supabase';
import { fetchProductsFromSupabase } from './lib/products';
import { fetchProductCollections, type ProductCollection } from './lib/collections';
import { fetchPublishedShopLooks, type ShopLook } from './lib/shopLooks';
import { validatePromoCode, type PromoDiscount } from './lib/promoCodes';
import { fetchPrivacyPolicy, type PrivacyPolicy } from './lib/privacyPolicy';
import { PrivacyPage } from './pages/PrivacyPage';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { Toast } from './components/Toast';
import { ProductModal } from './components/ProductModal';
import { SizeChartModal } from './components/SizeChartModal';
import { QuickBuyModal } from './components/QuickBuyModal';
import { CartDrawer } from './components/CartDrawer';
import { WhatsAppFloat } from './components/WhatsAppFloat';
import { MAX_CART_QUANTITY } from './lib/stockCheck';

import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { AboutPage } from './pages/AboutPage';
import { ShippingPage } from './pages/ShippingPage';
import { ContactsPage } from './pages/ContactsPage';
import { WishlistPage } from './pages/WishlistPage';
import { ProductsSkeleton } from './components/ProductsSkeleton';

export default function App() {
  const [activePage, setActivePage] = useState<PageType>('home');
  const [activeCategory, setActiveCategory] = useState<ProductCategory | 'all'>(
    'all'
  );
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Product catalog: loaded from Supabase, with the local PRODUCTS array
  // used for local demo mode only.
  const [products, setProducts] = useState<Product[]>([]);
  const [collections, setCollections] = useState<ProductCollection[]>([]);
  const [shopLooks, setShopLooks] = useState<ShopLook[]>([]);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsUsingFallback, setProductsUsingFallback] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadProducts = async () => {
      if (refreshVersion === 0) setProductsLoading(true);

      try {
        const fetched = await fetchProductsFromSupabase();

        if (cancelled) return;

        const demo = !isSupabaseConfigured;
        setProducts(demo ? PRODUCTS : fetched);
        setProductsUsingFallback(demo);
        if (!demo) {
          const byId = new Map(fetched.map((product) => [product.id, product]));
          setCartItems((current) => current.flatMap((item) => {
            const product = byId.get(item.product.id);
            return product ? [{ ...item, product }] : [];
          }));
        }
      } catch (error) {
        console.error('Failed to load products from Supabase:', error);

        if (cancelled) return;

        if (refreshVersion === 0) {
          setProducts(isSupabaseConfigured ? [] : PRODUCTS);
          setProductsUsingFallback(!isSupabaseConfigured);
        }
        addToast(
          'Не удалось загрузить каталог',
          'Попробуйте обновить страницу позже.',
          'info'
        );
      } finally {
        if (!cancelled) {
          setProductsLoading(false);
          setRefreshing(false);
        }
      }
    };

    loadProducts();
    if (isSupabaseConfigured) {
      fetchProductCollections().then((rows) => {
        if (!cancelled) setCollections(rows);
      }).catch(() => {
        if (!cancelled) addToast('Не удалось загрузить коллекции', 'Попробуйте обновить страницу позже.', 'info');
      });
      fetchPublishedShopLooks().then((rows) => {
        if (!cancelled) setShopLooks(rows);
      }).catch((err) => {
        console.error('Failed to load shop looks:', err);
      });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshVersion]);

  // Browser History & URL synchronization (Back / Forward button support)
  useEffect(() => {
    // 1. Initial parse on load/refresh
    const params = new URLSearchParams(window.location.search);
    const productId = params.get('product');
    const pageParam = params.get('page') as PageType | null;
    const catParam = params.get('cat') as ProductCategory | null;

    if (productId && !productsLoading) {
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

    if (pageParam) {
      setActivePage(pageParam);
      if (pageParam === 'catalog' && catParam) {
        setActiveCategory(catParam);
      }
    }
  }, [products, productsLoading]);

  useEffect(() => {
    // 2. Listen to browser Back / Forward (popstate) navigation
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state;
      const params = new URLSearchParams(window.location.search);
      const productId = state?.productId || params.get('product');
      const page = (state?.page || params.get('page') || 'home') as PageType;
      const category = (state?.category || params.get('cat') || 'all') as ProductCategory | 'all';

      if (productId && products.length > 0) {
        const found = products.find((p) => p.id === productId);
        if (found) {
          setSelectedProduct(found);
          setActivePage('product');
          return;
        }
      }

      setSelectedProduct(null);
      setActivePage(page);
      if (page === 'catalog') {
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
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('amina_wishlist');
      return saved ? JSON.parse(saved) : ['ak-001', 'ak-004'];
    } catch {
      return ['ak-001', 'ak-004'];
    }
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Promo Code State
  const [promoCode, setPromoCode] = useState<string>('');
  const [promoDiscount, setPromoDiscount] = useState<PromoDiscount | null>(null);
  const [promoNeedsPhone, setPromoNeedsPhone] = useState(false);
  const [privacyPolicy, setPrivacyPolicy] = useState<PrivacyPolicy | null>();
  const [privacyRevision, setPrivacyRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPrivacyPolicy(undefined);
    fetchPrivacyPolicy().then((policy) => {
      if (!cancelled) setPrivacyPolicy(policy);
    }).catch((error) => {
      console.error('Failed to load privacy policy:', error);
      if (!cancelled) setPrivacyPolicy(undefined);
    });
    return () => { cancelled = true; };
  }, [privacyRevision]);

  const reloadPrivacyPolicy = () => setPrivacyRevision((revision) => revision + 1);

  // Validated against the `promo_codes` table via `validate_promo_code()` —
  // see lib/promoCodes.ts. This is a preview only; create_order_secure()
  // re-validates and applies the discount server-side regardless of what
  // the client believes it is.
  const handleApplyPromo = async (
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
  };

  const handleClearCart = () => {
    setCartItems([]);
    setPromoCode('');
    setPromoDiscount(null);
    setPromoNeedsPhone(false);
  };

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
  const addToast = (
    title: string,
    message: string,
    type: 'success' | 'info' = 'success'
  ) => {
    const id = `toast-${Date.now()}`;

    setToasts((prev) => [
      ...prev,
      {
        id,
        title,
        message,
        type,
      },
    ]);

    setTimeout(() => {
      setToasts((prev) =>
        prev.filter((toast) => toast.id !== id)
      );
    }, 3500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) =>
      prev.filter((toast) => toast.id !== id)
    );
  };

  // Cart Actions
  const handleAddToCart = (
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
    if ((cartItems.find(({ id }) => id === itemId)?.quantity ?? 0) >= limit) {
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
  };

  const handleUpdateCartQuantity = (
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
  };

  const handleRemoveCartItem = (cartItemId: string) => {
    setCartItems((prev) =>
      prev.filter((item) => item.id !== cartItemId)
    );

    addToast(
      'Удалено',
      'Товар удален из корзины',
      'info'
    );
  };

  // Wishlist Actions
  const handleToggleWishlist = (product: Product) => {
    if (wishlistIds.includes(product.id)) {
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
  };

  // Navigation with Browser History support (Back/Forward buttons)
  const handleNavigate = (
    page: PageType,
    category?: ProductCategory,
    pushHistory: boolean = true
  ) => {
    setActivePage(page);
    setSelectedProduct(null);

    const targetCategory = category ?? 'all';
    if (page === 'catalog') {
      setActiveCategory(targetCategory);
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
  };

  const handleSelectProduct = (product: Product, pushHistory: boolean = true) => {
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
  };

  // Calculations
  const cartTotal = cartItems.reduce(
    (sum, item) =>
      sum + item.product.price * item.quantity,
    0
  );

  const cartCount = cartItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const catalogProducts = products.filter((product) => product.showInCatalog !== false);
  const relatedProducts = selectedProduct?.collectionId
    ? products.filter((product) => product.collectionId === selectedProduct.collectionId)
    : catalogProducts;
  const wishlistProducts = products.filter(
    (product) =>
      wishlistIds.includes(product.id)
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F1E5] text-[#4A3A0B] font-sans antialiased selection:bg-[#E2A69B] selection:text-white">
      {/* Header */}
      <Header
        activePage={activePage}
        onNavigate={handleNavigate}
        cartCount={cartCount}
        cartTotal={cartTotal}
        wishlistCount={wishlistIds.length}
        onOpenCart={() => setCartDrawerOpen(true)}
        products={catalogProducts}
        onSelectProduct={handleSelectProduct}
      />

      {refreshing && <p role="status" className="p-2 text-center text-xs">Обновляем витрину…</p>}
      {/* Main Content */}
      <main className="flex-1">
        {productsLoading && (activePage === 'home' || activePage === 'catalog' || activePage === 'wishlist') ? (
          <ProductsSkeleton />
        ) : (
          <>
        {activePage === 'home' && (
          <HomePage
            collections={collections}
            products={products.filter((product) => product.showOnHome !== false)}
            allProducts={products}
            looks={shopLooks}
            allowOfflineLooks={!isSupabaseConfigured}
            onNavigateToCatalog={(category) =>
              handleNavigate('catalog', category)
            }
            onOpenQuickView={(product) =>
              setQuickViewProduct(product)
            }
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
            onOpenQuickView={(product) =>
              setQuickViewProduct(product)
            }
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
              isWishlisted={wishlistIds.includes(
                selectedProduct.id
              )}
              onOpenSizeChart={() =>
                setSizeChartOpen(true)
              }
              onOpenQuickBuy={(
                product,
                color,
                size,
                quantity
              ) =>
                setQuickBuyItem({
                  product,
                  color,
                  size,
                  quantity,
                })
              }
              onNavigateToCatalog={() =>
                handleNavigate('catalog')
              }
              onSelectProduct={
                handleSelectProduct
              }
              onOpenQuickView={(product) =>
                setQuickViewProduct(product)
              }
              wishlistIds={wishlistIds}
            />
          )}

        {activePage === 'checkout' && (
          <CheckoutPage
            cartItems={cartItems}
            onClearCart={handleClearCart}
            onNavigateHome={() =>
              handleNavigate('home')
            }
            promoCode={promoCode}
            promoDiscount={promoDiscount}
            promoNeedsPhone={promoNeedsPhone}
            privacyPolicy={privacyPolicy}
            onPrivacyPolicyChanged={reloadPrivacyPolicy}
          />
        )}

        {activePage === 'privacy' && <PrivacyPage current={privacyPolicy} />}

        {activePage === 'about' && (
          <AboutPage />
        )}

        {activePage === 'shipping' && (
          <ShippingPage />
        )}

        {activePage === 'contacts' && (
          <ContactsPage />
        )}

        {activePage === 'wishlist' && (
          <WishlistPage
            wishlistProducts={wishlistProducts}
            onOpenQuickView={(product) =>
              setQuickViewProduct(product)
            }
            onAddToCart={handleAddToCart}
            onToggleWishlist={handleToggleWishlist}
            onNavigateToCatalog={() =>
              handleNavigate('catalog')
            }
            onSelectProduct={handleSelectProduct}
          />
        )}
          </>
        )}
      </main>

      {/* Footer */}
      <Footer onNavigate={handleNavigate} />

      {/* Quick View Modal */}
      <ProductModal
        key={quickViewProduct ? `quick-view-${quickViewProduct.id}` : 'quick-view-none'}
        product={quickViewProduct}
        onClose={() =>
          setQuickViewProduct(null)
        }
        onAddToCart={handleAddToCart}
        onToggleWishlist={
          handleToggleWishlist
        }
        isWishlisted={
          quickViewProduct
            ? wishlistIds.includes(
                quickViewProduct.id
              )
            : false
        }
        onOpenSizeChart={() =>
          setSizeChartOpen(true)
        }
        onOpenQuickBuy={(
          product,
          color,
          size,
          quantity
        ) =>
          setQuickBuyItem({
            product,
            color,
            size,
            quantity,
          })
        }
      />

      {/* Size Chart Modal */}
      <SizeChartModal
        isOpen={sizeChartOpen}
        onClose={() =>
          setSizeChartOpen(false)
        }
      />

      {/* Quick Buy Modal */}
      <QuickBuyModal
        key={
          quickBuyItem
            ? `quick-buy-${quickBuyItem.product.id}-${quickBuyItem.color.name}-${quickBuyItem.size}`
            : 'quick-buy-none'
        }
        item={quickBuyItem}
        privacyPolicy={privacyPolicy}
        onPrivacyPolicyChanged={reloadPrivacyPolicy}
        onClose={() =>
          setQuickBuyItem(null)
        }
        onSuccess={(message) =>
          addToast(
            'Заказ принят!',
            message,
            'success'
          )
        }
      />

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={cartDrawerOpen}
        onClose={() =>
          setCartDrawerOpen(false)
        }
        cartItems={cartItems}
        onUpdateQuantity={
          handleUpdateCartQuantity
        }
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() =>
          handleNavigate('checkout')
        }
        onNavigateToCatalog={() =>
          handleNavigate('catalog')
        }
        promoDiscount={promoDiscount}
        onApplyPromo={handleApplyPromo}
      />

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
