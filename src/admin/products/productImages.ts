import { supabase } from '../../lib/supabase';

export const PRODUCT_IMAGES_BUCKET = 'product-images';

function getExtension(file: File): string {
  const fromType = file.type.split('/').pop()?.toLowerCase();
  if (fromType === 'jpeg') return 'jpg';
  if (fromType && /^(png|webp|avif)$/.test(fromType)) return fromType;

  return 'jpg';
}

/**
 * Uploads an admin product image to Supabase Storage and returns its public URL.
 * The bucket is public for storefront reads; uploads are protected by a
 * storage.objects INSERT policy limited to users present in admin_users.
 */
export async function uploadProductImage(file: File, productId: string): Promise<string> {
  const safeProductId = productId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const extension = getExtension(file);
  const path = `${safeProductId}/${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage.from(PRODUCT_IMAGES_BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    if (error.message?.toLowerCase().includes('row-level security')) {
      throw new Error(
        'Не удалось загрузить фото: Supabase Storage не разрешил загрузку. Проверьте RLS-политику для bucket product-images.'
      );
    }
    throw new Error(`Не удалось загрузить фото: ${error.message}`);
  }

  const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path);
  if (!data.publicUrl) {
    throw new Error('Фото загружено, но не удалось получить его публичный адрес.');
  }

  return data.publicUrl;
}

const PUBLIC_OBJECT_PREFIX = `/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/`;

export function extractProductImagePath(publicUrl: string | null | undefined): string | null {
  if (!publicUrl) return null;
  try {
    const url = new URL(publicUrl);
    const bucketUrl = new URL(supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl('').data.publicUrl);
    if (url.origin !== bucketUrl.origin || !url.pathname.startsWith(PUBLIC_OBJECT_PREFIX)) return null;
    return decodeURIComponent(url.pathname.slice(PUBLIC_OBJECT_PREFIX.length)) || null;
  } catch {
    return null;
  }
}

/**
 * Deletes a file from the product-images bucket ONLY after asking the database
 * whether any product, color gallery, collection, or shop look still references it.
 */
export async function deleteUnusedProductImage(publicUrl: string | null | undefined): Promise<boolean> {
  const path = extractProductImagePath(publicUrl);
  if (!path || !publicUrl) return false;

  const { data: unused, error: checkError } = await supabase.rpc('is_storage_image_unused', {
    p_url: publicUrl,
  });
  if (checkError || unused !== true) {
    return false;
  }

  const { error: removeError } = await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
  return !removeError;
}

/** Resolves the primary thumbnail URL for an admin product (matching storefront priority). */
export function getPrimaryProductImage(product: {
  images?: unknown;
  catalog_details?: {
    defaultColor?: string | null;
    galleries?: { color?: string | null; images?: unknown }[] | null;
  } | null;
} | null | undefined): string | null {
  if (!product) return null;
  const galleries = Array.isArray(product.catalog_details?.galleries)
    ? product.catalog_details.galleries
    : [];
  const defaultColor = product.catalog_details?.defaultColor?.trim();

  if (defaultColor) {
    const defaultGallery = galleries.find((g) => g?.color?.trim() === defaultColor);
    const firstDefault = Array.isArray(defaultGallery?.images)
      ? defaultGallery.images.find((url): url is string => typeof url === 'string' && url.trim().length > 0)
      : undefined;
    if (firstDefault) return firstDefault.trim();
  }

  for (const gallery of galleries) {
    const firstGalleryImg = Array.isArray(gallery?.images)
      ? gallery.images.find((url): url is string => typeof url === 'string' && url.trim().length > 0)
      : undefined;
    if (firstGalleryImg) return firstGalleryImg.trim();
  }

  if (Array.isArray(product.images)) {
    const firstCommon = product.images.find((url): url is string => typeof url === 'string' && url.trim().length > 0);
    if (firstCommon) return firstCommon.trim();
  }

  return null;
}

/** Collects every photo URL stored on an admin product (common + color galleries). */
export function collectProductPhotoUrls(product: {
  images?: unknown;
  catalog_details?: { galleries?: { images?: unknown }[] } | null;
} | null | undefined): string[] {
  if (!product) return [];
  const urls: string[] = [];
  if (Array.isArray(product.images)) {
    for (const url of product.images) {
      if (typeof url === 'string' && url.trim()) urls.push(url.trim());
    }
  }
  const galleries = product.catalog_details?.galleries ?? [];
  for (const gallery of galleries) {
    if (!Array.isArray(gallery?.images)) continue;
    for (const url of gallery.images) {
      if (typeof url === 'string' && url.trim()) urls.push(url.trim());
    }
  }
  return [...new Set(urls)];
}

/**
 * Deletes a list of public image URLs only when the database confirms no
 * product, color gallery, collection cover, or shop look still references
 * them. Never throws: cleanup failures must not hide a successful save.
 */
export async function deleteUnusedProductImages(urls: Array<string | null | undefined>): Promise<void> {
  const unique = [...new Set(urls.map((url) => (url ?? '').trim()).filter(Boolean))];
  for (const url of unique) {
    try {
      await deleteUnusedProductImage(url);
    } catch {
      /* best-effort cleanup */
    }
  }
}

/**
 * Force-removes a newly uploaded temporary object when its parent DB write fails
 * before any row ever referenced that URL.
 */
export async function removeOrphanUploadedImage(publicUrl: string | null | undefined): Promise<void> {
  const path = extractProductImagePath(publicUrl);
  if (!path) return;
  await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
}

export async function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      return { width: img.naturalWidth, height: img.naturalHeight };
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const PRODUCT_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif';
const PHOTO_MAX = 5 * 1024 * 1024;
const REENCODE_ABOVE = 450 * 1024;
const MAX_IMAGE_EDGE = 1600;

export async function prepareProductPhoto(file: File): Promise<File> {
  const heic = /^image\/hei[cf]$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
  const supported = /^image\/(jpeg|png|webp|avif)$/i.test(file.type);
  if (!heic && !supported) throw new Error('Выберите фото JPG, PNG, WebP, AVIF или HEIC.');
  if (file.size > 30 * 1024 * 1024) throw new Error('Фото слишком большое. Уменьшите файл и выберите его снова.');

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error(heic ? 'Этот браузер не открывает HEIC. Экспортируйте фото с iPhone в JPEG и выберите его снова.' : 'Не удалось прочитать изображение.');
    }
    const longestEdge = Math.max(image.naturalWidth, image.naturalHeight);
    if (!heic && file.size <= REENCODE_ABOVE && longestEdge <= MAX_IMAGE_EDGE) return file;
    const ratio = Math.min(1, MAX_IMAGE_EDGE / longestEdge);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Не удалось уменьшить фото в этом браузере.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
    if (!blob || blob.size > PHOTO_MAX) throw new Error('Не удалось уменьшить фото до 5 МБ.');
    if (blob.type !== 'image/webp') {
      if (!heic && file.size <= PHOTO_MAX) return file;
      throw new Error('Этот браузер не может сохранить оптимизированное фото. Выберите JPEG или WebP до 5 МБ.');
    }
    if (!heic && ratio === 1 && file.size < blob.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: blob.type });
  } finally {
    URL.revokeObjectURL(url);
  }
}
