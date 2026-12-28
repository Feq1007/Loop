import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import {
  ArchiveFileToHubAssetsInputSchema,
  ArchiveFileToHubAssetsResponseSchema,
  CreateHubToolInputSchema,
  CreateWorkspaceByRuleInputSchema,
  CreateWorkspaceByRuleResponseSchema,
  HubAssetBrowseResponseSchema,
  HubAssetItemResponseSchema,
  HubAssetTextPreviewResponseSchema,
  HubSkillsListResponseSchema,
  HubToolItemResponseSchema,
  HubToolsListResponseSchema,
  MarkdownContentResponseSchema,
  OpenPathResponseSchema,
  UpdateHubAssetMetaInputSchema,
  WorkspaceCategoryRuleListResponseSchema,
} from '@workplatform/shared';
import {
  archiveFileToHubAssets,
  browseHubAssets,
  createHubTool,
  createWorkspaceByRule,
  getHubSkillReadme,
  getHubToolReadme,
  listHubSkills,
  listHubTools,
  listWorkspaceCategoryRules,
  openHubAssetDir,
  openHubSkillDir,
  openHubToolDir,
  readHubAssetTextPreview,
  resolveHubAssetFile,
  updateHubAssetMeta,
} from '../domain/resource-hub-service.js';

function statusForError(message: string): number {
  if (message.includes('NOT_FOUND')) return 404;
  if (message.includes('SECURITY_VIOLATION')) return 403;
  return 400;
}

export function registerResourceHubRoutes(app: FastifyInstance) {
  // --- 规则驱动一键工作目录 ---
  app.get('/api/v1/workspaces/rules', async () => {
    return WorkspaceCategoryRuleListResponseSchema.parse({
      data: listWorkspaceCategoryRules(),
    });
  });

  app.post('/api/v1/workspaces/create-by-rule', async (req, reply) => {
    const body = CreateWorkspaceByRuleInputSchema.parse(req.body ?? {});
    try {
      return CreateWorkspaceByRuleResponseSchema.parse({
        data: createWorkspaceByRule(body),
      });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  // --- 工具中心 (10_工具目录) ---
  app.get('/api/v1/resources/tools', async () => {
    return HubToolsListResponseSchema.parse({ data: listHubTools() });
  });

  app.post('/api/v1/resources/tools', async (req, reply) => {
    const body = CreateHubToolInputSchema.parse(req.body ?? {});
    try {
      return HubToolItemResponseSchema.parse({ data: createHubTool(body) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.post('/api/v1/resources/tools/open', async (_req, reply) => {
    try {
      return OpenPathResponseSchema.parse({ data: openHubToolDir() });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.get('/api/v1/resources/tools/:id/readme', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return MarkdownContentResponseSchema.parse({ data: getHubToolReadme(id) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.post('/api/v1/resources/tools/:id/open', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return OpenPathResponseSchema.parse({ data: openHubToolDir(id) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  // --- 素材中心 (11_素材中心) + 预览 + 归档 ---
  app.get('/api/v1/resources/assets/browse', async (req, reply) => {
    const q = req.query as {
      path?: string;
      mode?: string;
      type?: string;
      q?: string;
      favoriteOnly?: string;
      limit?: string;
    };
    try {
      const result = browseHubAssets({
        path: q.path || '',
        mode: q.mode === 'flat' ? 'flat' : 'tree',
        type: q.type || 'all',
        q: q.q || '',
        favoriteOnly: q.favoriteOnly === '1' || q.favoriteOnly === 'true',
        limit: q.limit ? Number(q.limit) : undefined,
      });
      return HubAssetBrowseResponseSchema.parse({ data: result });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.get('/api/v1/resources/assets/text-preview', async (req, reply) => {
    const { relPath } = req.query as { relPath?: string };
    if (!relPath) return reply.code(400).send({ error: 'MISSING_REL_PATH' });
    try {
      return HubAssetTextPreviewResponseSchema.parse({
        data: readHubAssetTextPreview(relPath),
      });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.get('/api/v1/resources/assets/stream', async (req, reply) => {
    const { relPath } = req.query as { relPath?: string };
    if (!relPath) return reply.code(400).send({ error: 'MISSING_REL_PATH' });
    try {
      const file = resolveHubAssetFile(relPath);
      const total = file.size;
      const range = req.headers.range;
      const extraHeaders: Record<string, string> = {
        'X-Content-Type-Options': 'nosniff',
        ...(file.sandboxed ? { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'" } : {}),
      };

      if (range) {
        const m = range.match(/bytes=(\d*)-(\d*)/);
        if (!m) {
          return reply.code(416).header('Content-Range', `bytes */${total}`).send();
        }
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
        if (start >= total || start > end) {
          return reply.code(416).header('Content-Range', `bytes */${total}`).send();
        }
        const chunkSize = end - start + 1;
        reply.code(206).headers({
          ...extraHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': file.mimeType,
        });
        return reply.send(fs.createReadStream(file.absPath, { start, end }));
      }

      reply.headers({
        ...extraHeaders,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total),
        'Content-Type': file.mimeType,
      });
      return reply.send(fs.createReadStream(file.absPath));
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.patch('/api/v1/resources/assets/meta', async (req, reply) => {
    const body = UpdateHubAssetMetaInputSchema.parse(req.body ?? {});
    try {
      return HubAssetItemResponseSchema.parse({ data: updateHubAssetMeta(body) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.post('/api/v1/resources/assets/archive-file', async (req, reply) => {
    const body = ArchiveFileToHubAssetsInputSchema.parse(req.body ?? {});
    try {
      return ArchiveFileToHubAssetsResponseSchema.parse({
        data: archiveFileToHubAssets(body),
      });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.post('/api/v1/resources/assets/open', async (req, reply) => {
    const { relPath } = (req.body ?? {}) as { relPath?: string };
    try {
      return OpenPathResponseSchema.parse({ data: openHubAssetDir(relPath) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  // --- 技能中心 (12_技能中心) ---
  app.get('/api/v1/resources/skills', async () => {
    return HubSkillsListResponseSchema.parse({ data: listHubSkills() });
  });

  app.post('/api/v1/resources/skills/open', async (_req, reply) => {
    try {
      return OpenPathResponseSchema.parse({ data: openHubSkillDir() });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.get('/api/v1/resources/skills/:name/readme', async (req, reply) => {
    const { name } = req.params as { name: string };
    try {
      return MarkdownContentResponseSchema.parse({ data: getHubSkillReadme(name) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });

  app.post('/api/v1/resources/skills/:name/open', async (req, reply) => {
    const { name } = req.params as { name: string };
    try {
      return OpenPathResponseSchema.parse({ data: openHubSkillDir(name) });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(statusForError(msg)).send({ error: msg });
    }
  });
}
