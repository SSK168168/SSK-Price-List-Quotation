export type ImageExportFormat = 'jpeg' | 'png';
export type SaveExportMode = 'folder' | 'save-as' | 'download';

export interface SaveFilePickerType {
  description?: string;
  accept: Record<string, string[]>;
}

export interface SaveFilePickerOptions {
  id?: string;
  suggestedName?: string;
  startIn?: string | FileHandleLike | DirectoryHandleLike;
  types?: SaveFilePickerType[];
}

export interface DirectoryPickerOptions {
  id?: string;
  mode?: 'read' | 'readwrite';
  startIn?: string | FileHandleLike | DirectoryHandleLike;
}

export interface WritableFileLike {
  write: (data: Blob | ArrayBuffer | Uint8Array | string) => Promise<void>;
  close: () => Promise<void>;
}

export interface FileHandleLike {
  name?: string;
  createWritable: () => Promise<WritableFileLike>;
}

export interface DirectoryHandleLike {
  name: string;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FileHandleLike>;
}

export type SavedHandleLike = FileHandleLike | DirectoryHandleLike;

export interface ExportHandleStore {
  getLastHandle: () => Promise<SavedHandleLike | null>;
  setLastHandle: (handle: SavedHandleLike) => Promise<void>;
  clearLastHandle?: () => Promise<void>;
}

export type ShowSaveFilePickerFn = (options?: SaveFilePickerOptions) => Promise<FileHandleLike>;
export type ShowDirectoryPickerFn = (
  options?: DirectoryPickerOptions
) => Promise<DirectoryHandleLike>;

export interface SaveImageResult {
  status: 'saved' | 'cancelled' | 'blocked';
  method?: 'directory-picker' | 'save-picker' | 'download';
  fileName?: string;
  folderName?: string;
  reason?: 'iframe-restricted' | 'unsupported';
  errorMessage?: string;
}

export function getExportExtension(format: ImageExportFormat): 'jpg' | 'png' {
  return format === 'png' ? 'png' : 'jpg';
}

export function getExportMimeType(format: ImageExportFormat): 'image/jpeg' | 'image/png' {
  return format === 'png' ? 'image/png' : 'image/jpeg';
}

export function sanitizeExportFilename(rawName: string, fallback = 'quotation'): string {
  const withoutExt = rawName.trim().replace(/\.(jpe?g|png)$/i, '');
  const cleaned = withoutExt
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return cleaned || fallback;
}

export function buildExportFilename(
  rawName: string,
  format: ImageExportFormat,
  fallback = 'quotation'
): string {
  const base = sanitizeExportFilename(rawName, fallback);
  return `${base}.${getExportExtension(format)}`;
}

/**
 * Builds the default filename/document title for quotation image & PDF exports
 * using ONLY the quotation number and customer name (excluding address/tax/phone).
 */
export function buildQuotationExportTitle(
  quoteNumber?: string | null,
  customerName?: string | null,
  fallback = 'QT'
): string {
  const qNum = String(quoteNumber || '').trim();
  const cName = String(customerName || '').trim();
  const combined = [qNum, cName].filter(Boolean).join(' ');
  return sanitizeExportFilename(combined, fallback);
}

export function printWithQuotationTitle(
  quoteNumber?: string | null,
  customerName?: string | null
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const exportTitle = buildQuotationExportTitle(quoteNumber, customerName, 'QT');
  const prevTitle = document.title;
  document.title = exportTitle;

  let restored = false;
  let restoreTimer: number | null = null;
  const restore = () => {
    if (restored) return;
    restored = true;
    if (restoreTimer !== null) {
      window.clearTimeout(restoreTimer);
      restoreTimer = null;
    }
    document.title = prevTitle;
    window.removeEventListener('afterprint', restore);
  };

  window.addEventListener('afterprint', restore);
  try {
    window.print();
  } finally {
    restoreTimer = window.setTimeout(restore, 1500);
  }
}

export function parseImageExportDataUrl(dataUrl: string): {
  mimeType: 'image/jpeg' | 'image/png';
  base64: string;
} | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64) return null;
  return { mimeType, base64 };
}

