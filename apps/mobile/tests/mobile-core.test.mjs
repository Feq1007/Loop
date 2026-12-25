import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LightTheme, DarkTheme, ModuleHues } from '../src/themeTokens.ts';
import {
  MAX_OFFLINE_ATTEMPTS,
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  isRetryableHttpError,
  computeNextRetryAt,
  nextStatusAfterFailure,
  shouldAttemptNow,
} from '../src/db/offlineQueuePolicy.ts';

const mobileDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(mobileDir, '..', '..');

function parseCssThemeHexes(css, themeName) {
  const blockRe = new RegExp(`\\[data-theme="${themeName}"\\]\\s*\\{([\\s\\S]*?)\\}`);
  const match = blockRe.exec(css);
  assert.ok(match, `Missing [data-theme="${themeName}"] block in tokens.css`);
  const vars = {};
  for (const line of match[1].split(/\r?\n/)) {
    const varMatch = /--([a-z0-9-]+):\s*([^;]+);/i.exec(line.trim());
    if (varMatch) vars[varMatch[1]] = varMatch[2].trim();
  }
  return vars;
}

test('app.json enforces minimal permissions, automatic theme and expo-secure-store plugin', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(mobileDir, 'app.json'), 'utf8'));
  const expo = appJson.expo;
  assert.equal(expo.version, '3.5.0');
  assert.equal(expo.userInterfaceStyle, 'automatic');
  assert.ok(Array.isArray(expo.plugins) && expo.plugins.includes('expo-secure-store'));
  const perms = expo.android?.permissions ?? [];
  assert.ok(!perms.includes('android.permission.RECORD_AUDIO'));
  assert.ok(!perms.includes('android.permission.CAMERA'));
});

test('themeTokens.ts matches Loop light and dark hex tokens from tokens.css', () => {
  const tokensCss = fs.readFileSync(
    path.join(repoRoot, 'apps', 'web', 'src', 'design-system', 'tokens.css'),
    'utf8'
  );
  const lightCss = parseCssThemeHexes(tokensCss, 'light');
  const darkCss = parseCssThemeHexes(tokensCss, 'dark');

  assert.equal(LightTheme.bg, lightCss.bg);
  assert.equal(LightTheme.bg2, lightCss['bg-2']);
  assert.equal(LightTheme.surface, lightCss.surface);
  assert.equal(LightTheme.ink, lightCss.ink);
  assert.equal(LightTheme.accent, lightCss.accent);
  assert.equal(LightTheme.ok, lightCss.ok);
  assert.equal(LightTheme.warn, lightCss.warn);
  assert.equal(LightTheme.err, lightCss.err);

  assert.equal(DarkTheme.bg, darkCss.bg);
  assert.equal(DarkTheme.bg2, darkCss['bg-2']);
  assert.equal(DarkTheme.surface, darkCss.surface);
  assert.equal(DarkTheme.ink, darkCss.ink);
  assert.equal(DarkTheme.accent, darkCss.accent);
  assert.equal(DarkTheme.ok, darkCss.ok);
  assert.equal(DarkTheme.warn, darkCss.warn);
  assert.equal(DarkTheme.err, darkCss.err);

  assert.equal(ModuleHues.explore, '#3d7bff');
  assert.equal(ModuleHues.execute, '#ff5a1f');
});

test('offlineQueuePolicy applies retry classification, exponential backoff and dead-letter rules', () => {
  assert.equal(isRetryableHttpError(undefined), true);
  assert.equal(isRetryableHttpError(null), true);
  assert.equal(isRetryableHttpError(408), true);
  assert.equal(isRetryableHttpError(429), true);
  assert.equal(isRetryableHttpError(500), true);
  assert.equal(isRetryableHttpError(503), true);
  assert.equal(isRetryableHttpError(400), false);
  assert.equal(isRetryableHttpError(401), false);
  assert.equal(isRetryableHttpError(403), false);
  assert.equal(isRetryableHttpError(404), false);
  assert.equal(isRetryableHttpError(409), false);

  const nowMs = Date.parse('2026-12-25T08:00:00.000Z');
  assert.equal(Date.parse(computeNextRetryAt(1, nowMs)) - nowMs, BACKOFF_BASE_MS);
  assert.equal(Date.parse(computeNextRetryAt(2, nowMs)) - nowMs, BACKOFF_BASE_MS * 2);
  assert.equal(Date.parse(computeNextRetryAt(20, nowMs)) - nowMs, BACKOFF_MAX_MS);

  assert.equal(nextStatusAfterFailure(1, true), 'failed');
  assert.equal(nextStatusAfterFailure(MAX_OFFLINE_ATTEMPTS - 1, true), 'failed');
  assert.equal(nextStatusAfterFailure(MAX_OFFLINE_ATTEMPTS, true), 'dead_letter');
  assert.equal(nextStatusAfterFailure(1, false), 'dead_letter');

  assert.equal(shouldAttemptNow({ status: 'dead_letter', next_retry_at: null }, nowMs), false);
  assert.equal(shouldAttemptNow({ status: 'queued', next_retry_at: null }, nowMs), true);
  assert.equal(
    shouldAttemptNow(
      { status: 'failed', next_retry_at: new Date(nowMs + 5000).toISOString() },
      nowMs
    ),
    false
  );
  assert.equal(
    shouldAttemptNow(
      { status: 'failed', next_retry_at: new Date(nowMs - 1000).toISOString() },
      nowMs
    ),
    true
  );
});

test('api client and approvals screen remove deprecated /api/v1/approvals endpoint and enforce security/loop hygiene', () => {
  const clientSrc = fs.readFileSync(path.join(mobileDir, 'src', 'api', 'client.ts'), 'utf8');
  const approvalsSrc = fs.readFileSync(
    path.join(mobileDir, 'app', '(tabs)', 'approvals.tsx'),
    'utf8'
  );
  const settingsSrc = fs.readFileSync(path.join(mobileDir, 'app', 'settings.tsx'), 'utf8');
  const captureSrc = fs.readFileSync(path.join(mobileDir, 'app', '(tabs)', 'capture.tsx'), 'utf8');

  assert.ok(!clientSrc.includes('/api/v1/approvals'), 'client.ts must not call /api/v1/approvals');
  assert.ok(!clientSrc.includes('fetchApprovals'), 'temporary fetchApprovals shim must be removed');
  assert.ok(clientSrc.includes('/api/v1/proposals'), 'client.ts must use /api/v1/proposals');
  assert.ok(clientSrc.includes('secureConfig'), 'client.ts must delegate credentials to secureConfig');

  assert.ok(
    !approvalsSrc.includes('/api/v1/approvals'),
    'approvals.tsx must not reference /api/v1/approvals'
  );
  assert.ok(
    approvalsSrc.includes('}, []);'),
    'approvals.tsx loadData callback must not depend on selectedOptions'
  );
  assert.ok(
    !settingsSrc.includes('value={authToken}'),
    'settings.tsx must not echo stored authToken in plaintext'
  );
  assert.ok(
    captureSrc.includes('referenceUrl'),
    'capture.tsx must pass referenceUrl matching CreateIdeaTaskInputSchema'
  );
});
