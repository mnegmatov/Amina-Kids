import { IMAGE_MANIFEST } from '../data/imageManifest.ts';

export interface OptimizedImageAttributes {
  srcSet?: string;
  width?: number;
  height?: number;
}

export function imageAttributes(source: string | null | undefined): OptimizedImageAttributes {
  if (!source) return {};
  const clean = source.split('?')[0].split('#')[0];
  const asset = IMAGE_MANIFEST[clean];
  if (!asset) return {};
  return {
    srcSet: asset.variants.map((variant) => `${variant.url} ${variant.width}w`).join(', '),
    width: asset.width,
    height: asset.height,
  };
}

const CATALOG_WEBP = /^(https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/product-images\/optimized-v1\/[a-f0-9]{24}-[a-f0-9]{12})\.webp$/;

export function catalogImageAttributes(source: string): OptimizedImageAttributes {
  const match = CATALOG_WEBP.exec(source);
  if (!match) return imageAttributes(source);
  return { srcSet: [360, 540, 800].map((width) => `${match[1]}-${width}.webp ${width}w`).join(', ') };
}
