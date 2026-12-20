import type { ChatIntentClassification, UrlHint } from '@workplatform/shared';
import type { ParseSource } from './parse-job-service.js';

const GITHUB_RESERVED_OWNERS = new Set([
  'about',
  'collections',
  'events',
  'explore',
  'features',
  'login',
  'marketplace',
  'notifications',
  'orgs',
  'pricing',
  'search',
  'settings',
  'signup',
  'sponsors',
  'topics',
  'trending',
  'users',
]);

const VIDEO_PLATFORM_LABELS: Array<{ domains: string[]; label: string }> = [
  { domains: ['bilibili.com', 'b23.tv'], label: 'B站' },
  { domains: ['youtube.com', 'youtu.be'], label: 'YouTube' },
  { domains: ['vimeo.com'], label: 'Vimeo' },
];

const SOCIAL_PLATFORM_LABELS: Array<{ domains: string[]; label: string }> = [
  { domains: ['douyin.com', 'v.douyin.com', 'iesdouyin.com'], label: '抖音' },
  { domains: ['xiaohongshu.com', 'xhslink.com'], label: '小红书' },
  { domains: ['x.com', 'twitter.com', 't.co'], label: 'X' },
  { domains: ['weibo.com', 'm.weibo.cn'], label: '微博' },
  { domains: ['okjike.com', 'jike.city'], label: '即刻' },
];

const ARTICLE_PLATFORM_LABELS: Array<{ domains: string[]; label: string }> = [
  { domains: ['mp.weixin.qq.com'], label: '微信公众号' },
  { domains: ['zhihu.com', 'zhuanlan.zhihu.com'], label: '知乎' },
  { domains: ['arxiv.org'], label: 'arXiv' },
  { domains: ['medium.com'], label: 'Medium' },
  { domains: ['substack.com'], label: 'Substack' },
  { domains: ['notion.so', 'notion.site'], label: 'Notion' },
];

function matchPlatformLabel(
  host: string,
  table: Array<{ domains: string[]; label: string }>
): string | null {
  for (const entry of table) {
    if (entry.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return entry.label;
    }
  }
  return null;
}

export const DEEP_TRIGGERS = [
  '搜索',
  '查一下',
  '调研',
  '对比',
  '拆解',
  '怎么做好',
  '切入点',
  '系列',
  '大纲',
  '深入',
  '展开',
  '分析一下',
  '下载',
  '抓取',
  '拉片',
  '总结这个',
  '读取链接',
  '帮我',
  '执行',
  '排期',
  '写代码',
  '团队',
  '委派',
];

export function isStatusQuery(text: string): boolean {
  const s = String(text || '').trim();
  if (!s || s.length > 80) return false;
  return /(解析|任务).*(进度|状态|好了|完成|到哪)|进度|好了吗|完成了吗|还在解析|还在处理|解析好了吗/.test(s);
}

export function isRetryParseRequest(text: string): boolean {
  const s = String(text || '').trim();
  if (!s || isStatusQuery(s)) return false;
  return /重试|重新解析|再解析|再试一次|重新抓|再抓一次|重新拉|重新下载|再拉一次|重新获取|再获取|改(成|为)?公开|设置成\s*public|改为\s*public|已经?公开|retry|re-?parse|try again/i.test(
    s
  );
}

export function isDownloadRepoRequest(text: string): boolean {
  const s = String(text || '').trim();
  if (!s) return false;
  if (
    /不(用|要|必)?下载(源码|代码|仓库|项目|压缩包|zip)?|别下载(源码|代码|仓库|项目)?|只看(简介|readme|介绍)|don'?t\s+download|no\s+download|skip\s+download/i.test(
      s
    )
  ) {
    return false;
  }
  return /(下载|拉取|打包|保存|备份|clone|fetch|download).{0,12}(源码|代码仓|代码|仓库|项目源码|zip|压缩包|repo|repository|source(\s*code)?)|(源码|代码仓|代码|仓库|zip|压缩包).{0,10}(下载|拉下来|下下来|保存下来|打包下来|clone)/i.test(
    s
  );
}

