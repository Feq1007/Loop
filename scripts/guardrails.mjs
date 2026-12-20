#!/usr/bin/env node
/**
 * WorkPlatform Phase 0 防跑偏守卫。
 * 运行：node scripts/guardrails.mjs
 *
 * LEGACY_ALLOWLIST 只减不增；新增白名单项视为违规。
 * 说明：
 * - req.body as any 的存量路由在 Phase 1 统一 Zod 迁移时清除；
 * - verdict: 'accept' 规则持续扫描；旧工作流引擎已删除，当前白名单为空；
 * - Access-Control-Allow-Origin 的唯一例外是 config.ts 的集中 CORS 白名单实现。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * baseline 是允许的最多命中数，而不是允许任意新增。命中数超过 baseline 即失败。
 * 新文件/新路径不在表中即失败。
 */
const LEGACY_ALLOWLIST = {
  corsReflection: {
    // 集中 CORS：只在 isOriginAllowed 白名单校验后回显允许的 Origin（唯一允许位置）。
    'apps/server/src/config.ts': 1,
  },
};

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git', 'tests', '__pycache__', '.venv']);

function walk(dir, { extensions } = {}) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      out.push(...walk(path.join(dir, entry.name), { extensions }));
    } else if (entry.isFile()) {
      if (!extensions || extensions.some((ext) => entry.name.endsWith(ext))) {
        out.push(path.join(dir, entry.name));
      }
    }
  }
  return out;
}

const toRel = (file) => path.relative(ROOT, file).replaceAll('\\', '/');
const readLines = (file) => fs.readFileSync(file, 'utf8').split(/\r?\n/);

function findMatches(ruleId, files, regex) {
  const violations = [];
  for (const file of files) {
    const rel = toRel(file);
    const lines = readLines(file);
    let count = 0;
    lines.forEach((line, index) => {
      regex.lastIndex = 0;
      if (regex.test(line)) {
        count += 1;
        violations.push({ ruleId, file: rel, line: index + 1, text: line.trim() });
      }
    });
    if (count > 0) {
      violations.push({ ruleId, file: rel, count });
    }
  }
  return violations;
}

function checkAllowlisted(ruleId, matches) {
  const allow = LEGACY_ALLOWLIST[ruleId] || {};
  const countsByFile = new Map();
  for (const m of matches) {
    if (m.count !== undefined) {
      countsByFile.set(m.file, (countsByFile.get(m.file) || 0) + m.count);
    }
  }
  const failures = [];
  for (const [file, count] of countsByFile) {
    const baseline = allow[file];
    if (baseline === undefined) {
      failures.push(`${ruleId}: 未在白名单中的文件 ${file}（${count} 处）`);
    } else if (count > baseline) {
      failures.push(`${ruleId}: ${file} 命中 ${count} 处，超过 baseline ${baseline}（禁止新增）`);
    }
  }
  for (const [file, baseline] of Object.entries(allow)) {
    const actual = countsByFile.get(file) || 0;
    if (actual > 0) {
      const status = actual > baseline ? 'FAIL' : 'allowed';
      console.log(`  [${status}] ${ruleId}: ${file} ${actual}/${baseline}${actual < baseline ? ' (baseline 可收紧)' : ''}`);
    }
  }
  return failures;
}

const failures = [];

// 1. runtime 冒烟文件
const runtimeFiles = walk(path.join(ROOT, 'runtime'));
for (const file of runtimeFiles) {
  if (/smoke_|_nfpi/.test(path.basename(file))) {
    failures.push(`runtimeSmoke: 发现冒烟/测试文件 ${toRel(file)}`);
  }
}

