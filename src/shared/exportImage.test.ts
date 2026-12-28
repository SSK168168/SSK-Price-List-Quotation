import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExportFilename,
  buildQuotationExportTitle,
  buildSafeContentDisposition,
  canShareImageFiles,
  dataUrlToBlob,
  detectSavePickerCapabilities,
  getExportMimeType,
  parseImageExportDataUrl,
  sanitizeExportFilename,
  saveBlobWithFilePickerOrDownload,
  saveImageWithPrompt,
  type SavedHandleLike,
} from './exportImage';

test('sanitizeExportFilename strips invalid chars and duplicate image extensions', () => {
  assert.equal(sanitizeExportFilename('QT6912001.jpg'), 'QT6912001');
  assert.equal(sanitizeExportFilename('  QT/69:12*001.PNG  '), 'QT_69_12_001');
  assert.equal(sanitizeExportFilename('   ...   ', 'QT-DEFAULT'), 'QT-DEFAULT');
});

test('buildQuotationExportTitle combines quote number and customer name cleanly', () => {
  assert.equal(
    buildQuotationExportTitle('QT6912001', 'บจก. สยามฮาร์ดแวร์'),
    'QT6912001 บจก. สยามฮาร์ดแวร์'
  );
  assert.equal(
    buildQuotationExportTitle('QT6912/002', '  ร้าน A:B*C  '),
    'QT6912_002 ร้าน A_B_C'
  );
  assert.equal(buildQuotationExportTitle('QT6912003', ''), 'QT6912003');
  assert.equal(buildQuotationExportTitle('', 'ร้านทดสอบ'), 'ร้านทดสอบ');
  assert.equal(buildQuotationExportTitle('', ''), 'QT');
});

test('buildExportFilename produces clean extension matching selected format', () => {
  assert.equal(buildExportFilename('QT6912001.png', 'jpeg'), 'QT6912001.jpg');
  assert.equal(buildExportFilename('QT6912001', 'png'), 'QT6912001.png');
  assert.equal(getExportMimeType('jpeg'), 'image/jpeg');
  assert.equal(getExportMimeType('png'), 'image/png');
});

test('dataUrlToBlob decodes base64 payload with expected mime type', async () => {
  const sample = 'data:image/jpeg;base64,' + Buffer.from('hello-ssk').toString('base64');
  const blob = dataUrlToBlob(sample);
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(await blob.text(), 'hello-ssk');
});

test('parseImageExportDataUrl validates jpeg/png base64 URLs cleanly', () => {
  const okJpg = parseImageExportDataUrl('data:image/jpeg;base64,AQID');
  assert.deepEqual(okJpg, { mimeType: 'image/jpeg', base64: 'AQID' });

  const okPng = parseImageExportDataUrl('data:image/png;base64,AQID');
  assert.deepEqual(okPng, { mimeType: 'image/png', base64: 'AQID' });

  assert.equal(parseImageExportDataUrl('data:text/html;base64,PGI+'), null);
  assert.equal(parseImageExportDataUrl('javascript:alert(1)'), null);
});

test('buildSafeContentDisposition formats ASCII fallback and UTF-8 Thai filename safely', () => {
  const header = buildSafeContentDisposition('QT6912018 "เพิ่มพูน"\r\n.jpg');
  assert.ok(header.startsWith('attachment; filename="QT6912018'));
  assert.ok(!header.includes('\r') && !header.includes('\n'));
  assert.ok(header.includes("filename*=UTF-8''QT6912018"));
});

test('saveImageWithPrompt mode=folder opens showDirectoryPicker fresh EVERY time and remembers last folder', async () => {
  let pickerCalls = 0;
  let writtenBytes = 0;
  let savedHandle: SavedHandleLike | null = null;
  const folders = ['Quotations-Jan', 'Quotations-Feb'];
  const createdHandles: SavedHandleLike[] = [];

  for (let i = 0; i < 2; i += 1) {
    const result = await saveImageWithPrompt({
      filename: `QT691200${i + 1}.jpg`,
      format: 'jpeg',
      mode: 'folder',
      handleStore: {
        getLastHandle: async () => savedHandle,
        setLastHandle: async (h) => {
          savedHandle = h;
        },
        clearLastHandle: async () => {
          savedHandle = null;
        },
      },
      showDirectoryPicker: async (opts) => {
        assert.equal(opts?.mode, 'readwrite');
        assert.equal(opts?.startIn, i === 0 ? 'pictures' : createdHandles[0]);
        const folderName = folders[pickerCalls++];
        const dirHandle = {
          name: folderName,
          getFileHandle: async (name: string, createOpts?: { create?: boolean }) => {
            assert.equal(createOpts?.create, true);
            return {
              name,
              createWritable: async () => ({
                write: async (data: unknown) => {
                  writtenBytes = data instanceof Blob ? data.size : 0;
                },
                close: async () => undefined,
              }),
            };
          },
        };
        createdHandles.push(dirHandle);
        return dirHandle;
      },
      getBlob: async () => new Blob(['folder-bytes'], { type: 'image/jpeg' }),
      triggerDownload: () => {
        throw new Error('Should not trigger fallback download when folder picker succeeds');
      },
    });

    assert.equal(writtenBytes, 12);
    assert.deepEqual(result, {
      status: 'saved',
      method: 'directory-picker',
      folderName: folders[i],
      fileName: `QT691200${i + 1}.jpg`,
    });
  }

  assert.equal(pickerCalls, 2);
});

