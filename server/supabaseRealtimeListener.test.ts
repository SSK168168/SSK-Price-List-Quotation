import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGasPushSecret, verifyGasWebhookSecret } from './gasPushSecret.ts';
import {
  buildSupabaseRealtimeWsUrl,
  extractSupabaseConfigFromIndexHtml,
  isGoogleSheetsBroadcast,
  normalizePhoenixPostgresChange,
  rememberBoundedSet,
} from './supabaseRealtimeListener.ts';

test('extractSupabaseConfigFromIndexHtml parses valid Supabase config and ignores placeholders', () => {
  const validHtml = `
    <script>
      const SUPABASE_URL = 'https://trbocucwmaxlrgqzcslf.supabase.co';
      const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validtokenpayload12345';
    </script>
  `;
  assert.deepEqual(extractSupabaseConfigFromIndexHtml(validHtml), {
    url: 'https://trbocucwmaxlrgqzcslf.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validtokenpayload12345',
  });

  const placeholderHtml = `
    <script>
      const SUPABASE_URL = 'https://YOUR_PROJECT_ID.supabase.co';
      const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
    </script>
  `;
  assert.equal(extractSupabaseConfigFromIndexHtml(placeholderHtml), null);
});

test('buildSupabaseRealtimeWsUrl converts HTTPS project URL to WSS Phoenix endpoint', () => {
  assert.equal(
    buildSupabaseRealtimeWsUrl('https://example.supabase.co/', 'abc+123'),
    'wss://example.supabase.co/realtime/v1/websocket?apikey=abc%2B123&vsn=1.0.0'
  );
});

test('isGoogleSheetsBroadcast accepts Google Sheets / gas- alerts and ignores web app ssk- alerts', () => {
  assert.equal(
    isGoogleSheetsBroadcast({ id: 'gas-123', sender: 'Google Sheets' }),
    true
  );
  assert.equal(
    isGoogleSheetsBroadcast({ id: 'notif-999', sender: 'Google Sheets' }),
    true
  );
  assert.equal(
    isGoogleSheetsBroadcast({ id: 'ssk-123', sender: 'Google Sheets' }),
    false
  );
  assert.equal(
    isGoogleSheetsBroadcast({ id: 'ssk-456', sender: 'สมชาย ใจดี' }),
    false
  );
});

test('normalizePhoenixPostgresChange maps Phoenix record/old_record payloads to SupabaseDbChangePayload', () => {
  const mapped = normalizePhoenixPostgresChange({
    data: {
      type: 'UPDATE',
      record: { id: 'P-1', code: 'P-1', name: 'ท่อเหล็ก', price: 250, updated_by: 'Google Sheets' },
      old_record: { id: 'P-1', price: 200 },
    },
  });
  assert.equal(mapped?.eventType, 'UPDATE');
  assert.equal(mapped?.new?.id, 'P-1');
  assert.equal(mapped?.new?.price, 250);
  assert.equal(mapped?.old?.price, 200);
  assert.equal(normalizePhoenixPostgresChange({ data: { type: 'TRUNCATE' } }), null);
});

test('rememberBoundedSet prevents duplicate IDs and evicts oldest entries when full', () => {
  const set = new Set<string>();
  assert.equal(rememberBoundedSet(set, 'a', 2), true);
  assert.equal(rememberBoundedSet(set, 'a', 2), false);
  assert.equal(rememberBoundedSet(set, 'b', 2), true);
  assert.equal(rememberBoundedSet(set, 'c', 2), true);
  assert.equal(set.size, 2);
  assert.equal(set.has('a'), false);
  assert.equal(set.has('c'), true);
});

test('resolveGasPushSecret prefers env secret, persists generated secret, and verifies timing-safely', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssk-gas-secret-'));
  const secretPath = path.join(tmpDir, 'gas-push-secret.json');
  try {
    assert.equal(
      resolveGasPushSecret({ envSecret: 'env-provided-secret', filePath: secretPath }),
      'env-provided-secret'
    );

    const generated = resolveGasPushSecret({ envSecret: '', filePath: secretPath });
    assert.ok(generated.length >= 32);
    assert.equal(resolveGasPushSecret({ envSecret: '', filePath: secretPath }), generated);
    assert.equal(verifyGasWebhookSecret(generated, generated), true);
    assert.equal(verifyGasWebhookSecret('wrong-secret', generated), false);
    assert.equal(verifyGasWebhookSecret('', generated), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
