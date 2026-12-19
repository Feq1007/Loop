import { z } from 'zod';

export const BillTagOutputSchema = z.object({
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

export type BillTagOutput = z.infer<typeof BillTagOutputSchema>;

const BILL_RULES: Array<{
  category: BillTagOutput['category'];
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

/** 账单文本打标：仅用于账单导入和财富记录，不再承担捕获分类/fast-lane 路由。 */
export function tagBillText(input: { text: string }): BillTagOutput {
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

  return BillTagOutputSchema.parse({
    category,
    direction,
    amount: amount !== null && !Number.isNaN(amount) ? amount : null,
    merchant: merchantMatch ? merchantMatch[1] : null,
    confidence: matched ? Math.min(0.96, 0.72 + bestScore * 0.05) : 0.45,
    note: raw.slice(0, 120) || '快速记账',
  });
}
