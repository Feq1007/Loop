import { z } from 'zod';
import { CATEGORY_MAP } from '../config.js';

export const FastLaneClassifyOutputSchema = z.object({
  suggestedTitle: z.string().min(1).max(80),
  categoryDir: z.string(),
  priority: z.number().int().min(1).max(4),
  estimatedMinutes: z.number().int().min(15).max(480),
  energyCost: z.number().int().min(1).max(5),
  tags: z.array(z.string()).max(6),
  dueHint: z.string().nullable(),
  shouldEscalateDeep: z.boolean(),
  rationale: z.string(),
});

export type FastLaneClassifyOutput = z.infer<typeof FastLaneClassifyOutputSchema>;

export const FastLaneBillTagOutputSchema = z.object({
  category: z.enum([
    '餐饮美食',
    '交通出行',
    '数码设备',
    '学习书籍',
    '影音娱乐',
    '居住水电',
    '医疗健康',
    '日用购物',
    '投资理财',
    '收入薪资',
    '其他',
  ]),
  direction: z.enum(['expense', 'income']),
  amount: z.number().nonnegative().nullable(),
  merchant: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  note: z.string(),
});

export type FastLaneBillTagOutput = z.infer<typeof FastLaneBillTagOutputSchema>;

const CATEGORY_RULES: Array<{ dir: string; keywords: string[]; defaultMins: number; defaultEnergy: number }> = [
  {
    dir: '03_视频制作',
    keywords: ['视频', '剪辑', '拉片', '分镜', '脚本', 'b站', 'bilibili', 'youtube', '口播', '成片', '录屏', '字幕'],
    defaultMins: 90,
    defaultEnergy: 4,
  },
  {
    dir: '05_开发计划',
    keywords: ['开发', '代码', 'bug', '修复', '重构', 'api', '前端', '后端', '脚本', '部署', '测试', 'react', 'python', 'typescript', 'sqlite', 'mcp', 'git'],
    defaultMins: 120,
    defaultEnergy: 4,
  },
  {
    dir: '02_阅读计划',
    keywords: ['阅读', '读书', '书摘', '论文', '电子书', '精读', '章节', '笔记', '书评', '专栏'],
    defaultMins: 60,
    defaultEnergy: 3,
  },
  {
    dir: '08_财富记录',
    keywords: ['账单', '记账', '支出', '消费', '报销', '工资', '预算', '水电费', '房租', '花了', '元', '块钱', '冲正'],
    defaultMins: 30,
    defaultEnergy: 1,
  },
  {
    dir: '07_金融学习',
    keywords: ['财报', '股票', '基金', '宏观', '金融', '期权', '估值', '利率', '研报', 'etf'],
    defaultMins: 60,
    defaultEnergy: 3,
  },
  {
    dir: '04_游戏制作',
    keywords: ['游戏', '关卡', 'unity', 'godot', 'shader', '建模', 'glb', '玩法', '角色', '策划案'],
    defaultMins: 120,
    defaultEnergy: 4,
  },
  {
    dir: '06_个人成长',
    keywords: ['健身', '跑步', '复盘', '习惯', '冥想', '英语', '早睡', '体检', '日记', '总结'],
    defaultMins: 45,
    defaultEnergy: 2,
  },
];

const BILL_RULES: Array<{
  category: FastLaneBillTagOutput['category'];
  direction: 'expense' | 'income';
  keywords: string[];
}> = [
  { category: '收入薪资', direction: 'income', keywords: ['工资', '薪资', '入账', '奖金', '稿费', '分红', '报销到账', '收入'] },
  { category: '餐饮美食', direction: 'expense', keywords: ['咖啡', '午饭', '晚饭', '早餐', '外卖', '奶茶', '餐厅', '火锅', '烧烤', '瑞幸', '星巴克', '美团', '麦当劳', '吃饭'] },
  { category: '交通出行', direction: 'expense', keywords: ['地铁', '打车', '滴滴', '高铁', '机票', '加油', '停车', '公交', '出行', '高速'] },
  { category: '数码设备', direction: 'expense', keywords: ['硬盘', '显卡', '键盘', '鼠标', '显示器', '麦克风', '相机', '手机', '电脑', '云服务', '域名', 'api充值', 'deepseek', 'openai'] },
  { category: '学习书籍', direction: 'expense', keywords: ['买书', '书籍', '课程', '专栏', '电子书', '知网', '培训', '学习'] },
  { category: '影音娱乐', direction: 'expense', keywords: ['电影', '会员', 'netflix', 'spotify', 'steam', '游戏', '演唱会', '音乐'] },
  { category: '居住水电', direction: 'expense', keywords: ['房租', '电费', '水费', '燃气', '物业', '宽带', '网费', '话费'] },
  { category: '医疗健康', direction: 'expense', keywords: ['医院', '买药', '体检', '牙科', '挂号', '健身房'] },
  { category: '投资理财', direction: 'expense', keywords: ['定投', '基金', '买入', '理财', '保险'] },
  { category: '日用购物', direction: 'expense', keywords: ['超市', '淘宝', '京东', '拼多多', '纸巾', '日用品', '衣服', '快递'] },
];