test('saveImageWithPrompt returns cancelled on AbortError without falling back to download', async () => {
  let getBlobCalled = false;
  let downloadCalled = false;

  const result = await saveImageWithPrompt({
    filename: 'QT6912001.png',
    format: 'png',
    mode: 'folder',
    showDirectoryPicker: async () => {
      const err = new Error('The user aborted a request.');
      err.name = 'AbortError';
      throw err;
    },
    getBlob: async () => {
      getBlobCalled = true;
      return new Blob(['x'], { type: 'image/png' });
    },
    triggerDownload: () => {
      downloadCalled = true;
    },
  });

  assert.equal(getBlobCalled, false);
  assert.equal(downloadCalled, false);
  assert.deepEqual(result, { status: 'cancelled' });
});

test('saveImageWithPrompt returns blocked/iframe-restricted on SecurityError instead of silent download', async () => {
  let downloadCalled = false;

  const result = await saveImageWithPrompt({
    filename: 'QT6912001.jpg',
    format: 'jpeg',
    mode: 'folder',
    showDirectoryPicker: async () => {
      const err = new Error('Cross origin sub frames are not allowed to show a file picker.');
      err.name = 'SecurityError';
      throw err;
    },
    showSaveFilePicker: async () => {
      throw new Error('Should not even run when directory picker already hit SecurityError');
    },
    getBlob: async () => new Blob(['jpg-data'], { type: 'image/jpeg' }),
    triggerDownload: () => {
      downloadCalled = true;
    },
  });

  assert.equal(downloadCalled, false);
  assert.equal(result.status, 'blocked');
  assert.equal(result.reason, 'iframe-restricted');
});

test('saveImageWithPrompt falls back to showSaveFilePicker when showDirectoryPicker is unavailable', async () => {
  const result = await saveImageWithPrompt({
    filename: 'QT6912001.png',
    format: 'png',
    mode: 'folder',
    showDirectoryPicker: undefined,
    showSaveFilePicker: async (opts) => {
      assert.equal(opts?.suggestedName, 'QT6912001.png');
      return {
        name: 'PickedViaSaveAs.png',
        createWritable: async () => ({
          write: async () => undefined,
          close: async () => undefined,
        }),
      };
    },
    getBlob: async () => new Blob(['png'], { type: 'image/png' }),
    triggerDownload: () => undefined,
  });

  assert.deepEqual(result, {
    status: 'saved',
    method: 'save-picker',
    fileName: 'PickedViaSaveAs.png',
  });
});

test('saveImageWithPrompt returns unsupported when no picker API exists, and supports explicit download mode', async () => {
  const blocked = await saveImageWithPrompt({
    filename: 'QT6912001.jpg',
    format: 'jpeg',
    mode: 'folder',
    getBlob: async () => new Blob(['x']),
    triggerDownload: () => undefined,
  });
  assert.deepEqual(blocked, { status: 'blocked', reason: 'unsupported' });

  let downloaded = '';
  const dl = await saveImageWithPrompt({
    filename: 'QT6912001.jpg',
    format: 'jpeg',
    mode: 'download',
    getBlob: async () => new Blob(['x']),
    triggerDownload: (_blob, name) => {
      downloaded = name;
    },
  });
  assert.equal(downloaded, 'QT6912001.jpg');
  assert.deepEqual(dl, {
    status: 'saved',
    method: 'download',
    fileName: 'QT6912001.jpg',
  });
});

