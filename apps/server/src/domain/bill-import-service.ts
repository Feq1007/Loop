import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { acceptanceCriteria, aiSessions, tasks } from '../db/schema.js';
import { dateKeyInTimeZone } from '@workplatform/shared';
import { config, isInsideDir, nowIso, sanitizeFolderPart } from '../config.js';
import { createPluginRecord } from './plugin-record-service.js';
import { tagBillText } from './bill-tagging.js';
import {
  addAcceptanceEvidence,
  createIdeaTask,
  registerArtifact,
  saveTaskMarkdownArtifact,
} from './task-service.js';
import { getSessionDetail } from './session-service.js';

function decodeCsvBuffer(buf: Buffer): string {
  const utf8 = buf.toString('utf-8');
  if (!utf8.includes('\uFFFD')) return utf8.replace(/^\uFEFF/, '');
  try {
    return new TextDecoder('gb18030').decode(buf).replace(/^\uFEFF/, '');
  } catch {
    return utf8.replace(/^\uFEFF/, '');
  }
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export interface ParsedBillRow {
  date: string;
  direction: 'expense' | 'income';
  amount: number;
  category: string;
  merchant: string;
  note: string;
  provider: 'alipay' | 'wechat';
}

export function parseAlipayOrWechatCsv(
  rawText: string,
  providerHint: 'alipay' | 'wechat'
): ParsedBillRow[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // 自动定位表头行（支付宝/微信 CSV 前面通常有 5~25 行账单说明）
  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 40); i += 1) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length >= 4 && cols.some((c) => /交易时间|交易创建时间|时间|日期/.test(c)) && cols.some((c) => /金额/.test(c))) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }

  const parsed: ParsedBillRow[] = [];
  const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;

  const findCol = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const idxTime = headerIdx >= 0 ? findCol(/交易时间|交易创建时间|时间|日期/) : 0;
  const idxDir = headerIdx >= 0 ? findCol(/收\/支|收支/) : 4;
  const idxAmt = headerIdx >= 0 ? findCol(/金额/) : 5;
  const idxMerchant = headerIdx >= 0 ? findCol(/交易对方|商户/) : 2;
  const idxItem = headerIdx >= 0 ? findCol(/商品说明|商品|备注/) : 3;
  const idxCat = headerIdx >= 0 ? findCol(/交易分类|交易类型|分类/) : 1;

  for (let i = startRow; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('---') || line.startsWith('共') || line.startsWith('导出')) continue;
    const cols = splitCsvLine(line);
    if (cols.length < 3) continue;

    const rawAmt = (cols[idxAmt] || '').replace(/[¥￥,\s元]/g, '');
    const amount = Number(rawAmt);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const dirCell = (cols[idxDir] || '').trim();
    if (/不计收支|中性|\/$/.test(dirCell)) continue;
    const direction: 'expense' | 'income' = /收入|收款|转入/.test(dirCell) ? 'income' : 'expense';

    const rawTime = (cols[idxTime] || '').trim();
    const dateMatch = rawTime.match(/(\d{4}[-/]\d{1,2}[-/]\d{1,2})/);
    const date = dateMatch
      ? dateMatch[1].replace(/\//g, '-')
      : dateKeyInTimeZone(new Date(), config.appTimezone);

    const merchant = (cols[idxMerchant] || '').replace(/^"|"$/g, '').trim() || (providerHint === 'alipay' ? '支付宝商户' : '微信商户');
    const item = (cols[idxItem] || '').replace(/^"|"$/g, '').trim();
    const rawCat = (cols[idxCat] || '').replace(/^"|"$/g, '').trim();

    const tagged = tagBillText({ text: `${merchant} ${item} ${rawCat} ${amount}元` });
    const category =
      rawCat && !['商户消费', '扫二维码付款', '转账', '/', '其他'].includes(rawCat)
        ? rawCat
        : tagged.category;

    parsed.push({
      date,
      direction,
      amount: Number(amount.toFixed(2)),
      category,
      merchant,
      note: item ? `${merchant} · ${item}` : merchant,
      provider: providerHint,
    });
  }

  return parsed;
}

