export const PENDING_PRODUCT_PHOTO = '/editorial/photo-pending.png';
export const MORNING_SET_ILLUSTRATION = '/catalog/morning-set.jpg';

const catalogIllustrations: Record<string, { name: RegExp; image: string }> = {
  'ak-001': { name: /нежное утро/i, image: MORNING_SET_ILLUSTRATION },
  'ak-004': { name: /^комбинезон$/i, image: '/catalog/teddy-sleeper.jpg' },
  'ak-005': { name: /с кружевом и фатином/i, image: '/catalog/lace-tulle-dress.jpg' },
  'ak-009': { name: /terry emoji/i, image: PENDING_PRODUCT_PHOTO },
};

export function getCatalogImages(id: string, name: string, images: string[]): string[] {
  const replacement = catalogIllustrations[id];
  if (replacement?.name.test(name.trim())) {
    // Keep uploaded product photos when the owner adds them.
    const productPhotos = images.filter((image) => !image.startsWith('https://images.unsplash.com/'));
    return productPhotos.length > 0 ? productPhotos : [replacement.image];
  }
  return images.length > 0 ? images : [PENDING_PRODUCT_PHOTO];
}

export function isCatalogIllustration(image: string | undefined): boolean {
  return image?.startsWith('/catalog/') ?? false;
}
