import { z } from 'zod';
import { ApiDataSchema } from './common.js';

const CategoryMetaSchema = z
  .object({
    prefix: z.string(),
    label: z.string(),
    defaultClosure: z.array(z.string()),
  })
  .strict();

export const CoreHealthSchema = z
  .object({
    ok: z.boolean(),
    service: z.string(),
    version: z.string(),
    webUiMode: z.enum(['react-spa', 'legacy-console']),
    authRequired: z.boolean(),
    vaultRoot: z.string(),
    vaultProjectionMode: z.enum(['v3_only', 'all', 'disabled']),
    dbPath: z.string(),
    workerOnline: z.boolean(),
    categories: z.record(z.string(), CategoryMetaSchema),
    pluginsCount: z.number().int(),
  })
  .strict();

export const WorkspaceUserSchema = z
  .object({
    uid: z.string(),
    username: z.string(),
    workspacePath: z.string(),
    createdAt: z.string(),
    lastLoginAt: z.string(),
  })
  .strict();

export const AuthUsersResponseSchema = ApiDataSchema(
  z
    .object({
      activeUid: z.string().nullable(),
      users: z.array(WorkspaceUserSchema),
    })
    .strict()
);

export const AuthMeResponseSchema = ApiDataSchema(
  z
    .object({
      user: WorkspaceUserSchema.nullable(),
    })
    .strict()
);

export const AuthLoginInputSchema = z.object({
  username: z.string().trim().min(1),
});

export const AuthLoginResponseSchema = ApiDataSchema(
  z
    .object({
      user: WorkspaceUserSchema,
      isNew: z.boolean(),
    })
    .strict()
);

export const AuthLogoutResponseSchema = ApiDataSchema(
  z
    .object({
      ok: z.literal(true),
    })
    .strict()
);

export const WorkerEventInputSchema = z.object({
  type: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const WorkerEventResponseSchema = z
  .object({
    ok: z.literal(true),
  })
  .strict();

export const CoreHealthResponseSchema = CoreHealthSchema;