test('detectSavePickerCapabilities detects iframe and picker availability cleanly', () => {
  const selfWin = {} as Window & typeof globalThis;
  const topWin = {} as Window;
  const caps = detectSavePickerCapabilities({
    self: selfWin,
    top: topWin,
    showDirectoryPicker: async () => ({
      name: 'dir',
      getFileHandle: async () => ({
        createWritable: async () => ({ write: async () => undefined, close: async () => undefined }),
      }),
    }),
  });
  assert.equal(caps.isInIframe, true);
  assert.equal(caps.hasDirectoryPicker, true);
  assert.equal(caps.hasSaveFilePicker, false);
});

test('saveBlobWithFilePickerOrDownload legacy wrapper preserves fallback download on SecurityError', async () => {
  let downloadedName = '';
  const result = await saveBlobWithFilePickerOrDownload({
    filename: 'QT6912001.png',
    format: 'png',
    showSaveFilePicker: async () => {
      const err = new Error('Cross origin sub frames are not allowed');
      err.name = 'SecurityError';
      throw err;
    },
    getBlob: async () => new Blob(['png-data'], { type: 'image/png' }),
    triggerDownload: (_blob, name) => {
      downloadedName = name;
    },
  });

  assert.equal(downloadedName, 'QT6912001.png');
  assert.deepEqual(result, {
    status: 'saved',
    method: 'download',
    fileName: 'QT6912001.png',
  });
});

test('saveImageWithPrompt remembers last saved handle via handleStore and retries default on stale error', async () => {
  let savedHandle: SavedHandleLike | null = null;
  let clearedCount = 0;
  const startInHistory: unknown[] = [];
  const handleStore = {
    getLastHandle: async () => savedHandle,
    setLastHandle: async (handle: SavedHandleLike) => {
      savedHandle = handle;
    },
    clearLastHandle: async () => {
      clearedCount += 1;
      savedHandle = null;
    },
  };

  const firstDir = {
    name: 'Quotations-2026',
    getFileHandle: async (name: string) => ({
      name,
      createWritable: async () => ({ write: async () => undefined, close: async () => undefined }),
    }),
  };

  const res1 = await saveImageWithPrompt({
    filename: 'QT1.jpg',
    format: 'jpeg',
    mode: 'folder',
    handleStore,
    showDirectoryPicker: async (opts) => {
      startInHistory.push(opts?.startIn);
      assert.equal(opts?.id, 'ssk-quotation-image');
      return firstDir;
    },
    getBlob: async () => new Blob(['a'], { type: 'image/jpeg' }),
    triggerDownload: () => undefined,
  });
  assert.equal(res1.status, 'saved');
  assert.equal(startInHistory[0], 'pictures');
  assert.equal(savedHandle, firstDir);

  // Second save should start in the remembered folder handle
  const res2 = await saveImageWithPrompt({
    filename: 'QT2.jpg',
    format: 'jpeg',
    mode: 'folder',
    handleStore,
    showDirectoryPicker: async (opts) => {
      startInHistory.push(opts?.startIn);
      return firstDir;
    },
    getBlob: async () => new Blob(['b'], { type: 'image/jpeg' }),
    triggerDownload: () => undefined,
  });
  assert.equal(res2.status, 'saved');
  assert.equal(startInHistory[1], firstDir);

  // Stale handle throwing a non-Abort/non-Security error retries once with 'pictures'
  let staleTries = 0;
  const res3 = await saveImageWithPrompt({
    filename: 'QT3.jpg',
    format: 'jpeg',
    mode: 'folder',
    handleStore,
    showDirectoryPicker: async (opts) => {
      staleTries += 1;
      startInHistory.push(opts?.startIn);
      if (staleTries === 1 && opts?.startIn === firstDir) {
        throw new Error('Handle no longer exists');
      }
      return firstDir;
    },
    getBlob: async () => new Blob(['c'], { type: 'image/jpeg' }),
    triggerDownload: () => undefined,
  });
  assert.equal(res3.status, 'saved');
  assert.equal(startInHistory[2], firstDir);
  assert.equal(startInHistory[3], 'pictures');
});

test('canShareImageFiles detects native image file sharing cleanly', () => {
  assert.equal(canShareImageFiles({}), false);
  assert.equal(
    canShareImageFiles({
      share: async () => undefined,
      canShare: () => false,
    }),
    false
  );
  assert.equal(
    canShareImageFiles({
      share: async () => undefined,
      canShare: (data) => Boolean(data?.files?.length),
    }),
    true
  );
  assert.equal(
    canShareImageFiles({
      share: async () => undefined,
      canShare: () => {
        throw new Error('Not supported');
      },
    }),
    false
  );
});

