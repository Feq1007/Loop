import type { FastifyInstance } from 'fastify';
import {
  AuthLoginInputSchema,
  AuthLoginResponseSchema,
  AuthLogoutResponseSchema,
  AuthMeResponseSchema,
  AuthUsersResponseSchema,
} from '@workplatform/shared';
import {
  getActiveWorkspaceUser,
  listWorkspaceUsers,
  loginWorkspaceUser,
} from '../domain/workspace-auth-service.js';

export function registerAuthRoutes(app: FastifyInstance) {
  app.get('/api/v1/auth/users', async () =>
    AuthUsersResponseSchema.parse({ data: listWorkspaceUsers() })
  );

  app.get('/api/v1/auth/me', async () =>
    AuthMeResponseSchema.parse({ data: { user: getActiveWorkspaceUser() } })
  );

  app.post('/api/v1/auth/login', async (req, reply) => {
    const body = AuthLoginInputSchema.parse(req.body ?? {});
    try {
      const res = loginWorkspaceUser(body.username);
      return AuthLoginResponseSchema.parse({ data: res });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/auth/logout', async () =>
    AuthLogoutResponseSchema.parse({ data: { ok: true } })
  );
}
