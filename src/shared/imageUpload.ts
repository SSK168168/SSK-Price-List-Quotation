export const MAX_BACKORDER_IMAGES = Number.POSITIVE_INFINITY;
export const MAX_IMAGE_DATA_URL_LENGTH = 900_000;

export function sanitizeBackorderImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const isDataImage = /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed);
    const isHttpImage = /^https?:\/\//i.test(trimmed);
    if (!isDataImage && !isHttpImage) continue;
    if (isDataImage && trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) continue;
    if (!out.includes(trimmed)) {
      out.push(trimmed);
    }
    if (Number.isFinite(MAX_BACKORDER_IMAGES) && out.length >= MAX_BACKORDER_IMAGES) break;
  }
  return out;
}

/**
 * Extracts a Google Drive file ID from common Drive sharing/image URL formats.
 */
export function extractGoogleDriveFileId(url: string | undefined | null): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const pathMatch = raw.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,120})/i);
  if (pathMatch?.[1]) return pathMatch[1];
  const queryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/i);
  if (queryMatch?.[1] && /drive\.google\.com|googleusercontent\.com/i.test(raw)) {
    return queryMatch[1];
  }
  return null;
}

export function isGoogleDriveImageUrl(url: string | undefined | null): boolean {
  return Boolean(extractGoogleDriveFileId(url));
}

export function getGoogleDriveViewUrl(url: string): string {
  const fileId = extractGoogleDriveFileId(url);
  return fileId ? `https://drive.google.com/file/d/${fileId}/view` : url;
}

/**
 * Merges incoming backorder records while preserving existing local `images`
 * ONLY when an incoming record omits the `images` property altogether
 * (e.g., coming from an older deployed Apps Script or a Sheet missing the 'รูปภาพ' column).
 * When an incoming record explicitly includes `images: []`, clearing propagates cleanly.
 */
export function mergeBackordersPreservingOmittedImages<
  T extends { id: string; images?: string[] }
>(existing: readonly T[], incoming: readonly T[]): T[] {
  if (existing.length === 0 || incoming.length === 0) return [...incoming];
  const existingById = new Map<string, string[]>();
  for (const b of existing) {
    const key = String(b.id || '').trim();
    if (key && Array.isArray(b.images) && b.images.length > 0) {
      existingById.set(key, b.images);
    }
  }
  if (existingById.size === 0) return [...incoming];
  return incoming.map((b) => {
    if (Object.prototype.hasOwnProperty.call(b, 'images')) {
      return b;
    }
    const key = String(b.id || '').trim();
    const preserved = existingById.get(key);
    return preserved !== undefined ? { ...b, images: preserved } : b;
  });
}

export function compressImageFileToDataUrl(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<string> {
  const maxDimension = options?.maxDimension ?? 960;
  const quality = options?.quality ?? 0.72;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Empty image data'));
        return;
      }

      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(dataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        try {
          const naturalWidth = img.naturalWidth || img.width;
          const naturalHeight = img.naturalHeight || img.height;
          if (!naturalWidth || !naturalHeight) {
            resolve(dataUrl);
            return;
          }

          const renderScaled = (limit: number, q: number): string => {
            let width = naturalWidth;
            let height = naturalHeight;
            if (width > limit || height > limit) {
              const ratio = Math.min(limit / width, limit / height);
              width = Math.max(1, Math.round(width * ratio));
              height = Math.max(1, Math.round(height * ratio));
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              return dataUrl;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            return canvas.toDataURL('image/jpeg', q);
          };

          let compressed = renderScaled(maxDimension, quality);
          if (compressed.length > MAX_IMAGE_DATA_URL_LENGTH) {
            compressed = renderScaled(Math.min(maxDimension, 720), Math.min(quality, 0.6));
          }
          resolve(compressed);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
