import type { PageType, Product, ProductCategory } from '../types';

export const DEFAULT_SITE_URL = 'https://amina-kids.mnegmatov0211.workers.dev';
const SITE_NAME = 'AMINA KIDS';

const PAGE_META: Record<PageType, { title: string; description: string }> = {
  home: {
    title: 'AMINA KIDS — Детская одежда',
    description: 'Детская одежда AMINA KIDS — натуральные ткани, самовывоз в Худжанде и доставка по всему Таджикистану.',
  },
  catalog: {
    title: 'Каталог — AMINA KIDS',
    description: 'Каталог детской одежды AMINA KIDS: платья, комплекты, песочники и аксессуары из натуральных тканей.',
  },
  product: {
    title: 'Товар — AMINA KIDS',
    description: 'Карточка товара AMINA KIDS: состав, размеры, цвета и наличие.',
  },
  checkout: {
    title: 'Оформление заказа — AMINA KIDS',
    description: 'Оформите заказ AMINA KIDS с доставкой по Таджикистану или самовывозом в Худжанде.',
  },
  about: {
    title: 'О бренде — AMINA KIDS',
    description: 'История и философия бренда AMINA KIDS — нежная детская одежда на каждый день.',
  },
  shipping: {
    title: 'Доставка и оплата — AMINA KIDS',
    description: 'Условия доставки по Таджикистану, самовывоза в Худжанде и оплаты заказов AMINA KIDS.',
  },
  contacts: {
    title: 'Контакты и шоурум — AMINA KIDS',
    description: 'Контакты AMINA KIDS: шоурум в Худжанде, WhatsApp, Telegram и Instagram.',
  },
  privacy: {
    title: 'Политика конфиденциальности — AMINA KIDS',
    description: 'Политика конфиденциальности и обработки персональных данных AMINA KIDS.',
  },
  wishlist: {
    title: 'Избранное — AMINA KIDS',
    description: 'Сохранённые товары AMINA KIDS.',
  },
};

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  girls: 'Девочкам',
  boys: 'Мальчикам',
  babies: 'Малышам',
  accessories: 'Аксессуары',
};

function siteUrl(): string {
  const configured = typeof import.meta !== 'undefined' ? import.meta.env.VITE_SITE_URL : '';
  return (typeof configured === 'string' && configured.trim() ? configured.trim() : DEFAULT_SITE_URL).replace(/\/$/, '');
}

function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${siteUrl()}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

function upsertMeta(attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.rel = 'canonical';
    document.head.appendChild(element);
  }
  element.href = href;
}

function upsertJsonLd(payload: Record<string, unknown> | null) {
  let script = document.getElementById('page-jsonld') as HTMLScriptElement | null;
  if (!payload) {
    script?.remove();
    return;
  }
  if (!script) {
    script = document.createElement('script');
    script.id = 'page-jsonld';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

interface SeoInput {
  page: PageType;
  product: Product | null;
  category?: ProductCategory | 'all';
  path: string;
  search: string;
}

export function applyPageSeo({ page, product, category, path, search }: SeoInput) {
  if (typeof document === 'undefined') return;
  const base = siteUrl();
  let relative = path || '/';
  if (page === 'product' && product) relative = `/?product=${encodeURIComponent(product.id)}`;
  else if (page === 'home') relative = '/';
  else if (page === 'catalog') relative = `/?page=catalog${category && category !== 'all' ? `&cat=${category}` : ''}`;
  else relative = `/?page=${page}`;
  const canonical = `${base}${relative === '/' ? '/' : relative}`;
  const meta = page === 'product' && product
    ? {
        title: `${product.name} — ${SITE_NAME}`,
        description: `${product.name} (${product.subcategory}) — ${product.price} сомони. ${product.description}`.slice(0, 300),
      }
    : page === 'catalog' && category && category !== 'all'
      ? {
          title: `${CATEGORY_LABELS[category]} — Каталог AMINA KIDS`,
          description: PAGE_META.catalog.description,
        }
      : PAGE_META[page];
  const image = product?.images?.[0] ? absoluteUrl(product.images[0]) : absoluteUrl('/catalog/look-main.jpg?v=2');

  document.title = meta.title;
  upsertMeta('name', 'description', meta.description);
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', canonical);
  upsertMeta('property', 'og:image', image);
  upsertMeta('property', 'og:type', product ? 'product' : 'website');
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', image);
  upsertCanonical(canonical);

  if (page === 'product' && product) {
    upsertJsonLd({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: product.id,
      description: product.description,
      image: product.images.map(absoluteUrl),
      brand: { '@type': 'Brand', name: SITE_NAME },
      category: product.subcategory,
      offers: {
        '@type': 'Offer',
        url: canonical,
        priceCurrency: 'TJS',
        price: product.price,
        availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
    });
  } else if (page === 'home') {
    upsertJsonLd({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: SITE_NAME,
      url: base,
      logo: absoluteUrl('/logo-bear.png'),
      image: image,
      sameAs: [
        'https://www.instagram.com/aminakids.store/',
        'https://t.me/tmrsmirzoeva',
      ],
    });
  } else {
    upsertJsonLd(null);
  }
}
