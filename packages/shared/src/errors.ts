/**
 * 全仓库统一的错误码与 HTTP 状态映射。
 * Phase 1 开始所有 API 必须从这里引用错误码；不允许在路由里新造字符串错误码。
 */
export const ERROR_CODES = {
  // 通用 / 鉴权
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  INVALID_INTERNAL_SECRET: 'INVALID_INTERNAL_SECRET',
  CAPABILITY_TOKEN_DENIED: 'CAPABILITY_TOKEN_DENIED',
  // 输入与资源
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  RATE_LIMITED: 'RATE_LIMITED',
  // 安全边界
  PATH_TRAVERSAL_BLOCKED: 'PATH_TRAVERSAL_BLOCKED',
  SSRF_BLOCKED: 'SSRF_BLOCKED',
  SHELL_TEMPLATE_DISABLED: 'SHELL_TEMPLATE_DISABLED',
  SHELL_TEMPLATE_DISABLED_REST: 'SHELL_TEMPLATE_DISABLED_REST',
  DEEPSEEK_API_KEY_REQUIRED: 'DEEPSEEK_API_KEY_REQUIRED',
  // 运行时 / 系统
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const HTTP_STATUS_BY_ERROR_CODE: Record<ErrorCode, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  ORIGIN_NOT_ALLOWED: 403,
  INVALID_INTERNAL_SECRET: 401,
  CAPABILITY_TOKEN_DENIED: 403,
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  FILE_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  PATH_TRAVERSAL_BLOCKED: 403,
  SSRF_BLOCKED: 400,
  SHELL_TEMPLATE_DISABLED: 403,
  SHELL_TEMPLATE_DISABLED_REST: 403,
  DEEPSEEK_API_KEY_REQUIRED: 503,
  INTERNAL_ERROR: 500,
};

export function httpStatusForErrorCode(code: string): number {
  return HTTP_STATUS_BY_ERROR_CODE[code as ErrorCode] ?? 500;
}

/** 业务错误的统一基类；序列化时只返回稳定错误码与可读信息。 */
export class WorkPlatformError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;

  constructor(code: ErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = 'WorkPlatformError';
    this.code = code;
    this.httpStatus = httpStatus ?? HTTP_STATUS_BY_ERROR_CODE[code];
  }
}
