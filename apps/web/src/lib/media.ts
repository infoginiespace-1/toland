/**
 * TOLAND Storefront Universal Media URL Resolver
 * Resolves any image/media path into a fully qualified, loadable URL.
 * Supports:
 * 1. Full external URLs (e.g. Unsplash, CDN, HTTPS): returned as-is
 * 2. Supabase Storage relative paths (e.g. 'catalog/123-image.jpg', 'products/...'):
 *    automatically prepends public storage bucket endpoint.
 * 3. Base64 data URLs: returned as-is
 */

export function getMediaUrl(
  path?: string | null,
  bucket: 'product-images' | 'banners' | 'uploads' = 'product-images'
): string {
  if (!path) return '';

  const trimmed = path.trim();
  if (!trimmed) return '';

  // Already a full web URL, data URL, or blob
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  // Supabase project URL (defaults to production instance)
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://uuqnczklpmfvscrpziet.supabase.co';

  // Clean leading slash if any
  const cleanPath = trimmed.replace(/^\/+/, '');

  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${cleanPath}`;
}
