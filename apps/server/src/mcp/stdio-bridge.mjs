#!/usr/bin/env node
/**
 * WorkPlatform MCP stdio bridge
 * Zero-dependency bridge connecting stdio-based MCP clients (Codex CLI, Antigravity agy, etc.)
 * to the local WorkPlatform HTTP JSON-RPC 2.0 endpoint (/mcp).
 *
 * Security: forwards ONLY X-Capability-Token (preferred) or X-Internal-Secret.
 * Never writes diagnostics to stdout (stdout is strictly reserved for JSON-RPC frames).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mcpUrl = (process.env.WORKPLATFORM_MCP_URL || 'http://127.0.0.1:3891/mcp').trim();
const capToken = (process.env.WORKPLATFORM_CAP_TOKEN || '').trim();
const explicitSecret = (process.env.WORKPLATFORM_INTERNAL_SECRET || '').trim();
const debug = process.env.WORKPLATFORM_MCP_DEBUG === '1';

function readEnvSecretFallback() {
  if (capToken || explicitSecret) return explicitSecret;
  try {
    const bridgeDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(bridgeDir, '../../../..');
    const envPath = path.join(repoRoot, '.env');
    if (!fs.existsSync(envPath)) return '';
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = /^\s*WORKPLATFORM_INTERNAL_SECRET\s*=\s*(.+?)\s*$/.exec(line);
      if (m && m[1]) {
        return m[1].replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    return '';
  }
  return '';
}

const internalSecret = readEnvSecretFallback();

let buffer = Buffer.alloc(0);
let useContentLengthFraming = false;
let queue = Promise.resolve();

function logDebug(msg) {
  if (debug) process.stderr.write(`[mcp-bridge] ${msg}\n`);
}

function writeMessage(obj) {
  const json = JSON.stringify(obj);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function forwardRpc(message) {
  if (!message || typeof message !== 'object') return;
  const isNotification = message.id === undefined || message.id === null && !('id' in message);
  const headers = { 'Content-Type': 'application/json' };
  if (capToken) {
    headers['X-Capability-Token'] = capToken;
  } else if (internalSecret) {
    headers['X-Internal-Secret'] = internalSecret;
    headers['X-Mcp-Client'] = 'external-interactive';
  }

  try {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
    });
    const text = await res.text();
    if (isNotification || res.status === 202 || !text.trim()) {
      return;
    }
    const parsed = JSON.parse(text);
    writeMessage(parsed);
  } catch (err) {
    logDebug(`forward error: ${err instanceof Error ? err.message : String(err)}`);
    if (!isNotification) {
      writeMessage({
        jsonrpc: '2.0',
        id: message.id ?? null,
        error: {
          code: -32000,
          message: `MCP bridge error: ${err instanceof Error ? err.message : String(err)}`,
        },
      });
    }
  }
}

function enqueueMessage(rawJson) {
  let msg;
  try {
    msg = JSON.parse(rawJson);
  } catch (err) {
    logDebug(`invalid json input: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  queue = queue.then(() => forwardRpc(msg));
}

function drainBuffer() {
  while (buffer.length > 0) {
    const preview = buffer.slice(0, 32).toString('utf8');
    if (preview.startsWith('Content-Length:')) {
      useContentLengthFraming = true;
      const headerEnd = buffer.indexOf('\r\n\r\n');
      const altEnd = headerEnd >= 0 ? -1 : buffer.indexOf('\n\n');
      const sepLen = headerEnd >= 0 ? 4 : 2;
      const endIdx = headerEnd >= 0 ? headerEnd : altEnd;
      if (endIdx < 0) return;

      const headerStr = buffer.slice(0, endIdx).toString('utf8');
      const match = /Content-Length:\s*(\d+)/i.exec(headerStr);
      if (!match) {
        buffer = buffer.slice(endIdx + sepLen);
        continue;
      }
      const len = Number(match[1]);
      const frameStart = endIdx + sepLen;
      if (buffer.length < frameStart + len) return;
      const body = buffer.slice(frameStart, frameStart + len).toString('utf8');
      buffer = buffer.slice(frameStart + len);
      enqueueMessage(body);
      continue;
    }

    const nlIdx = buffer.indexOf('\n');
    if (nlIdx < 0) return;
    const line = buffer.slice(0, nlIdx).toString('utf8').trim();
    buffer = buffer.slice(nlIdx + 1);
    if (line) enqueueMessage(line);
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});

process.stdin.on('end', () => {
  const trailing = buffer.toString('utf8').trim();
  if (trailing && !trailing.startsWith('Content-Length:')) {
    enqueueMessage(trailing);
  }
  void queue.finally(() => process.exit(0));
});
