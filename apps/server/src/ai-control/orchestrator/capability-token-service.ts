import crypto from 'node:crypto';
import { ulid } from 'ulid';
import { eq, isNull, and } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { capabilityTokens } from '../../db/schema.js';
import { config, nowIso } from '../../config.js';

export interface IssueCapabilityTokenInput {
  runId: string;
  rootRunId: string;
  executorId: string;
  allowedTools: string[];
  workspaceDir?: string;
  artifactWritePrefix?: string;
  ttlSeconds?: number;
}

export interface IssuedCapabilityToken {
  jti: string;
  token: string;
  expiresAt: string;
  allowedTools: string[];
}

export interface VerifyCapabilityTokenResult {
  valid: boolean;
  reason?: string;
  jti?: string;
  runId?: string;
  executorId?: string;
  allowedTools?: string[];
}

function signPayload(payloadB64: string): string {
  // config.capabilityTokenSecret 在未配置时由进程启动随机生成，禁止硬编码默认密钥。
  return crypto.createHmac('sha256', config.capabilityTokenSecret).update(payloadB64).digest('base64url');
}

function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function issueCapabilityToken(input: IssueCapabilityTokenInput): IssuedCapabilityToken {
  const jti = `cap_${ulid()}`;
  const now = Date.now();
  const ttlMs = Math.min(Math.max(input.ttlSeconds ?? 900, 30), 3600) * 1000;
  const expiresAt = new Date(now + ttlMs).toISOString();
  const createdAt = new Date(now).toISOString();

  db.insert(capabilityTokens)
    .values({
      jti,
      runId: input.runId,
      rootRunId: input.rootRunId,
      executorId: input.executorId,
      scopesJson: {
        allowedTools: input.allowedTools,
        workspaceDir: input.workspaceDir,
        artifactWritePrefix: input.artifactWritePrefix,
      },
      expiresAt,
      revokedAt: null,
      createdAt,
    })
    .run();

  const claims = {
    jti,
    runId: input.runId,
    rootRunId: input.rootRunId,
    executorId: input.executorId,
    allowedTools: input.allowedTools,
    exp: Math.floor((now + ttlMs) / 1000),
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);

  return {
    jti,
    token: `${payloadB64}.${sig}`,
    expiresAt,
    allowedTools: input.allowedTools,
  };
}

export function verifyCapabilityToken(
  token: string,
  requiredTool?: string
): VerifyCapabilityTokenResult {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'MALFORMED_TOKEN' };
  }
  const [payloadB64, sig] = parts;
  const expectedSig = signPayload(payloadB64);
  if (!constantTimeEqual(sig, expectedSig)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  let claims: { jti?: string; runId?: string; executorId?: string; exp?: number };
  try {
    claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'INVALID_PAYLOAD' };
  }

  if (!claims.jti) return { valid: false, reason: 'MISSING_JTI' };

  const row = db.select().from(capabilityTokens).where(eq(capabilityTokens.jti, claims.jti)).get();
  if (!row) return { valid: false, reason: 'TOKEN_NOT_FOUND' };
  if (row.revokedAt) return { valid: false, reason: 'TOKEN_REVOKED', jti: row.jti, runId: row.runId };
  if (Date.parse(row.expiresAt) <= Date.now()) {
    return { valid: false, reason: 'TOKEN_EXPIRED', jti: row.jti, runId: row.runId };
  }

  const allowedTools = row.scopesJson?.allowedTools || [];
  if (requiredTool && !allowedTools.includes(requiredTool) && !allowedTools.includes('*')) {
    return {
      valid: false,
      reason: `TOOL_NOT_ALLOWED:${requiredTool}`,
      jti: row.jti,
      runId: row.runId,
      allowedTools,
    };
  }

  return {
    valid: true,
    jti: row.jti,
    runId: row.runId,
    executorId: row.executorId,
    allowedTools,
  };
}

export function revokeTokensByRunId(runId: string): number {
  const ts = nowIso();
  const res = db
    .update(capabilityTokens)
    .set({ revokedAt: ts })
    .where(and(eq(capabilityTokens.runId, runId), isNull(capabilityTokens.revokedAt)))
    .run();
  return res.changes;
}

export function revokeTokensByRootRunId(rootRunId: string): number {
  const ts = nowIso();
  const res = db
    .update(capabilityTokens)
    .set({ revokedAt: ts })
    .where(and(eq(capabilityTokens.rootRunId, rootRunId), isNull(capabilityTokens.revokedAt)))
    .run();
  return res.changes;
}
