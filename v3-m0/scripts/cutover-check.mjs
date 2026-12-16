/**
 * M3 3891 -> 3890 主端口切接只读预检脚本（不修改任何文件，不强杀任何进程）
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function checkPort(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(600);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

console.log('=== WorkPlatform v3.0 Cutover Pre-Flight Check (Read-Only) ===');
const checks = [
  ['apps/web/dist/index.html built', fs.existsSync(path.join(ROOT, 'apps/web/dist/index.html'))],
  ['apps/server/dist/index.js built', fs.existsSync(path.join(ROOT, 'apps/server/dist/index.js'))],
  ['data/workbench.db exists', fs.existsSync(path.join(ROOT, 'data/workbench.db'))],
  ['data/ai_checkpoints.db exists', fs.existsSync(path.join(ROOT, 'data/ai_checkpoints.db'))],
  ['.env exists', fs.existsSync(path.join(ROOT, '.env'))],
];

for (const [label, ok] of checks) {
  console.log(`  [${ok ? 'OK' : 'MISSING'}] ${label}`);
}

const p3890 = await checkPort(3890);
const p3891 = await checkPort(3891);
const p8001 = await checkPort(8001);
console.log(`  Port 3890 (v2 legacy / target main): ${p3890 ? 'IN USE (stop v2 gracefully before cutover)' : 'FREE'}`);
console.log(`  Port 3891 (v3 staging Core):         ${p3891 ? 'ONLINE' : 'OFFLINE'}`);
console.log(`  Port 8001 (v3 Python AI Worker):     ${p8001 ? 'ONLINE' : 'OFFLINE'}`);
console.log('=== Pre-Flight Check Finished ===');