// 2. .env.example 不得含 Windows 盘符绝对路径
const envExample = path.join(ROOT, '.env.example');
if (fs.existsSync(envExample)) {
  readLines(envExample).forEach((line, index) => {
    if (/(^|[=\s"'])[A-Za-z]:[\\/]/.test(line)) {
      failures.push(`envWindowsPath: .env.example:${index + 1} 含盘符路径`);
    }
  });
} else {
  failures.push('envWindowsPath: 缺少 .env.example');
}

const serverFiles = walk(path.join(ROOT, 'apps', 'server', 'src'), {
  extensions: ['.ts', '.mts', '.cts', '.mjs', '.js'],
});
// Phase 2 起 Web 是 React 19 生产源码；令牌文件是唯一允许出现色值的文件。
const webSourceFiles = walk(path.join(ROOT, 'apps', 'web', 'src'), {
  extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css'],
}).filter((file) => !/\.test\.(?:ts|tsx|js|jsx)$/.test(file));
const policyFiles = [...serverFiles, ...webSourceFiles];

// 3. 生产源码不得注册假适配器
failures.push(
  ...checkAllowlisted(
    'mockAdapterRegistration',
    findMatches('mockAdapterRegistration', serverFiles, /\bnew\s+(?:MockExternalAdapter|LocalProcessHarnessAdapter)\s*\(/g)
  )
);

// 4. req.body as any
failures.push(
  ...checkAllowlisted(
    'reqBodyAsAny',
    findMatches('reqBodyAsAny', policyFiles, /\breq\.body\s+as\s+any\b/g)
  )
);

// 5. 硬编码 verdict: 'accept'
failures.push(
  ...checkAllowlisted(
    'verdictAccept',
    findMatches('verdictAccept', policyFiles, /\bverdict\s*:\s*['"]accept['"]/g)
  )
);

// 6. CORS 反射
failures.push(
  ...checkAllowlisted(
    'corsReflection',
    findMatches('corsReflection', policyFiles, /Access-Control-Allow-Origin[^\n]*\borigin\b/gi)
  )
);

// 7. ?token= / query token 鉴权
failures.push(
  ...checkAllowlisted(
    'queryTokenAuth',
    findMatches(
      'queryTokenAuth',
      policyFiles,
      /\bqueryToken\b|[?&]token=|req\.query[^\n]*\btoken\b/g
    )
  )
);

// 8. 校验 plugins/*/manifest.json
let pluginManifestSchema = null;
try {
  ({ PluginManifestSchema: pluginManifestSchema } = await import('@workplatform/shared'));
} catch (err) {
  failures.push(`pluginManifest: 无法加载 @workplatform/shared（先运行 npm run build:shared）：${err.message}`);
}
const pluginsDir = path.join(ROOT, 'plugins');
if (pluginManifestSchema && fs.existsSync(pluginsDir)) {
  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(pluginsDir, entry.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    try {
      pluginManifestSchema.parse(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
    } catch (err) {
      failures.push(`pluginManifest: ${toRel(manifestPath)} 校验失败：${err.message}`);
    }
  }
}

// 9. 插件/runtime agent 不得出现审批死锁配置
const yamlFiles = [
  ...walk(path.join(ROOT, 'plugins'), { extensions: ['.yaml', '.yml'] }),
  ...walk(path.join(ROOT, 'runtime'), { extensions: ['.yaml', '.yml'] }),
];
const deadlockMatches = [];
for (const file of yamlFiles) {
  const text = fs.readFileSync(file, 'utf8');
  const blockRe = /interrupt_before\s*:\s*(?:\[[^\]\r\n]*\]|(?:\r?\n[ \t]+-[^\r\n]*)+)/g;
  let match;
  let count = 0;
  while ((match = blockRe.exec(text)) !== null) {
    if (match[0].includes('workbench.approvals.submit_proposal')) count += 1;
  }
  if (count > 0) deadlockMatches.push({ ruleId: 'deadlockInterruptBefore', file: toRel(file), count });
}
failures.push(...checkAllowlisted('deadlockInterruptBefore', deadlockMatches));

// 10. Web 设计系统红线：禁止硬编码色值、未消毒 HTML、旧静态原型残留
const webTokenFile = path.resolve(ROOT, 'apps', 'web', 'src', 'design-system', 'tokens.css');
const webColorPolicyFiles = webSourceFiles.filter((file) => path.resolve(file) !== webTokenFile);
failures.push(
  ...checkAllowlisted(
    'webHardcodedColor',
    findMatches('webHardcodedColor', webColorPolicyFiles, /#[0-9a-fA-F]{3,8}\b/g)
  )
);
failures.push(
  ...checkAllowlisted(
    'webUnsafeHtml',
    findMatches(
      'webUnsafeHtml',
      webSourceFiles,
      /dangerouslySetInnerHTML|\binnerHTML\s*=/g
    )
  )
);
for (const legacyPath of ['apps/web/js', 'apps/web/css', 'apps/server/public/index.html']) {
  if (fs.existsSync(path.join(ROOT, legacyPath))) {
    failures.push(`webLegacyPrototype: 旧静态前端残留 ${legacyPath}`);
  }
}

// 11. 启动期不得再用 raw CREATE/ALTER TABLE 拼凑 schema（统一走 Drizzle 迁移）
const dbBootstrapPath = path.join(ROOT, 'apps', 'server', 'src', 'db', 'index.ts');
if (fs.existsSync(dbBootstrapPath)) {
  const text = fs.readFileSync(dbBootstrapPath, 'utf8');
  if (/\b(?:CREATE\s+(?:TABLE|INDEX|UNIQUE\s+INDEX|VIRTUAL\s+TABLE)|ALTER\s+TABLE)\b/i.test(text)) {
    failures.push(
      'startupSchemaSql: apps/server/src/db/index.ts 不得包含 raw CREATE/ALTER TABLE；请使用 Drizzle 迁移'
    );
  }
}

// 12. 禁止已删除的旧适配器与假多用户登录文件回潮
const removedLegacyFiles = [
  'apps/server/src/ai-runtime/adapters/mock-external.adapter.ts',
  'apps/server/src/ai-runtime/adapters/local-process.adapter.ts',
  'apps/server/src/domain/workspace-auth-service.ts',
  'apps/server/src/routes/auth.ts',
];
for (const relPath of removedLegacyFiles) {
  if (fs.existsSync(path.join(ROOT, relPath))) {
    failures.push(`removedLegacyFile: 已删除的旧文件回潮 ${relPath}`);
  }
}

if (failures.length > 0) {
  console.error('\n[guardrails] FAILED');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('[guardrails] OK');