export function shouldEscalateToDeepWorker(
  content: string,
  forceDeep?: boolean,
  agentId?: string,
  teamId?: string
): boolean {
  if (forceDeep || agentId || teamId) return true;
  if (content.length >= 90) return true;
  return DEEP_TRIGGERS.some((kw) => content.includes(kw));
}

function matchVideoPlatform(host: string): string | null {
  for (const entry of VIDEO_PLATFORM_LABELS) {
    if (entry.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return entry.label;
    }
  }
  return null;
}

export function inferUrlHint(rawUrl: string): UrlHint {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      url: rawUrl,
      kind: 'webpage',
      platform: 'unknown',
      host: '',
      inferredSummary: `网页链接（${rawUrl.slice(0, 80)}）`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (host === 'github.com' || host === 'www.github.com') {
    if (segments.length >= 2 && !GITHUB_RESERVED_OWNERS.has(segments[0].toLowerCase())) {
      const owner = segments[0];
      const repo = segments[1].replace(/\.git$/i, '');
      if (segments.length === 2) {
        return {
          url: rawUrl,
          kind: 'github_repo',
          platform: 'GitHub',
          host,
          owner,
          repo,
          inferredSummary: `GitHub 开源仓库 ${owner}/${repo}`,
        };
      }
      const section = segments[2];
      return {
        url: rawUrl,
        kind: 'github_resource',
        platform: 'GitHub',
        host,
        owner,
        repo,
        inferredSummary: `GitHub 仓库资源 ${owner}/${repo}（${section}）`,
      };
    }
    return {
      url: rawUrl,
      kind: 'github_resource',
      platform: 'GitHub',
      host,
      inferredSummary: `GitHub 页面 ${parsed.pathname || '/'}`,
    };
  }

  const socialPlatform = matchPlatformLabel(host, SOCIAL_PLATFORM_LABELS);
  if (socialPlatform) {
    return {
      url: rawUrl,
      kind: 'social_post',
      platform: socialPlatform,
      host,
      inferredSummary: `${socialPlatform} 分享内容（${host}）`,
    };
  }

  const videoPlatform = matchVideoPlatform(host);
  if (videoPlatform) {
    return {
      url: rawUrl,
      kind: 'video',
      platform: videoPlatform,
      host,
      inferredSummary: `${videoPlatform} 视频链接（${host}）`,
    };
  }

  const articlePlatform = matchPlatformLabel(host, ARTICLE_PLATFORM_LABELS);
  if (articlePlatform) {
    return {
      url: rawUrl,
      kind: 'article',
      platform: articlePlatform,
      host,
      inferredSummary: `${articlePlatform} 文章链接（${host}）`,
    };
  }

  const pathPreview = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.slice(0, 48) : '';
  return {
    url: rawUrl,
    kind: 'webpage',
    platform: host,
    host,
    inferredSummary: `网页链接（${host}${pathPreview}）`,
  };
}

