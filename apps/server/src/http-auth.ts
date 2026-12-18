import crypto from 'node:crypto';
import { config } from './config.js';
import { verifyCapabilityToken } from './ai-control/orchestrator/capability-token-service.js';

export type HeaderValue = string | string[] | undefined;
export type HeaderBag = Record<string, HeaderValue>;

function firstHeader(value: HeaderValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value || undefined;
}

/** 定长时间比较，避免通过响应时间猜测 token/secret。 */
export function timingSafeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function isValidInternalSecretHeader(value: HeaderValue): boolean {
  const secret = firstHeader(value);
  if (!secret) return false;
  return timingSafeEqualString(secret, config.internalSecret);
}

export function hasValidInternalSecret(headers: HeaderBag): boolean {
  return isValidInternalSecretHeader(headers['x-internal-secret']);
}

export function hasValidBearerAuth(headers: HeaderBag): boolean {
  if (!config.authToken) return false;
  const raw = firstHeader(headers.authorization);
  if (!raw) return false;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  if (!match) return false;
  return timingSafeEqualString(match[1].trim(), config.authToken);
}

export function getCapabilityTokenHeader(headers: HeaderBag): string | undefined {
  return firstHeader(headers['x-capability-token']);
}

export function hasValidCapabilityToken(headers: HeaderBag, requiredTool?: string): boolean {
  const token = getCapabilityTokenHeader(headers);
  if (!token) return false;
  return verifyCapabilityToken(token, requiredTool).valid;
}

export type McpAuth =
  | { kind: 'capability'; token: string }
  | { kind: 'internal' }
  | null;

/**
 * MCP 端点统一鉴权：合法 CapabilityToken 或合法内部密钥。
 * 若调用方带了合法 CapabilityToken，则优先按能力令牌处理（写工具必须走 ToolGateway）。
 */
export function resolveMcpAuth(headers: HeaderBag): McpAuth {
  const token = getCapabilityTokenHeader(headers);
  if (token && verifyCapabilityToken(token).valid) {
    return { kind: 'capability', token };
  }
  if (hasValidInternalSecret(headers)) {
    return { kind: 'internal' };
  }
  return null;
}

export function isInternalApiPath(pathname: string): boolean {
  return pathname === '/api/v1/internal' || pathname.startsWith('/api/v1/internal/');
}

export function isMcpPath(pathname: string): boolean {
  return pathname === '/mcp' || pathname.startsWith('/mcp/');
}

export function isToolGatewayPath(pathname: string): boolean {
  return pathname === '/api/v1/tool-gateway' || pathname.startsWith('/api/v1/tool-gateway/');
}

/** 无需 WORKPLATFORM_AUTH_TOKEN 的公开路径（健康检查、静态资源、SPA 壳）。 */
export function isPublicRequestPath(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname === '/api/v1/health' ||
    pathname.startsWith('/assets/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.svg' ||
    (!pathname.startsWith('/api/') && !isMcpPath(pathname))
  );
}