export function importWealthBillFile(input: {
  provider: 'alipay' | 'wechat';
  fileName: string;
  base64Data?: string;
  rawText?: string;
  taskId?: string;
}) {
  let rawText = input.rawText || '';
  let rawBuf: Buffer;
  if (input.base64Data) {
    const cleaned = input.base64Data.includes(',') ? input.base64Data.split(',')[1] : input.base64Data;
    rawBuf = Buffer.from(cleaned, 'base64');
    rawText = decodeCsvBuffer(rawBuf);
  } else {
    rawBuf = Buffer.from(rawText, 'utf-8');
  }

  const rows = parseAlipayOrWechatCsv(rawText, input.provider);
  const providerLabel = input.provider === 'alipay' ? '支付宝' : '微信';

  // 1. 保存原始账单文件到任务目录或 08_财富记录/_bills
  let relDir = '08_财富记录/_bills';
  if (input.taskId) {
    const t = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
    if (t) relDir = `${t.vaultPath}/bills`;
  }
  const safeName = `${input.provider}_${Date.now()}_${sanitizeFolderPart(input.fileName.replace(/\.[^.]+$/, ''))}${path.extname(input.fileName) || '.csv'}`;
  const relPath = `${relDir}/${safeName}`.replace(/\\/g, '/');
  const fullPath = path.resolve(config.vaultRoot, relPath);
  if (!isInsideDir(config.vaultRoot, fullPath)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, rawBuf);

  // 2. 批量写入不可篡改台账 plugin_records
  const batchId = `imp_${ulid()}`;
  let totalExpense = 0;
  let totalIncome = 0;
  const insertedRecords = [];

  for (const r of rows) {
    if (r.direction === 'income') totalIncome += r.amount;
    else totalExpense += r.amount;

    const rec = createPluginRecord({
      pluginId: 'wealth-ledger',
      taskId: input.taskId,
      recordType: 'ledger_entry',
      dataJson: {
        date: r.date,
        direction: r.direction,
        category: r.category,
        amount: r.amount,
        merchant: r.merchant,
        note: `[${providerLabel}导入] ${r.note}`,
        provider: r.provider,
        importBatchId: batchId,
        sourceFile: relPath,
      },
    });
    insertedRecords.push(rec);
  }

  // 3. 若关联了任务，自动登记产物 Artifact + 绑定对应闭环标准证据
  let artifact = null;
  let evidence = null;
  if (input.taskId) {
    artifact = registerArtifact({
      taskId: input.taskId,
      artifactType: 'bill_csv',
      title: `${providerLabel}账单导入 (${rows.length} 笔)`,
      vaultPath: relPath,
      mimeType: 'text/csv',
      meta: {
        provider: input.provider,
        parsedCount: rows.length,
        totalExpense: Number(totalExpense.toFixed(2)),
        totalIncome: Number(totalIncome.toFixed(2)),
        batchId,
      },
      createdBy: 'plugin',
    });

    const criteria = db
      .select()
      .from(acceptanceCriteria)
      .where(eq(acceptanceCriteria.taskId, input.taskId))
      .all();

    const matchedCrit =
      criteria.find((c) => c.title.includes(providerLabel)) ||
      criteria.find((c) => c.title.includes('账单') || c.title.includes('解析')) ||
      criteria[0];

    if (matchedCrit) {
      evidence = addAcceptanceEvidence({
        taskId: input.taskId,
        criteriaId: matchedCrit.id,
        evidenceType: 'bill_import',
        evidenceRef: relPath,
        summary: `已上传并解析${providerLabel}账单「${input.fileName}」，入账 ${rows.length} 笔（支出 ¥${totalExpense.toFixed(2)} / 收入 ¥${totalIncome.toFixed(2)}）`,
        source: 'plugin',
      });
    }
  }

  return {
    batchId,
    provider: input.provider,
    providerLabel,
    fileName: input.fileName,
    vaultPath: relPath,
    parsedCount: rows.length,
    totalExpense: Number(totalExpense.toFixed(2)),
    totalIncome: Number(totalIncome.toFixed(2)),
    artifact,
    evidence,
    sampleRecords: insertedRecords.slice(0, 5),
  };
}

