import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { catalogImageAttributes } from '../lib/images.ts';
import { IMAGE_MANIFEST } from '../data/imageManifest.ts';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const PRIMARY_SITE = 'https://amina-kids.mnegmatov0211.workers.dev';

describe('Optimized storefront assets', () => {
  it('ships responsive WebP variants for every local manifest image', () => {
    const entries = Object.entries(IMAGE_MANIFEST);
    assert.ok(entries.length >= 19);
    for (const [source, asset] of entries) {
      assert.ok(existsSync(join(root, 'public', source)), `missing source ${source}`);
      assert.ok(asset.variants.length > 0);
      const widths = asset.variants.map((variant) => variant.width);
      assert.deepEqual(widths, [...widths].sort((a, b) => a - b));
      for (const variant of asset.variants) {
        assert.ok(variant.width <= asset.width);
        assert.ok(variant.height <= asset.height);
        assert.ok(existsSync(join(root, 'public', variant.url)), `missing variant ${variant.url}`);
        assert.ok(statSync(join(root, 'public', variant.url)).size > 0);
      }
    }
  });

  it('selects responsive versions only for managed catalog photos', () => {
    const source = 'https://project.supabase.co/storage/v1/object/public/product-images/optimized-v1/0123456789abcdef01234567-acde01234567.webp';
    const stem = source.slice(0, -5);
    assert.equal(catalogImageAttributes(source).srcSet, [360, 540, 800]
      .map((width) => `${stem}-${width}.webp ${width}w`).join(', '));
    assert.deepEqual(catalogImageAttributes(source.replace('/optimized-v1/', '/original/')), {});
    assert.deepEqual(catalogImageAttributes(source.replace('project.supabase.co', 'example.com')), {});
    assert.ok(catalogImageAttributes('/catalog/look-main.jpg').srcSet);
  });

  it('keeps the LCP hero and logo light', () => {
    assert.ok(statSync(join(root, 'public/catalog/look-main.jpg')).size < 90 * 1024);
    assert.ok(statSync(join(root, 'public/catalog/look-main-720.webp')).size < 30 * 1024);
    assert.ok(statSync(join(root, 'public/logo-bear.png')).size < 25 * 1024);
  });

  it('loads fonts locally and preloads the responsive hero', () => {
    const html = read('index.html');
    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    assert.match(html, /@font-face/);
    assert.match(html, /\/fonts\/playfair-display-cyrillic\.woff2/);
    assert.match(html, /\/fonts\/plus-jakarta-sans-latin\.woff2/);
    assert.match(html, /imagesrcset="[^"]*look-main-720\.webp 720w/);
    for (const font of [
      'public/fonts/playfair-display-cyrillic.woff2',
      'public/fonts/playfair-display-latin.woff2',
      'public/fonts/plus-jakarta-sans-latin.woff2',
    ]) {
      assert.ok(existsSync(join(root, font)), `missing ${font}`);
      assert.ok(statSync(join(root, font)).size < 60 * 1024);
    }
  });

  it('does not allow remote Google Fonts in either hosting CSP', () => {
    const headers = read('public/_headers');
    const worker = read('cloudflare/worker.mjs');
    for (const text of [headers, worker]) {
      assert.match(text, /font-src 'self' data:/);
      assert.doesNotMatch(text, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    }
  });
});

describe('Canonical domain and SEO assets', () => {
  it('uses the same primary domain everywhere', () => {
    const seo = read('src/lib/seo.ts');
    assert.match(seo, new RegExp(`DEFAULT_SITE_URL = '${PRIMARY_SITE.replace(/\./g, '\\.')}'`));
    const html = read('index.html');
    assert.match(html, new RegExp(`<link rel="canonical" href="${PRIMARY_SITE.replace(/\./g, '\\.')}/"`));
    assert.match(html, new RegExp(`property="og:url" content="${PRIMARY_SITE.replace(/\./g, '\\.')}/"`));
    assert.match(html, new RegExp(`"url":"${PRIMARY_SITE.replace(/\./g, '\\.')}/"`));
    assert.equal(
      read('public/robots.txt').trim().split('\n').find((line) => line.startsWith('Sitemap:')),
      `Sitemap: ${PRIMARY_SITE}/sitemap.xml`,
    );
    const sitemap = read('public/sitemap.xml');
    const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    assert.ok(locations.length >= 9);
    for (const location of locations) {
      assert.ok(location.startsWith(`${PRIMARY_SITE}/`), `unexpected sitemap URL ${location}`);
    }
    assert.match(read('.env.example'), new RegExp(`VITE_SITE_URL=${PRIMARY_SITE.replace(/\./g, '\\.')}`));
    assert.match(read('HOSTING.md'), new RegExp(PRIMARY_SITE.replace(/\./g, '\\.')));
  });
});
