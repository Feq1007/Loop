import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

describe('Slice 2: chat-free workbench, launcher explore page & goal workspace actions', () => {
  it('removes built-in web AI chat and streamSessionMessage from ExplorePage and right drawer', () => {
    const explore = fs.readFileSync(path.join(SRC, 'pages', 'ExplorePage.tsx'), 'utf8');
    const drawer = fs.readFileSync(path.join(SRC, 'app', 'CopilotChat.tsx'), 'utf8');

    expect(explore).not.toContain('streamSessionMessage');
    expect(explore).not.toContain('api.sendMessage');
    expect(drawer).not.toContain('streamSessionMessage');
    expect(drawer).not.toContain('api.sendMessage');
  });

  it('wires launcher APIs into ExplorePage, GoalsPage, and SystemStatusPage', () => {
    const explore = fs.readFileSync(path.join(SRC, 'pages', 'ExplorePage.tsx'), 'utf8');
    const goals = fs.readFileSync(path.join(SRC, 'pages', 'GoalsPage.tsx'), 'utf8');
    const system = fs.readFileSync(path.join(SRC, 'pages', 'SystemStatusPage.tsx'), 'utf8');
    const handoff = fs.readFileSync(path.join(SRC, 'components', 'ExternalAgentHandoffDialog.tsx'), 'utf8');

    expect(explore).toContain('prepareExploreWorkspace');
    expect(explore).toContain('launchWorkspace');
    expect(goals).toContain('launchWorkspace');
    expect(goals).toContain('workspacePath');
    expect(system).toContain('WorkspaceLauncherPrefsCard');
    expect(handoff).toContain('launchWorkspace');
  });
});