export function crystallizeIdeaFromSession(input: {
  sessionId?: string;
  title: string;
  goalNote?: string;
  taskType?: 'one_off' | 'recurring';
  recurrenceRule?: string;
  plannedStartAt?: string;
  recommendedCategoryDir?: string;
  priority?: number;
  energyCost?: number;
  estimatedMinutes?: number;
  tags?: string[];
  customCriteria?: string[];
  summaryMarkdown?: string;
}) {
  const sesDetail = input.sessionId ? getSessionDetail(input.sessionId) : null;
  const msgs = sesDetail?.messages || [];

  const title = input.title.trim();
  if (!title) throw new Error('TITLE_REQUIRED');

  const taskType = input.taskType || 'one_off';
  const tags = Array.from(
    new Set([
      ...(input.tags || []),
      '灵感启迪',
      taskType === 'recurring' ? '周期任务' : '一次性任务',
    ])
  );

  // 生成结构化对话总结 Markdown
  const transcriptLines = msgs
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => `### ${m.role === 'user' ? '我的想法 / 追问' : 'AI 启迪参谋分析'}\n\n${m.content.trim()}`)
    .join('\n\n---\n\n');

  const summaryMd =
    input.summaryMarkdown?.trim() ||
    [
      `# 灵感启迪总结 · ${title}`,
      '',
      `> **沉淀时间**：${nowIso().slice(0, 16).replace('T', ' ')}`,
      `> **任务类型**：${taskType === 'recurring' ? `周期性任务（${input.recurrenceRule || '按计划循环'}）` : '一次性任务'}`,
      `> **预计开始处理时间**：${input.plannedStartAt || '待定'}`,
      `> **建议归属模块**：\`${input.recommendedCategoryDir || '09_其他'}\``,
      '',
      '## 核心目标说明',
      input.goalNote?.trim() || title,
      '',
      ...(input.customCriteria && input.customCriteria.length > 0
        ? ['## 预设闭环验收条件', ...input.customCriteria.map((c) => `- [ ] ${c}`), '']
        : []),
      '## 启迪探讨与多维参考完整记录',
      transcriptLines || '（直接沉淀，无额外多轮记录）',
      '',
    ].join('\n');

  const ideaTask = createIdeaTask({
    title,
    goalNote: input.goalNote?.trim() || summaryMd.slice(0, 260),
    tags,
    taskType,
    recurrenceRule: input.recurrenceRule,
    plannedStartAt: input.plannedStartAt,
    recommendedCategoryDir: input.recommendedCategoryDir,
    priority: input.priority ?? 2,
    energyCost: input.energyCost ?? 2,
    estimatedMinutes: input.estimatedMinutes ?? 45,
    customCriteria: input.customCriteria,
    actorType: 'user',
  });

  const artifact = saveTaskMarkdownArtifact({
    taskId: ideaTask.id,
    relFileName: 'incubation_summary.md',
    title: `灵感启迪对话总结 · ${title}`,
    content: summaryMd,
    artifactType: 'incubation_summary',
  });

  if (input.sessionId && sesDetail) {
    db.update(aiSessions)
      .set({ taskId: ideaTask.id, updatedAt: nowIso() })
      .where(eq(aiSessions.id, input.sessionId))
      .run();
  }

  return {
    task: ideaTask,
    artifact,
    summaryPath: artifact.vaultPath,
  };
}
