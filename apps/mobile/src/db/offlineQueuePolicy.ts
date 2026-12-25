export const MAX_OFFLINE_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 15_000;
export const BACKOFF_MAX_MS = 15 * 60_000;

export function isRetryableHttpError(status?: number | null): boolean {
  if (status === undefined || status === null || Number.isNaN(status)) return true;
  if (status === 408 || status === 429) return true;
  if (status >= 500) return true;
  if (status >= 400 && status < 500) return false;
  return true;
}

export function computeNextRetryAt(attemptsAfterFailure: number, nowMs = Date.now()): string {
  const exponent = Math.max(0, Math.floor(attemptsAfterFailure) - 1);
  const delayMs = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** exponent);
  return new Date(nowMs + delayMs).toISOString();
}

export function nextStatusAfterFailure(
  attemptsAfterFailure: number,
  retryable: boolean
): 'failed' | 'dead_letter' {
  if (!retryable || attemptsAfterFailure >= MAX_OFFLINE_ATTEMPTS) {
    return 'dead_letter';
  }
  return 'failed';
}

export function shouldAttemptNow(
  row: { status: string; next_retry_at?: string | null },
  nowMs = Date.now()
): boolean {
  if (row.status === 'dead_letter') return false;
  if (!row.next_retry_at) return true;
  const dueMs = Date.parse(row.next_retry_at);
  if (Number.isNaN(dueMs)) return true;
  return dueMs <= nowMs;
}
