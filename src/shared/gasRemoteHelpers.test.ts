import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGitHubAppUrlWithGas,
  computeGitHubPagesAppUrl,
  extractGasExecUrlFromSearch,
  isLikelyStaticHost,
  normalizeBasePath,
  resolvePublicAssetUrl,
} from './gasRemoteHelpers';

test('normalizeBasePath normalizes empty, slash, and repo subpath cleanly', () => {
  assert.equal(normalizeBasePath(''), '/');
  assert.equal(normalizeBasePath('/'), '/');
  assert.equal(normalizeBasePath('ssk-quote'), '/ssk-quote/');
  assert.equal(normalizeBasePath('/ssk-quote/'), '/ssk-quote/');
});

test('resolvePublicAssetUrl keeps root paths for GAS and prefixes repo subpath for GitHub Pages', () => {
  assert.equal(
    resolvePublicAssetUrl('/assets/aistudio/logo.jpg', '/'),
    '/assets/aistudio/logo.jpg'
  );
  assert.equal(
    resolvePublicAssetUrl('/assets/aistudio/logo.jpg', '/ssk-quote/'),
    '/ssk-quote/assets/aistudio/logo.jpg'
  );
  assert.equal(
    resolvePublicAssetUrl('data:image/png;base64,ABC', '/ssk-quote/'),
    'data:image/png;base64,ABC'
  );
});

test('isLikelyStaticHost identifies GitHub Pages and static hosts without affecting localhost', () => {
  assert.equal(isLikelyStaticHost('myorg.github.io'), true);
  assert.equal(isLikelyStaticHost('ssk-quote.pages.dev'), true);
  assert.equal(isLikelyStaticHost('localhost'), false);
  assert.equal(isLikelyStaticHost('ais-dev-123.run.app'), false);
});

test('extractGasExecUrlFromSearch and buildGitHubAppUrlWithGas handle valid and invalid URLs', () => {
  const execUrl = 'https://script.google.com/macros/s/AKfycb123/exec';
  assert.equal(
    extractGasExecUrlFromSearch(`?gas=${encodeURIComponent(`${execUrl}?foo=bar`)}`),
    execUrl
  );
  assert.equal(extractGasExecUrlFromSearch('?gas=https://evil.com/exec'), null);

  assert.equal(
    computeGitHubPagesAppUrl('https://ssk.github.io', '/ssk-quote/'),
    'https://ssk.github.io/ssk-quote/'
  );
  assert.equal(
    buildGitHubAppUrlWithGas('https://ssk.github.io/ssk-quote/', execUrl),
    `https://ssk.github.io/ssk-quote/?gas=${encodeURIComponent(execUrl)}`
  );
});