function extractDueHint(text: string): string | null {
  const now = new Date();
  const addDays = (d: number) => {
    const dt = new Date(now.getTime() + d * 24 * 3600 * 1000);
    return dt.toISOString().slice(0, 10);
  };
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];
  if (text.includes('今天') || text.includes('今晚') || text.includes('今日')) return addDays(0);
  if (text.includes('明天') || text.includes('明日')) return addDays(1);
  if (text.includes('后天')) return addDays(2);
  if (text.includes('本周') || text.includes('周末')) return addDays(3);
  if (text.includes('下周')) return addDays(7);
  return null;
}

/**
 * Fast Lane (<2s 无状态结构化捕获与分类)
 * 严格使用 Zod Schema 校验输出，毫秒级响应，不阻塞主业务链路。
 */
export function classifyCaptureFastLane(input: { text: string }): FastLaneClassifyOutput {
  const raw = (input.text || '').trim();
  const lower = raw.toLowerCase();

  let bestDir = '01_idea记录';
  let bestScore = 0;
  let defaultMins = 45;
  let defaultEnergy = 2;
  const matchedKeywords: string[] = [];

  for (const rule of CATEGORY_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) {
        score += kw.length >= 3 ? 2 : 1;
        if (matchedKeywords.length < 4) matchedKeywords.push(kw);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestDir = rule.dir;
      defaultMins = rule.defaultMins;
      defaultEnergy = rule.defaultEnergy;
    }
  }

  const urgent = /紧急|今天|立刻|马上|deadline|截止|线上故障|阻塞|p0|p1/i.test(raw);
  const lowPrio = /有空|以后|顺便|随便看看|备选/i.test(raw);
  const priority = urgent ? 1 : lowPrio ? 3 : 2;

  const minMatch = raw.match(/(\d+)\s*(分钟|min)/i);
  const hourMatch = raw.match(/(\d+(?:\.\d+)?)\s*(小时|h\b)/i);
  let estimatedMinutes = defaultMins;
  if (minMatch) estimatedMinutes = Math.max(15, Math.min(480, Number(minMatch[1])));
  else if (hourMatch) estimatedMinutes = Math.max(15, Math.min(480, Math.round(Number(hourMatch[1]) * 60)));

  const shouldEscalateDeep =
    raw.length >= 90 ||
    /调研|对比|拆解|大纲|切入点|架构|方案|分析一下|深入|系列/.test(raw);

  const cleanTitle = raw
    .replace(/https?:\/\/[^\s)]+/g, '')
    .replace(/^(今天|明天|后天|下周|提醒我|记得|想做|需要|帮我)\s*/g, '')
    .trim()
    .slice(0, 48) || raw.slice(0, 48) || '未命名灵感';

  const tags = Array.from(
    new Set([
      ...(CATEGORY_MAP[bestDir] ? [CATEGORY_MAP[bestDir].label] : []),
      ...matchedKeywords.slice(0, 3),
    ])
  );

  return FastLaneClassifyOutputSchema.parse({
    suggestedTitle: cleanTitle,
    categoryDir: bestDir,
    priority,
    estimatedMinutes,
    energyCost: defaultEnergy,
    tags,
    dueHint: extractDueHint(raw),
    shouldEscalateDeep,
    rationale:
      bestScore > 0
        ? `命中领域特征词 [${matchedKeywords.slice(0, 3).join(', ')}]，建议归类至 ${bestDir}`
        : '未命中特定领域强特征，建议先落入 01_idea记录 收集箱孵化',
  });
}

/**
 * Fast Lane (<2s 账单文本速记自动打标)
 */
export function tagBillFastLane(input: { text: string }): FastLaneBillTagOutput {
  const raw = (input.text || '').trim();
  const lower = raw.toLowerCase();

  let matched: (typeof BILL_RULES)[number] | null = null;
  let bestScore = 0;

  for (const rule of BILL_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) score += kw.length;
    }
    if (score > bestScore) {
      bestScore = score;
      matched = rule;
    }
  }

  const currencySuffixMatch = raw.match(/(\d+(?:\.\d{1,2})?)\s*(?:元|块钱|块|rmb|cny)/i);
  const currencyPrefixMatch = raw.match(/(?:¥|￥)\s*(\d+(?:\.\d{1,2})?)/);
  const verbAmountMatch = raw.match(/(?:花了|支出|收入|消费|买了|充值|到账|共)\s*(\d+(?:\.\d{1,2})?)/);
  const standaloneMatch = raw.match(/(?<![A-Za-z0-9.])(\d+(?:\.\d{1,2})?)(?![A-Za-z0-9.])/);
  const amountStr =
    currencySuffixMatch?.[1] ||
    currencyPrefixMatch?.[1] ||
    verbAmountMatch?.[1] ||
    standaloneMatch?.[1] ||
    null;
  const amount = amountStr !== null ? Number(amountStr) : null;

  const category = matched ? matched.category : '其他';
  const direction = matched ? matched.direction : /收入|进账|到账|赚了/.test(raw) ? 'income' : 'expense';
  const merchantMatch = raw.match(/(瑞幸|星巴克|美团|京东|淘宝|拼多多|滴滴|麦当劳|盒马|山姆|steam|deepseek|openai)/i);

  return FastLaneBillTagOutputSchema.parse({
    category,
    direction,
    amount: amount !== null && !Number.isNaN(amount) ? amount : null,
    merchant: merchantMatch ? merchantMatch[1] : null,
    confidence: matched ? Math.min(0.96, 0.72 + bestScore * 0.05) : 0.45,
    note: raw.slice(0, 120) || '快速记账',
  });
}
