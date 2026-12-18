import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PluginManifestSchema } from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

describe('Phase 0 baseline', () => {
  it('creates an isolated SQLite + Vault environment outside the live data dir', () => {
    const env = createIsolatedTestEnv();
    try {
      expect(env.rootDir.startsWith(REPO_ROOT)).toBe(false);
      expect(fs.existsSync(env.vaultRoot)).toBe(true);
      expect(env.dbPath.startsWith(env.rootDir)).toBe(true);
      expect(env.vaultRoot.startsWith(env.rootDir)).toBe(true);
      expect(process.env.WORKBENCH_DB_PATH).toBe(env.dbPath);
      expect(process.env.VAULT_ROOT).toBe(env.vaultRoot);
    } finally {
      env.restore();
    }
  });

  it('validates every plugin manifest with the shared strict schema', () => {
    const pluginsDir = path.join(REPO_ROOT, 'plugins');
    const manifests = fs
      .readdirSync(pluginsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(pluginsDir, entry.name, 'manifest.json'))
      .filter((file) => fs.existsSync(file));
    expect(manifests.length).toBeGreaterThan(0);
    for (const file of manifests) {
      const parsed = PluginManifestSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
      expect(parsed.id.length).toBeGreaterThan(0);
    }
  });
});
