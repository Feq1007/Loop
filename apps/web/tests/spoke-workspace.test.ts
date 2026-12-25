import { describe, expect, it } from 'vitest';
import { BookOpen, Plug, Video } from 'lucide-react';
import { invalidationKeysForEvent } from '../src/api/sse-bridge';
import {
  resolveExternalEntryAction,
  resolvePluginHue,
  resolvePluginIcon,
} from '../src/components/spoke-meta';

describe('spoke metadata and external entry safety', () => {
  it('resolves whitelisted icons and hue tokens with safe defaults', () => {
    expect(resolvePluginIcon('video')).toBe(Video);
    expect(resolvePluginIcon('book')).toBe(BookOpen);
    expect(resolvePluginIcon(undefined)).toBe(Plug);

    expect(resolvePluginHue({ hueToken: '--c-execute' })).toBe('var(--c-execute)');
    expect(resolvePluginHue(null)).toBe('var(--accent)');
  });

  it('handles all supported external entry kinds and blocks unsafe URLs', () => {
    expect(
      resolveExternalEntryAction({
        id: 'doc',
        label: 'Docs',
        kind: 'url',
        target: 'https://example.com/guide',
      })
    ).toEqual({ mode: 'open_link', href: 'https://example.com/guide' });

    expect(
      resolveExternalEntryAction({
        id: 'bad-http',
        label: 'Bad',
        kind: 'url',
        target: 'http://example.com/insecure',
      }).mode
    ).toBe('blocked');

    expect(
      resolveExternalEntryAction(
        {
          id: 'code',
          label: 'VS Code',
          kind: 'vscode',
          target: 'vscode://file/{vaultPath}',
        },
        { vaultPath: '05_开发计划/DEV-001' }
      )
    ).toEqual({ mode: 'open_uri', href: 'vscode://file/05_开发计划/DEV-001' });

    expect(
      resolveExternalEntryAction(
        {
          id: 'dir',
          label: 'Copy Vault Path',
          kind: 'vault_dir',
          target: '{vaultPath}',
        },
        { vaultPath: '03_视频制作/VID-001' }
      )
    ).toEqual({ mode: 'copy', text: '03_视频制作/VID-001' });

    expect(
      resolveExternalEntryAction({
        id: 'cmd',
        label: 'Copy Cmd',
        kind: 'command_template',
        target: 'npm run verify',
      })
    ).toEqual({ mode: 'copy', text: 'npm run verify' });

    expect(
      resolveExternalEntryAction({
        id: 'handoff',
        label: 'MCP',
        kind: 'mcp_handoff',
        target: 'task',
      })
    ).toEqual({ mode: 'handoff' });
  });
});

describe('spoke SSE cache invalidation', () => {
  it('invalidates hub and spoke queries on plugin.pipeline_updated and artifact.registered', () => {
    const pipelineKeys = invalidationKeysForEvent('plugin.pipeline_updated', {
      pluginId: 'video-studio',
      taskId: 'tsk_1',
    });
    expect(pipelineKeys).toContainEqual(['spoke-workspace']);
    expect(pipelineKeys).toContainEqual(['tasks']);
    expect(pipelineKeys).toContainEqual(['calendar']);
    expect(pipelineKeys).toContainEqual(['goals']);
    expect(pipelineKeys).toContainEqual(['review-metrics']);
    expect(pipelineKeys).toContainEqual(['task', 'tsk_1']);

    const artifactKeys = invalidationKeysForEvent('artifact.registered', { taskId: 'tsk_1' });
    expect(artifactKeys).toContainEqual(['spoke-workspace']);
    expect(artifactKeys).toContainEqual(['tasks']);

    const taskKeys = invalidationKeysForEvent('task.updated', { taskId: 'tsk_1' });
    expect(taskKeys).toContainEqual(['spoke-workspace']);

    const scheduleKeys = invalidationKeysForEvent('schedule.allocation_created', {});
    expect(scheduleKeys).toContainEqual(['spoke-workspace']);
  });
});
