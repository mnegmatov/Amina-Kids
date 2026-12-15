import { IMAGE_MANIFEST } from '../data/imageManifest';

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
