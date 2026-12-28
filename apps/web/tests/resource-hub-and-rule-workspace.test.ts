import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

describe('REQ-20261228-01: resource hub page and rule-based workspace creator UI', () => {
  it('mounts ResourceHubPage with safe rendering (no raw HTML injection or native select)', () => {
    const page = fs.readFileSync(path.join(SRC, 'pages', 'ResourceHubPage.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(SRC, 'pages', 'resource-hub.css'), 'utf8');

    expect(page).toContain('SegmentedControl');
    expect(page).toContain('SelectMenu');
    expect(page).toContain('Dialog');
    expect(page).toContain('MarkdownView');
    expect(page).toContain('buildHubAssetStreamUrl');
    expect(page).toContain('archiveFileToHubAssets');

    expect(page).not.toContain('dangerouslySetInnerHTML');
    expect(page).not.toContain('innerHTML');
    expect(page).not.toMatch(/<select[\s>]/);
    expect(css).not.toContain('@keyframes');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('wires rule-based 1-click workspace creation into ExplorePage and resourceHubRoot into prefs card', () => {
    const explore = fs.readFileSync(path.join(SRC, 'pages', 'ExplorePage.tsx'), 'utf8');
    const prefs = fs.readFileSync(path.join(SRC, 'components', 'WorkspaceLauncherPrefsCard.tsx'), 'utf8');
    const sidebar = fs.readFileSync(path.join(SRC, 'app', 'Sidebar.tsx'), 'utf8');

    expect(explore).toContain('listWorkspaceCategoryRules');
    expect(explore).toContain('createWorkspaceByRule');
    expect(prefs).toContain('resourceHubRoot');
    expect(prefs).toContain('effectiveResourceHubRoot');
    expect(sidebar).toContain('route="resources"');
  });
});
