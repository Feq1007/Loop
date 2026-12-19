import type { FastifyInstance } from 'fastify';
import {
  getActiveWorkspaceUser,
  listWorkspaceUsers,
  loginWorkspaceUser,
} from '../domain/workspace-auth-service.js';

export function registerAuthRoutes(app: FastifyInstance) {
  app.get('/api/v1/auth/users', async () => {
    return { data: listWorkspaceUsers() };
  });

  app.get('/api/v1/auth/me', async () => {
    return { data: { user: getActiveWorkspaceUser() } };
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    try {
      const body = (req.body || {}) as { username?: string };
      if (!body.username || !body.username.trim()) {
        return reply.code(400).send({ error: 'USERNAME_REQUIRED' });
      }
      const res = loginWorkspaceUser(body.username);
      return { data: res };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/auth/logout', async () => {
    return { data: { ok: true } };
  });
}