export function buildSafeContentDisposition(filename: string, fallback = 'quotation.jpg'): string {
  const cleaned = String(filename || '')
    .replace(/[\r\n"\\]+/g, '_')
    .trim() || fallback;
  const asciiFallback =
    cleaned
      .replace(/[^\x20-\x7E]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || fallback;
  const encodedUtf8 = encodeURIComponent(cleaned).replace(
    /['()*!]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid data URL');
  }
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mimeType = mimeMatch?.[1] || 'application/octet-stream';

  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

function isSecurityOrIframeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as { name?: unknown }).name || '');
  const message = String((err as { message?: unknown }).message || '').toLowerCase();
  return (
    name === 'SecurityError' ||
    message.includes('cross origin') ||
    message.includes('cross-origin') ||
    message.includes('sub frame') ||
    message.includes('subframe')
  );
}

const EXPORT_HANDLE_DB = 'ssk-export-prefs';
const EXPORT_HANDLE_STORE = 'handles';
const LAST_IMAGE_HANDLE_KEY = 'last-image-location';
const EXPORT_PICKER_ID = 'ssk-quotation-image';

let inMemoryLastHandle: SavedHandleLike | null = null;

function openExportPrefsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(EXPORT_HANDLE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(EXPORT_HANDLE_STORE)) {
          db.createObjectStore(EXPORT_HANDLE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export const defaultExportHandleStore: ExportHandleStore = {
  async getLastHandle(): Promise<SavedHandleLike | null> {
    if (inMemoryLastHandle) return inMemoryLastHandle;
    const db = await openExportPrefsDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(EXPORT_HANDLE_STORE, 'readonly');
        const store = tx.objectStore(EXPORT_HANDLE_STORE);
        const req = store.get(LAST_IMAGE_HANDLE_KEY);
        req.onsuccess = () => {
          const val = (req.result as SavedHandleLike | undefined) || null;
          inMemoryLastHandle = val;
          resolve(val);
        };
        req.onerror = () => resolve(null);
        tx.oncomplete = () => db.close();
      } catch {
        db.close();
        resolve(null);
      }
    });
  },
  async setLastHandle(handle: SavedHandleLike): Promise<void> {
    inMemoryLastHandle = handle;
    const db = await openExportPrefsDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(EXPORT_HANDLE_STORE, 'readwrite');
        const store = tx.objectStore(EXPORT_HANDLE_STORE);
        store.put(handle, LAST_IMAGE_HANDLE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },
  async clearLastHandle(): Promise<void> {
    inMemoryLastHandle = null;
    const db = await openExportPrefsDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(EXPORT_HANDLE_STORE, 'readwrite');
        const store = tx.objectStore(EXPORT_HANDLE_STORE);
        store.delete(LAST_IMAGE_HANDLE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },
};

export interface SavePickerCapabilities {
  hasDirectoryPicker: boolean;
  hasSaveFilePicker: boolean;
  isInIframe: boolean;
}

export function detectSavePickerCapabilities(
  win?: Partial<
    Window & {
      showDirectoryPicker?: ShowDirectoryPickerFn;
      showSaveFilePicker?: ShowSaveFilePickerFn;
    }
  >
): SavePickerCapabilities {
  const target =
    win ||
    (typeof window !== 'undefined'
      ? (window as Window & {
          showDirectoryPicker?: ShowDirectoryPickerFn;
          showSaveFilePicker?: ShowSaveFilePickerFn;
        })
      : undefined);

  let isInIframe = false;
  try {
    if (target && 'self' in target && 'top' in target) {
      isInIframe = target.self !== target.top;
    }
  } catch {
    isInIframe = true;
  }

  return {
    hasDirectoryPicker: typeof target?.showDirectoryPicker === 'function',
    hasSaveFilePicker: typeof target?.showSaveFilePicker === 'function',
    isInIframe,
  };
}

/**
 * Opens the system save/folder picker starting from the last saved folder when available,
 * and remembers the newly selected location for subsequent saves.
 */
export async function saveImageWithPrompt(params: {
  filename: string;
  format: ImageExportFormat;
  mode: SaveExportMode;
  getBlob: () => Promise<Blob>;
  showDirectoryPicker?: ShowDirectoryPickerFn;
  showSaveFilePicker?: ShowSaveFilePickerFn;
  triggerDownload: (blob: Blob, filename: string) => void | Promise<void>;
  handleStore?: ExportHandleStore;
}): Promise<SaveImageResult> {
  const {
    filename,
    format,
    mode,
    getBlob,
    showDirectoryPicker,
    showSaveFilePicker,
    triggerDownload,
    handleStore = defaultExportHandleStore,
  } = params;
  const mimeType = getExportMimeType(format);
  const ext = `.${getExportExtension(format)}`;

  if (mode === 'download') {
    const blob = await getBlob();
    await triggerDownload(blob, filename);
    return {
      status: 'saved',
      method: 'download',
      fileName: filename,
    };
  }

  let rememberedHandle: SavedHandleLike | null = null;
  try {
    rememberedHandle = await handleStore.getLastHandle();
  } catch {
    rememberedHandle = null;
  }

  // 1. Folder Picker mode: invoke window.showDirectoryPicker starting in last remembered folder
  if (mode === 'folder' && typeof showDirectoryPicker === 'function') {
    const invokeDirPicker = async (startIn: string | SavedHandleLike) =>
      showDirectoryPicker({
        id: EXPORT_PICKER_ID,
        mode: 'readwrite',
        startIn,
      });

    try {
      let dirHandle: DirectoryHandleLike;
      try {
        dirHandle = await invokeDirPicker(rememberedHandle || 'pictures');
      } catch (err) {
        if (rememberedHandle && !isAbortError(err) && !isSecurityOrIframeError(err)) {
          await handleStore.clearLastHandle?.().catch(() => {});
          dirHandle = await invokeDirPicker('pictures');
        } else {
          throw err;
        }
      }

      const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
      const blob = await getBlob();
      const writable = await fileHandle.createWritable();
      try {
        await writable.write(blob);
      } finally {
        await writable.close();
      }
      await handleStore.setLastHandle(dirHandle).catch(() => {});
      return {
        status: 'saved',
        method: 'directory-picker',
        folderName: dirHandle.name,
        fileName: fileHandle.name || filename,
      };
    } catch (err) {
      if (isAbortError(err)) {
        return { status: 'cancelled' };
      }
      if (isSecurityOrIframeError(err)) {
        return {
          status: 'blocked',
          reason: 'iframe-restricted',
          errorMessage: err instanceof Error ? err.message : String(err),
        };
      }
      // If directory picker fails for other capability reasons and save-file picker exists, try save-file picker below
      if (typeof showSaveFilePicker !== 'function') {
        throw err;
      }
    }
  }

  // 2. Save As File Picker: opens in the last saved folder when remembered
  if (typeof showSaveFilePicker === 'function') {
    const invokeSavePicker = async (startIn: string | SavedHandleLike) =>
      showSaveFilePicker({
        id: EXPORT_PICKER_ID,
        suggestedName: filename,
        startIn,
        types: [
          {
            description: format === 'png' ? 'PNG Image' : 'JPEG Image',
            accept: { [mimeType]: [ext] },
          },
        ],
      });

    try {
      let handle: FileHandleLike;
      try {
        handle = await invokeSavePicker(rememberedHandle || 'pictures');
      } catch (err) {
        if (rememberedHandle && !isAbortError(err) && !isSecurityOrIframeError(err)) {
          await handleStore.clearLastHandle?.().catch(() => {});
          handle = await invokeSavePicker('pictures');
        } else {
          throw err;
        }
      }

      const blob = await getBlob();
      const writable = await handle.createWritable();
      try {
        await writable.write(blob);
      } finally {
        await writable.close();
      }
      await handleStore.setLastHandle(handle).catch(() => {});
      return {
        status: 'saved',
        method: 'save-picker',
        fileName: handle.name || filename,
      };
    } catch (err) {
      if (isAbortError(err)) {
        return { status: 'cancelled' };
      }
      if (isSecurityOrIframeError(err)) {
        return {
          status: 'blocked',
          reason: 'iframe-restricted',
          errorMessage: err instanceof Error ? err.message : String(err),
        };
      }
      throw err;
    }
  }

  return {
    status: 'blocked',
    reason: 'unsupported',
  };
}

/**
 * Robust wrapper that always falls back to standard browser download if showSaveFilePicker / showDirectoryPicker is blocked or unsupported.
 */
export async function saveBlobWithFilePickerOrDownload(params: {
  filename: string;
  format: ImageExportFormat;
  getBlob: () => Promise<Blob>;
  showDirectoryPicker?: ShowDirectoryPickerFn;
  showSaveFilePicker?: ShowSaveFilePickerFn;
  triggerDownload: (blob: Blob, filename: string) => void | Promise<void>;
}): Promise<SaveImageResult> {
  try {
    const res = await saveImageWithPrompt({
      ...params,
      mode: params.showSaveFilePicker || params.showDirectoryPicker ? 'save-as' : 'download',
    });
    if (res.status === 'saved' || res.status === 'cancelled') {
      return res;
    }
  } catch {
    // fall back to download
  }

  // Fallback direct download
  const blob = await params.getBlob();
  await params.triggerDownload(blob, params.filename);
  return {
    status: 'saved',
    method: 'download',
    fileName: params.filename,
  };
}

export interface NavigatorShareLike {
  canShare?: (data?: { files?: File[]; title?: string }) => boolean;
  share?: (data: { files?: File[]; title?: string }) => Promise<void>;
}

/**
 * Checks whether the current browser/device supports sharing image files via the
 * native Share Sheet (e.g. iPhone/iPad Safari & standalone PWA "Save Image" to Photos).
 */
export function canShareImageFiles(nav?: NavigatorShareLike | null): boolean {
  const target =
    nav ?? (typeof navigator !== 'undefined' ? (navigator as NavigatorShareLike) : null);
  if (!target || typeof target.share !== 'function') return false;
  if (typeof target.canShare !== 'function') return false;
  try {
    if (typeof File === 'undefined') return false;
    const probe = new File([new Uint8Array([0])], 'probe.jpg', { type: 'image/jpeg' });
    return Boolean(target.canShare({ files: [probe] }));
  } catch {
    return false;
  }
}

