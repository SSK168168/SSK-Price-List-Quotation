export const MAX_BACKORDER_IMAGES = 6;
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
    if (out.length >= MAX_BACKORDER_IMAGES) break;
  }
  return out;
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