function extractUserQuestion(content: string): string {
  const withoutUrls = String(content || '').replace(
    /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi,
    ' '
  );
  return withoutUrls
    .replace(
      /(复制此链接[，,]?打开(Douyin|抖音)搜索[，,]?直接观看视频[！!]?|打开小红书[A-Za-z]*\s*查看.*|长按复制此条消息.*)/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .replace(/^[\s:：,，。;；!！?？、\-—]+|[\s:：,，。;；!！?？、\-—]+$/g, '')
    .trim();
}

function isParseOnlyInstruction(userQuestion: string): boolean {
  if (!userQuestion) return true;
  if (/(只下载|仅下载|不要分析|不用分析|先别分析|仅解析|只解析|only\s+(download|parse|fetch|save)|download\s+only|parse\s+only)/i.test(userQuestion)) {
    return true;
  }
  if (
    userQuestion.length <= 12 &&
    /^(请|帮我)?(下载|解析|抓取|保存|拉取|拉片|转写|转一下|备份|收藏|记录)(这个|一下|链接|下来|它|视频|网页|文档|文件)?$/.test(
      userQuestion
    )
  ) {
    return true;
  }
  return (
    userQuestion.length <= 28 &&
    /^(please\s+)?(parse|download|fetch|save|extract|transcribe|ocr|archive)(\s+(this|it|url|link|file|pdf|page|video))?$/i.test(
      userQuestion
    )
  );
}

export function classifyChatTurnIntent(input: {
  content: string;
  sources: ParseSource[];
  existingParseJobsCount: number;
  hasGithubParseJob?: boolean;
  forceDeep?: boolean;
  agentId?: string;
  teamId?: string;
  requestedAction: string[];
}): ChatIntentClassification {
  const urlHints = input.sources
    .filter((s): s is Extract<ParseSource, { type: 'url' }> => s.type === 'url')
    .map((s) => inferUrlHint(s.url));
  const userQuestion = extractUserQuestion(input.content);

  if (input.sources.length > 0) {
    if (isParseOnlyInstruction(userQuestion)) {
      return {
        tier: 'rule_regex',
        intent: 'parse_only',
        confidence: 0.96,
        needsBackgroundParse: true,
        needsImmediateExplore: false,
        userQuestion,
        urlHints,
        requestedAction: input.requestedAction,
        reason: userQuestion
          ? '规则命中外部来源且用户仅要求执行下载/解析动作'
          : '规则命中外部来源且未附带额外提问，进入纯解析模式',
      };
    }

    return {
      tier: 'rule_regex',
      intent: 'explore_with_source',
      confidence: 0.94,
      needsBackgroundParse: true,
      needsImmediateExplore: true,
      userQuestion,
      urlHints,
      requestedAction: input.requestedAction,
      reason: '规则同时命中外部来源与自然语言提问，启用后台解析 + 即时初步探索双轨流程',
    };
  }

  if (input.existingParseJobsCount > 0 && isStatusQuery(input.content)) {
    return {
      tier: 'rule_regex',
      intent: 'parse_status_query',
      confidence: 0.92,
      needsBackgroundParse: false,
      needsImmediateExplore: false,
      userQuestion,
      urlHints: [],
      requestedAction: [],
      reason: '当前会话已有解析任务且命中状态查询规则',
    };
  }

  if (
    input.existingParseJobsCount > 0 &&
    input.hasGithubParseJob &&
    isDownloadRepoRequest(input.content)
  ) {
    return {
      tier: 'rule_regex',
      intent: 'parse_download_repo',
      confidence: 0.94,
      needsBackgroundParse: true,
      needsImmediateExplore: false,
      userQuestion,
      urlHints: [],
      requestedAction: ['download', 'download_repo', 'analyze'],
      reason: '当前会话已有 GitHub 解析任务且用户要求下载代码仓源码包',
    };
  }

  if (input.existingParseJobsCount > 0 && isRetryParseRequest(input.content)) {
    return {
      tier: 'rule_regex',
      intent: 'parse_retry',
      confidence: 0.93,
      needsBackgroundParse: true,
      needsImmediateExplore: false,
      userQuestion,
      urlHints: [],
      requestedAction: ['download', 'analyze'],
      reason: '当前会话已有解析任务且命中重试解析规则',
    };
  }

  if (input.existingParseJobsCount > 0) {
    return {
      tier: 'heuristic',
      intent: 'content_followup',
      confidence: 0.85,
      needsBackgroundParse: false,
      needsImmediateExplore: true,
      userQuestion,
      urlHints: [],
      requestedAction: [],
      reason: '当前会话已有解析任务，结合已有资料进入内容追问分析',
    };
  }

  if (
    shouldEscalateToDeepWorker(input.content, input.forceDeep, input.agentId, input.teamId)
  ) {
    return {
      tier: 'heuristic',
      intent: 'deep_explore',
      confidence: 0.8,
      needsBackgroundParse: false,
      needsImmediateExplore: true,
      userQuestion,
      urlHints: [],
      requestedAction: [],
      reason: '触发深度探索规则或显式指定 Agent/Team',
    };
  }

  return {
    tier: 'heuristic',
    intent: 'fast_lane',
    confidence: 0.78,
    needsBackgroundParse: false,
    needsImmediateExplore: false,
    userQuestion,
    urlHints: [],
    requestedAction: [],
    reason: '未命中外部来源或深度触发条件，走快速通道',
  };
}

export function buildInitialExplorePrompt(input: {
  content: string;
  intent: ChatIntentClassification;
  jobs: Array<{ id: string; sourceLabel: string }>;
}): string {
  const hintLines =
    input.intent.urlHints.length > 0
      ? input.intent.urlHints
          .map((h) => `- ${h.inferredSummary}：${h.url}`)
          .join('\n')
      : '- （本次来源为会话附件，后台正在提取内容）';
  const jobLines = input.jobs.map((j) => `- \`${j.id}\`：${j.sourceLabel}`).join('\n');

  return `[双轨探索 · 首轮即时探讨]
用户原始消息：${input.content}
提炼核心问题：${input.intent.userQuestion || '了解并分析该来源的核心内容与价值'}

已通过 URL/来源规则零成本推测的信息（尚未抓取正文）：
${hintLines}

后台已启动的真实解析任务（解析完成后系统会自动将摘要追加到会话末尾并触发补充分析）：
${jobLines}

严格要求：
1. 本轮不要调用任何联网抓取工具（\`net.fetch_url\` / \`net.download_url\`），后台解析任务已在执行中。
2. 严禁虚构尚未抓到的 README、代码结构、星标数、页面正文、数据或功能清单；凡属基于链接名称/域名的推测，必须明确标注为「基于链接推测 / 待解析核实」。
3. 现在就先响应用户问题：
   - 简要回应从链接/问题里识别出的对象与可能关注方向；
   - 列出解析完成后最值得重点核实的 3~4 个维度（如核心定位、主要能力、技术栈/目录结构、适用场景等）；
   - 给用户 1~2 个可继续追问或细化目标的问题，并说明后台解析完成后会自动补充实证分析。
4. 保持简洁、结构化、中文输出。`;
}

export function buildParseSupplementPrompt(input: {
  jobId: string;
  instruction: string;
  actionList: string;
  workspacePath: string;
  workspaceRelDoc: string;
  resultDocPath: string;
  analysisRelOut: string;
  sourceLabel: string;
  parsedTitle: string;
  parsedExcerpt: string;
  extractedKeywords?: string[];
  ocrEngine?: string | null;
  hasPriorDiscussion: boolean;
}): string {
  const keywordsBlock =
    input.extractedKeywords && input.extractedKeywords.length > 0
      ? `\n提取关键词（${input.ocrEngine ? `OCR 引擎: ${input.ocrEngine}` : '内容解析'}）：${input.extractedKeywords.join('、')}\n`
      : '';
  const excerptBlock = input.parsedExcerpt
    ? `\n解析结果核心摘录（供快速核对，完整内容请用 vault.read_file 读取）：\n---\n${input.parsedExcerpt}\n---\n`
    : '';
  const contextLine = input.hasPriorDiscussion
    ? '注意：上方对话历史已包含首轮即时探讨及系统追加的解析汇总。请结合之前的探讨上下文，明确核实或修正首轮推测中的要点，不要重复空泛开头，直接给出实证补充与下一步探讨。'
    : '请结合用户原始要求给出结构化解析结论。';

  return `[后台解析完成 · 上下文补充探讨]
解析任务 ID: ${input.jobId}
来源: ${input.sourceLabel || '（未知）'}
标题: ${input.parsedTitle || '（未命名）'}
用户原始要求: ${input.instruction}
请求动作: ${input.actionList}
工作空间: ${input.workspacePath}
解析结果文档（相对工作空间）: ${input.workspaceRelDoc}
解析结果文档（Vault 相对路径）: ${input.resultDocPath}
${keywordsBlock}${excerptBlock}
${contextLine}

请仅使用 vault.read_file / vault.list_files / vault.write_file：
1. 读取上述解析结果文档（\`${input.workspaceRelDoc}\`）以核实完整细节；
2. 将结构化分析（一句话定位、核心能力/内容要点、结构/技术栈或方法步骤、局限与待核实项、建议后续方向）写入工作空间相对路径 \`${input.analysisRelOut}\`；
3. 在最终回复中以「结合刚才的探讨，补充核实如下」为主线，给出简洁扎实的中文补充结论（若与首轮推测有出入请明确指出）与 2~3 个可继续追问的方向。
禁止重新下载源内容，禁止修改 result.md/result.json。`;
}
