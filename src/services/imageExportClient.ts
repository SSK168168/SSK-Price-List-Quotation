import { toJpeg, toPng } from 'html-to-image';
import { createServerExportDownloadUrl } from './api';
import { dataUrlToBlob, type ImageExportFormat } from '../shared/exportImage';

export const EXPORT_STYLE_PROPERTIES = [
  'display',
  'box-sizing',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'overflow',
  'overflow-x',
  'overflow-y',
  'visibility',
  'opacity',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'justify-content',
  'align-items',
  'align-self',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'table-layout',
  'border-collapse',
  'border-spacing',
  'vertical-align',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'background-color',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant-numeric',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration-line',
  'white-space',
  'word-break',
  'overflow-wrap',
  'object-fit',
  'transform',
  'fill',
  'stroke',
];

export async function renderElementToImageAsset(
  target: HTMLElement,
  format: ImageExportFormat
): Promise<{ dataUrl: string; blob: Blob }> {
  const renderFn = format === 'png' ? toPng : toJpeg;
  const baseOptions = {
    quality: 0.94,
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    cacheBust: false,
    includeStyleProperties: EXPORT_STYLE_PROPERTIES,
  };
  let dataUrl: string;
  try {
    dataUrl = await renderFn(target, {
      ...baseOptions,
      skipFonts: false,
    });
  } catch {
    dataUrl = await renderFn(target, {
      ...baseOptions,
      skipFonts: true,
    });
  }

  const blob = dataUrlToBlob(dataUrl);
  if (!blob || blob.size === 0) {
    throw new Error('Generated image is empty');
  }
  return { dataUrl, blob };
}

function clickDownloadAnchor(href: string, downloadName: string): void {
  const link = document.createElement('a');
  link.download = downloadName;
  link.href = href;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    link.remove();
  }, 300);
}

export async function triggerExportBlobDownload(
  blob: Blob,
  downloadName: string,
  dataUrlHint?: string
): Promise<void> {
  const dataUrl = dataUrlHint || '';
  if (dataUrl) {
    const serverUrl = await createServerExportDownloadUrl(dataUrl, downloadName);
    if (serverUrl) {
      clickDownloadAnchor(serverUrl, downloadName);
      return;
    }
  }

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blobUrl = URL.createObjectURL(blob);
    clickDownloadAnchor(blobUrl, downloadName);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }

  if (dataUrl) {
    clickDownloadAnchor(dataUrl, downloadName);
    return;
  }

  throw new Error('Automatic download unsupported');
}
