import type { FastifyInstance } from 'fastify';
import {
  CrystallizeGoalFromExploreInputSchema,
  CrystallizeGoalResponseSchema,
  DetectedLauncherListResponseSchema,
  ExploreWorkspaceListResponseSchema,
  LaunchWorkspaceInputSchema,
  LaunchWorkspaceResponseSchema,
  PrepareExploreWorkspaceInputSchema,
  UpdateWorkspaceLauncherPrefsInputSchema,
  WorkspaceLauncherPrefsResponseSchema,
} from '@workplatform/shared';
import {
  crystallizeGoalFromExplore,
  detectInstalledLaunchers,
  getEffectiveResourceHubRoot,
  getEffectiveWorkspaceRoot,
  getWorkspaceLauncherPrefs,
  launchWorkspace,
  listExploreWorkspaces,
  prepareExploreWorkspace,
  updateWorkspaceLauncherPrefs,
} from '../domain/workspace-launcher-service.js';

export function registerWorkspaceLauncherRoutes(app: FastifyInstance) {
  app.get('/api/v1/launcher/prefs', async () => {
    return WorkspaceLauncherPrefsResponseSchema.parse({
      data: {
        ...getWorkspaceLauncherPrefs(),
        effectiveWorkspaceRoot: getEffectiveWorkspaceRoot(),
        effectiveResourceHubRoot: getEffectiveResourceHubRoot(),
      },
    });
  });

  app.put('/api/v1/launcher/prefs', async (req, reply) => {
    const body = UpdateWorkspaceLauncherPrefsInputSchema.parse(req.body ?? {});
    try {
      return WorkspaceLauncherPrefsResponseSchema.parse({
        data: updateWorkspaceLauncherPrefs(body),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/launcher/apps', async () => {
    return DetectedLauncherListResponseSchema.parse({
      data: detectInstalledLaunchers(),
    });
  });

  app.get('/api/v1/explore/workspaces', async () => {
    return ExploreWorkspaceListResponseSchema.parse({
      data: listExploreWorkspaces(),
    });
  });

  app.post('/api/v1/explore/prepare', async (req, reply) => {
    const body = PrepareExploreWorkspaceInputSchema.parse(req.body ?? {});
    try {
      return LaunchWorkspaceResponseSchema.parse({
        data: prepareExploreWorkspace(body),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/goals/crystallize', async (req, reply) => {
    const body = CrystallizeGoalFromExploreInputSchema.parse(req.body ?? {});
    try {
      return CrystallizeGoalResponseSchema.parse({
        data: crystallizeGoalFromExplore(body),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/launcher/open', async (req, reply) => {
    const body = LaunchWorkspaceInputSchema.parse(req.body ?? {});
    try {
      return LaunchWorkspaceResponseSchema.parse({
        data: launchWorkspace(body),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
}
