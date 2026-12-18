/* =========================================================
   Loop · 应用逻辑 App Controller (v4 — 一中枢 + 多工坊 · 探索与设计合体)
   多模态 OCR / GitHub 自动拉取 · 边聊边改方案 · 立项档案 · Hub↔Studio 双向联动
   ========================================================= */
(() => {
  'use strict';

  const M = () => window.LoopMotion;
  // 真实后端写桥（data-bridge.js 提供；缺失时用 no-op 兜底，界面行为完全不变）
  const LoopBridge = window.LoopBridge || {
    isLive: false, post() { return Promise.resolve(null); }, patch() { return Promise.resolve(null); },
    put() { return Promise.resolve(null); }, del() { return Promise.resolve(null); },
    bindId() {}, resolveId(id) { return id; }, settle() { return Promise.resolve(null); },
  };

  const ROUTES = ['home', 'explore', 'plan', 'schedule', 'execute', 'review', 'memory', 'motion', 'studio'];
  let currentRoute = null;
  let routeTransitioning = false;

  const KIND_LABELS = { pref: '偏好', decision: '决策', lesson: '经验', fact: '事实' };
  const CLOSURE_META = {
    check: { icon: '#i-closure-check', label: '直接勾选', cls: '', prompt: '可选补充完成备注', placeholder: '已完成' },
    file: { icon: '#i-closure-file', label: '文件/产物闭环', cls: 'is-file', prompt: '产出文件名或路径（必填）', placeholder: '例如：docs/DESIGN_SYSTEM.md 或 PR 截图' },
    link: { icon: '#i-closure-link', label: '链接闭环', cls: 'is-link', prompt: '验证链接 / PR / 发布地址（必填）', placeholder: '例如：https://github.com/feq/loop/pull/24' },
    note: { icon: '#i-closure-note', label: '总结备注闭环', cls: 'is-note', prompt: '验收结论或复盘要点（必填）', placeholder: '例如：实测 20 个任务排期 0 冲突，耗时 120ms' },
  };
  /* 闭环方式图标：统一输出线性 SVG，替代 emoji */
  function closureIconSvg(type, extraCls = '') {
    const meta = CLOSURE_META[type] || CLOSURE_META.check;
    return `<svg class="ic closure-ic ${extraCls}"><use href="${meta.icon}"/></svg>`;
  }
  const DOW_MAP = { 0: '日', 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '日' };
  const STATUS_META = {
    doing: { label: '进行中', cls: '' },
    blocked: { label: '阻塞', cls: 'warn' },
    todo: { label: '待开始', cls: '' },
    done: { label: '已完成', cls: 'ok' },
  };
  const TOPIC_STATUS_META = {
    exploring: { label: '探索中', cls: '' },
    designing: { label: '设计中', cls: 'warn' },
    planned: { label: '已立项·档案', cls: 'ok' },
  };
  const STUDIO_META = {
    'studio-video': { name: '视频工作室', short: 'V', avCls: 'alt', sub: 'Spoke · 6 步视频制作流水线', hue: 'var(--c-research)' },
    'studio-dev': { name: '开发工坊', short: 'D', avCls: 'alt2', sub: 'Spoke · 架构 / PR / 联调发布', hue: 'var(--c-schedule)' },
  };

  /* =========================================================
     共享应用数据模型（Hub 主控台 ↔ Studio 专业工坊 双向同步）
     ========================================================= */
  const store = {
    activeSpace: 'hub', // hub | studio-video | studio-dev
    weekOffset: 0,
    selectedBacklogId: null,
    homeTodayFilter: 'all',
    execScope: 'today',
    taskFilter: 'all',
    execPrio: 'all',
    execSpace: 'all',
    execQuery: '',
    goalSearch: '',
    goalFilter: 'all',
    memFilter: 'all',
    memSearch: '',
    memSort: 'newest',
    memView: 'grid',
    reviewPeriod: 'w',
    adoptedSugs: new Set(),
    editingCalId: null,
    pendingClosure: null,
    timer: { taskId: null, startedAt: 0, intervalId: null },

    // 任务执行时间记录（事实：只新增，不改写）
    timeFilter: 'all',
    timeEntries: [
      { id: 'te-1', taskId: 'tk-2', title: '完善主控台闭环与 28 项动效交互', goal: 'M2 · 开源工作台', hue: 'var(--c-research)', day: 0, start: 21.0, end: 21.5, durSecs: 1800, source: 'timer', note: '组件库动效联调' },
      { id: 'te-2', taskId: 'tk-2', title: '完善主控台闭环与 28 项动效交互', goal: 'M2 · 开源工作台', hue: 'var(--c-research)', day: 0, start: 21.5, end: 21.75, durSecs: 900, source: 'timer', note: '标签动效回归' },
      { id: 'te-3', taskId: 'tk-3', title: '科普第 1 期《一条 SQL 的一生》分镜动画与封面', goal: 'V1 · 硬核科普视频', hue: 'var(--c-plan)', day: 0, start: 20.0, end: 20.1667, durSecs: 600, source: 'timer', note: '分镜草图' },
      { id: 'te-4', taskId: 'tk-meet', title: '周三研发组会同步', goal: '例会日程', hue: 'var(--ink-3)', day: 0, start: 14.0, end: 15.0, durSecs: 3600, source: 'manual', note: '组会同步' },
      { id: 'te-5', taskId: 'tk-1', title: '完成 MCP 工具注册与调用链路', goal: 'M2 · 开源工作台', hue: 'var(--c-execute)', day: 0, start: 10.0, end: 10.4167, durSecs: 1500, source: 'timer', note: 'MCP 工具注册排错' },
      { id: 'te-6', taskId: 'tk-4', title: '实现记忆确认流：AI 提议 → 用户确认 → 写入', goal: 'M2 · 开源工作台', hue: 'var(--c-memory)', day: -1, start: 16.0, end: 16.3333, durSecs: 1200, source: 'timer', note: '记忆 Schema 对齐' },
      { id: 'te-7', taskId: 'tk-5', title: '日历读取与无冲突排期算法验证', goal: 'M2 · 开源工作台', hue: 'var(--c-schedule)', day: -1, start: 21.0, end: 21.25, durSecs: 900, source: 'timer', note: 'ICS 解析器验证' },
      { id: 'te-8', taskId: 'tk-fit', title: '完成本周 3 次力量训练打卡', goal: 'E1 · 体能与精力管理', hue: 'var(--c-memory)', day: -5, start: 19.0, end: 19.75, durSecs: 2700, source: 'timer', note: '力量训练' }
    ],

    // 顶层闪念流星弹幕池（仅首页展示，淡入淡出）
    flashes: [
      { id: 'fl-1', text: '把 MCP 工具错误重试做成可视化时间线', tags: ['开源'], hue: 'var(--c-explore)', time: '20:18' },
      { id: 'fl-2', text: '用 HTML 矢量帧做 B+ 树分裂动画替代 AE', tags: ['科普'], hue: 'var(--c-research)', time: '19:42' },
      { id: 'fl-3', text: '多空间长期记忆支持「跨空间只读引用个人偏好」', tags: ['架构'], hue: 'var(--c-memory)', time: '18:15' },
      { id: 'fl-4', text: '给复盘页加上「每日能量曲线 vs 深度产出」对比', tags: ['复盘'], hue: 'var(--c-review)', time: '16:30' },
      { id: 'fl-5', text: '把 DDIA 第 5 章主从延迟改写成 3 分钟交互图解', tags: ['阅读'], hue: 'var(--c-plan)', time: '昨天' },
    ],
    qcMode: 'flash',
    qcCron: '',

    // 全局 AI 副驾驶（Proposal → Approval 审批流）
    cpMessages: [],
    proposals: [
      {
        id: 'prop-1', module: '时间安排', hue: 'var(--c-schedule)',
        title: '将「阅读 DDIA」移至午饭后 13:00',
        desc: '过去 4 晚阅读被深度工作挤掉，调整至午饭后 30 分钟可避开晚间深度时段冲突。',
        status: 'pending', execType: 'move-reading',
      },
      {
        id: 'prop-2', module: '执行跟踪', hue: 'var(--c-execute)',
        title: '为阻塞 2 天的「MCP 工具注册」发送跟进并启用并行任务',
        desc: '自动记入跟进证据，并将「日历无冲突排期算法验证」置为当前优先推进项。',
        status: 'pending', execType: 'unblock-parallel',
      },
      {
        id: 'prop-3', module: '目标规划', hue: 'var(--c-plan)',
        title: '补全 P3 里程碑缺失的验收标准',
        desc: '为 M4 科普视频流水线写入可量化验收指标：发布 6 期且单期完播率 ≥ 45%。',
        status: 'pending', execType: 'fix-plan-ac',
      },
    ],

    // 01 探索与设计（合体课题空间：意图/资料 + 方案对比 + 立项决策档案）
    activeTopicId: 'tp-workbench',
    activeCanvasTab: 0, // 0=意图与资料, 1=方案对比, 2=立项档案
    topicSearch: '',
    optView: 'cards', // cards | matrix
    adoptStudioChoice: 'studio-dev',
    topics: [
      {
        id: 'tp-workbench',
        title: '重构个人工作台',
        sub: '今天 20:12 · 设计中，可边聊边调方案',
        status: 'designing',
        clarity: 88,
        step: 1,
        studioId: 'studio-dev',
        goalId: 'g-workbench',
        intent: {
          initial: '我想把现在的工作台重新设计一下。现在信息全堆在一起，每天打开都有点抗拒。',
          goal: '重新设计个人工作台的视觉、动效与 AI 闭环流程',
          constraints: ['单人业余开发，每周 10–12h', '保留既有数据实体，遵循动效库先沉淀再引用'],
          real: '消除信息堆叠带来的抗拒感，打造每天愿意打开、并能作为转岗作品集的 AI 工作台',
          scope: '完成设计系统、动效库与 6 大闭环页面的 v1 可演示版本',
          acceptance: '明暗主题和移动端可用，核心闭环可走通，动效可降级，能演示给面试官',
          outOfScope: '暂不重建后端数据层、不做多人协作与真实外部集成',
          memories: ['原则：先跑通最小流程，再全局架构', '偏好：现代简洁、留白克制'],
          status: 'confirmed',
          confirmedAt: '12.16',
          version: 1,
        },
        messages: [
          { role: 'user', html: '我想把现在的工作台重新设计一下。现在信息全堆在一起，每天打开都有点抗拒。' },
          {
            role: 'ai',
            html: `
              <p>已结合你的长期记忆（<b>偏好留白克制</b> + <b>每周业余 10–12h</b>）检索了 4 份本地笔记与标杆架构，并在右侧画布生成了 3 套候选方案。</p>
              <p>你可以点右侧「<b>方案对比</b>」查看，也可以<b>直接在这里告诉我怎么改</b>（比如「把周期压到 5 周」或「融合 A 和 B」），或者点下方按钮体验发送 GitHub 截图自动拉取研究！</p>
              <div class="choice-row">
                <button class="choice" data-reply="merge">融合方案 A 的稳妥与方案 B 的闭环生成方案 D</button>
                <button class="choice" data-reply="compress">把周期压缩到 5 周内先出可演示版</button>
              </div>
            `,
          },
        ],
        research: {
          weights: { effort: 3, ux: 4, risk: 3 },
          sources: [
            { id: 's1', icon: '#i-file', tag: '本地笔记', title: '个人工作台 30 天使用痛点记录（信息密度与跳出率）', meta: '知识库 · 12.12 · 相关度 96%', pinned: true },
            { id: 's2', icon: '#i-code', tag: '开源标杆', title: 'Linear / Raycast 交互范式拆解：克制色板与即时反馈', meta: '设计研究 · 12.14 · 相关度 92%', pinned: true },
            { id: 's3', icon: '#i-book', tag: '人机交互', title: 'Motion Choreography：功能性动效如何降低 23% 误操作', meta: '论文摘录 · 相关度 89%', pinned: false },
            { id: 's4', icon: '#i-layers', tag: '架构盘点', title: 'WorkPlatform v3 实体结构（proposals / approvals / goals）对齐', meta: '本地仓库 · 12.16 · 相关度 95%', pinned: true },
          ],
          options: [
            {
              key: 'A', tag: '稳妥', title: '渐进重构', weeks: 6,
              desc: '保留现有架构，逐页替换 UI，先抽出设计系统，再迁移页面。',
              effort: 40, ux: 52, risk: 18, note: '',
              steps: [
                { title: '抽取公共设计令牌与原子组件', desc: '统一颜色、圆角、字号与基础按钮卡片。', time: 'W1–W2' },
                { title: '按使用频率逐页换肤', desc: '先更新今日概览与任务看板。', time: 'W3–W5' },
                { title: '补齐动效规范与开源文档', desc: '准备 v0.2 发布说明。', time: 'W6' },
              ],
              risks: [{ level: 'warn', label: '天花板低', title: '未重组信息架构，易流于「换皮」', desc: '缓解：合并主控入口。', accepted: false }],
              evidences: [{ hue: 'var(--c-plan)', meta: '证据 1 / 2', title: '6 周完成换肤确定性高，但抗拒感仅降低约 30%' }],
            },
            {
              key: 'B', tag: '当前首选', title: '设计系统先行 + Hub & Spoke 闭环', weeks: 8,
              desc: '个人主控台统筹 6 大闭环与唯一日历，专业长流程项目挂载至独立工坊。',
              effort: 60, ux: 93, risk: 30, note: '已纳入快收集冲突雷达与全局 AI 副驾驶',
              steps: [
                { title: '建立令牌化设计系统与 27 项动效库', desc: '明暗双主题 + 动效先沉淀再引用铁律。', time: 'W1–W2' },
                { title: '落地 6 模块主控台 + 多模态探索设计间', desc: '支持截图 OCR、GitHub 自动抓取与边聊边改方案。', time: 'W3–W5' },
                { title: '打通视频工作室 / 开发工坊双向同步', desc: '工坊子任务排期与进度自动回流主控台。', time: 'W6–W7' },
                { title: '发布 v0.2 开源版与交互式动效图谱', desc: '作为转岗 AI Agent 核心作品集。', time: 'W8' },
              ],
              risks: [{ level: 'warn', label: '中风险', title: '动效与工坊范围易蔓延', desc: '缓解：锁定 27 项标准动效，首期做透 2 个工坊样板。', accepted: true }],
              evidences: [
                { hue: 'var(--c-explore)', meta: '证据 1 / 2 · 痛点直击', title: '把探索与研究合为连续对话，消除来回切页割裂感' },
                { hue: 'var(--c-research)', meta: '证据 2 / 2 · 作品集区分度', title: 'Hub & Spoke + 副驾驶审批流在 AI Agent 面试极具亮点' },
              ],
            },
            {
              key: 'C', tag: '激进', title: '推倒重来', weeks: 14,
              desc: '换用全新技术栈重写前后端与 AI 编排内核。',
              effort: 92, ux: 85, risk: 78, note: '',
              steps: [
                { title: '重新选型全栈框架与数据库', desc: '全面替换现有存储与同步机制。', time: 'W1–W4' },
                { title: '重写 Agent 编排与全部 UI', desc: '长达 10 周无可见演示产出。', time: 'W5–W14' },
              ],
              risks: [{ level: 'err', label: '高风险', title: '14 周超长周期与转岗窗口冲突', desc: '违背「先跑通最小流程」原则。', accepted: false }],
              evidences: [{ hue: 'var(--c-review)', meta: '证据 1 / 1 · 教训', title: '过去两次推倒重写均在第 5 周因反馈周期过长而搁置' }],
            },
          ],
        },
        archive: null,
      },
      {
        id: 'tp-video',
        title: '硬核科普第 1 期《一条 SQL 的一生》',
        sub: '已立项 · 已挂载【视频工作室】',
        status: 'planned',
        clarity: 96,
        step: 2,
        studioId: 'studio-video',
        goalId: 'g-video',
        intent: {
          initial: '我想做一期《一条 SQL 的一生》，怎么避免讲成枯燥八股文，同时把制作时间压在 12 小时内？',
          goal: '打造高完播硬核科普首期，建立个人技术 IP',
          constraints: ['单期制作 ≤ 12 小时', '避免枯燥 PPT 念稿'],
          real: '用 1 个真实慢查询破案故事串联 SQL 内核，兼具高完播率与前端交互展示力',
          scope: '完成第 1 期《一条 SQL 的一生》并搭建可复用的 HTML 交互录屏模板',
          acceptance: '成片发布、核心交互可复现、完播率目标 ≥ 45%',
          outOfScope: '不先扩成系列课，不重做现有视频制作流程',
          memories: ['经验：AI 结构化提纲可将脚本耗时从 6h 降至 3.5h'],
          status: 'confirmed',
          confirmedAt: '12.14',
          version: 1,
        },
        messages: [
          { role: 'user', html: '我想做一期《一条 SQL 的一生》，怎么避免讲成枯燥八股文，同时把制作时间压在 12 小时内？' },
          { role: 'ai', html: '<p>本课题已完成立项，采纳了「<b>HTML 交互动效录屏 + 侦探式叙事</b>」，并已自动挂载到左上角 <b>【视频工作室】</b> 6 步流水线。</p><p>你可以在右侧「<b>立项档案</b>」回看原始调研素材与决策理由，或直接在这里续聊发起 v2 修订！</p>' },
        ],
        research: {
          weights: { effort: 4, ux: 4, risk: 2 },
          sources: [
            { id: 'vs1', icon: '#i-video', tag: '爆款拆解', title: 'B 站 10 万+ 计算机科普前 30 秒钩子结构统计（20 例）', meta: '内容库 · 12.13 · 已归档', pinned: true },
            { id: 'vs2', icon: '#i-code', tag: '工具评测', title: 'HTML/SVG 交互录屏 vs Manim vs AE 单期耗时对比', meta: '工作流笔记 · 12.14 · 已归档', pinned: true },
          ],
          options: [
            {
              key: 'A', tag: '已放弃', title: '白板手绘 + 口播', weeks: 1,
              desc: '制作最快但视觉辨识度偏常规。', effort: 25, ux: 58, risk: 15, note: '辨识度不够，放弃',
              steps: [{ title: '写脚本并手绘录制', desc: '单期 6h。', time: 'W1' }],
              risks: [{ level: 'warn', label: '同质化', title: '中后段易流失', desc: '—', accepted: false }],
              evidences: [{ hue: 'var(--c-plan)', meta: '归档', title: '仅适合日常快更' }],
            },
            {
              key: 'B', tag: '已采纳', title: 'HTML 交互动效录屏 + 侦探叙事', weeks: 2,
              desc: '用网页做可交互 SQL 执行可视化录屏，模板后续 5 期全复用。', effort: 55, ux: 92, risk: 28, note: '挂载至视频工作室 6 步流水线',
              steps: [
                { title: '侦探式 3 幕脚本定稿', desc: '30 秒抛出 500 万行慢查询事故。', time: 'D1–D2' },
                { title: '制作 HTML 交互动画帧与录屏', desc: 'B+ 树分裂 + Buffer Pool 命中。', time: 'D3–D5' },
                { title: '配音剪辑与封面发布', desc: '完播率目标 ≥ 45%。', time: 'D6–D7' },
              ],
              risks: [{ level: 'ok', label: '可控', title: '首期搭模板多花 3h，后续复利极高', desc: '已接受。', accepted: true }],
              evidences: [{ hue: 'var(--c-research)', meta: '决策依据', title: '兼具 B 站高完播质感 + 个人站可点击互动附件' }],
            },
          ],
        },
        archive: {
          adoptedKey: 'B',
          adoptedTitle: 'HTML 交互动效录屏 + 侦探叙事',
          adoptedAt: '2026.12.14',
          rationale: '放弃纯白板（辨识度不足）与纯 AE（35h 超预算），选择 HTML 交互动画录屏：首期 12h 内可控，且模板可直接复用于后续 5 期与个人作品集。',
          goalId: 'g-video',
          studioId: 'studio-video',
        },
      },
      {
        id: 'tp-career',
        title: '2027 转岗 AI Agent 准备路径',
        sub: '已立项 · G-2027-01',
        status: 'planned',
        clarity: 95,
        step: 2,
        studioId: null,
        goalId: 'g-career',
        intent: {
          initial: '我想在明年 5 月前转岗做 AI Agent 应用开发，半年节奏怎么排最稳？',
          goal: '2027 年 5 月前拿到 2 个优质 AI Agent 应用开发 Offer',
          constraints: ['在职备考，需靠拳头开源作品破局'],
          real: '以「Loop AI 工作台 + 6 期硬核科普」构建不可替代的工程背书',
          scope: '完成可展示的作品集，并进入 2 个目标公司的面试流程',
          acceptance: '作品集和科普内容可对外展示，至少拿到 2 个优质面试机会',
          outOfScope: '不做与转岗无关的泛技术学习，不追求大而全的产品功能',
          memories: ['事实：INTJ，决策前偏好量化框架与清晰边界'],
          status: 'confirmed',
          confirmedAt: '12.08',
          version: 1,
        },
        messages: [
          { role: 'user', html: '我想在明年 5 月前转岗做 AI Agent 应用开发，半年节奏怎么排最稳？' },
          { role: 'ai', html: '<p>已归档为年度目标 <b>G-2027-01</b>（知识体系 → 开源工作台 → 内容放大 → 求职冲刺）。随时可在此复盘或发起求职策略 v2 调整。</p>' },
        ],
        research: {
          weights: { effort: 3, ux: 4, risk: 4 },
          sources: [
            { id: 'cs1', icon: '#i-file', tag: 'JD 调研', title: '15 家头部公司 AI Agent 工程师高频考察能力矩阵', meta: '求职库 · 12.05 · 已归档', pinned: true },
          ],
          options: [
            {
              key: 'A', tag: '已采纳', title: '拳头开源作品 + 内容背书 + 精准投递', weeks: 24,
              desc: '四阶段倒排，用真实可演示系统替代泛泛简历描述。', effort: 65, ux: 92, risk: 25, note: '已立项 G-2027-01',
              steps: [
                { title: 'P1 知识体系与核心 Demo', desc: 'Prompt / RAG / Tool Calling。', time: '10–12月' },
                { title: 'P2 Loop AI 工作台 v0.2 开源', desc: '核心作品主线。', time: '12–02月' },
                { title: 'P3 6 期硬核科普视频', desc: '技术表达与影响力。', time: '03–04月' },
                { title: 'P4 投递 30 家与 10 场面试复盘', desc: '冲刺 2 个 Offer。', time: '04–05月' },
              ],
              risks: [{ level: 'ok', label: '已对齐', title: '每周复盘监控偏差', desc: '—', accepted: true }],
              evidences: [{ hue: 'var(--c-plan)', meta: '面经结论', title: '可现场演示架构与 MCP 调用的作品集通过率提升 2.4 倍' }],
            },
          ],
        },
        archive: {
          adoptedKey: 'A',
          adoptedTitle: '拳头开源作品 + 内容背书 + 精准投递',
          adoptedAt: '2026.12.08',
          rationale: '拒绝碎片化刷题 + 多个玩具 Demo，集中全部业余算力打造 1 个高完成度开源 AI 工作台，并用视频科普放大可见度。',
          goalId: 'g-career',
          studioId: null,
        },
      },
    ],

    // 专业工坊数据（Spoke：视频工作室 & 开发工坊 — 与主控台目标/日历双向同步！）
    studios: {
      'studio-video': {
        id: 'studio-video',
        name: '视频工作室',
        hue: 'var(--c-research)',
        goalId: 'g-video',
        topicId: 'tp-video',
        projectTitle: '第 1 期《一条 SQL 的一生》',
        projectSub: '硬核计算机科普系列 · 绑定主控台目标 G-2027-02',
        activeStageIdx: 2,
        stages: [
          {
            id: 'vs-1', no: '01', name: '选题定位', status: '已完成', done: true,
            steps: [
              { id: 'vst-1', text: '确定「500 万行慢查询破案」侦探式切入点', mins: 30, done: true },
              { id: 'vst-2', text: '拆解 20 个 B 站爆款前 30 秒钩子结构', mins: 45, done: true },
            ],
            artifacts: [{ icon: '#i-file', title: '选题定位卡 & 受众画像.md', meta: '12.13 · 来自 01 课题档案' }],
          },
          {
            id: 'vs-2', no: '02', name: '脚本撰写', status: '已完成', done: true,
            steps: [
              { id: 'vst-3', text: 'AI 辅助生成 3 幕结构提纲', mins: 30, done: true },
              { id: 'vst-4', text: '完成 3200 字口播终稿并校验语速（10 分钟内）', mins: 90, done: true },
            ],
            artifacts: [{ icon: '#i-file', title: '《一条 SQL 的一生》口播终稿 v3.md', meta: '3200 字 · 预计 9 分 40 秒' }],
          },
          {
            id: 'vs-3', no: '03', name: '分镜与动画', status: '进行中', done: false,
            steps: [
              { id: 'vst-5', text: '搭建 HTML/SVG 键盘步进演示框架', mins: 60, done: true },
              { id: 'vst-6', text: '制作 B+ 树页分裂动态交互帧', mins: 50, done: false },
              { id: 'vst-7', text: '制作 InnoDB Buffer Pool 命中率对比动画', mins: 45, done: false },
            ],
            artifacts: [
              { icon: '#i-code', title: 'sql-journey-deck.html（交互分镜原型）', meta: '已完成 4 / 6 幕 · 1080p 60fps' },
              { icon: '#i-layers', title: 'B+ 树分裂配色与图标素材包', meta: '复用 Loop 设计令牌' },
            ],
          },
          {
            id: 'vs-4', no: '04', name: '录制与配音', status: '待开始', done: false,
            steps: [
              { id: 'vst-8', text: '安静时段 1080p 录屏交互演示 + 人声配音', mins: 90, done: false },
            ],
            artifacts: [{ icon: '#i-mic', title: '录音环境与麦克风参数清单', meta: '偏好：周六上午安静窗口' }],
          },
          {
            id: 'vs-5', no: '05', name: '剪辑与封面', status: '待开始', done: false,
            steps: [
              { id: 'vst-9', text: '粗剪去气口、加音效与重点高亮字幕', mins: 90, done: false },
              { id: 'vst-10', text: '设计 2 版 B 站 16:9 高点击封面做对比', mins: 40, done: false },
            ],
            artifacts: [],
          },
          {
            id: 'vs-6', no: '06', name: '发布与复盘', status: '待开始', done: false,
            steps: [
              { id: 'vst-11', text: '发布 B 站 / 同步互动网页链接并记录 T+3 天完播率', mins: 30, done: false },
            ],
            artifacts: [],
          },
        ],
      },
      'studio-dev': {
        id: 'studio-dev',
        name: '开发工坊',
        hue: 'var(--c-schedule)',
        goalId: 'g-workbench',
        topicId: 'tp-workbench',
        projectTitle: 'Loop AI 个人工作台 · v0.2 开源版',
        projectSub: '仓库 workplatform-v3 · 绑定主控台目标 G-2026-08',
        activeStageIdx: 1,
        stages: [
          {
            id: 'ds-1', no: '01', name: '设计系统与动效库', status: '已完成', done: true,
            steps: [
              { id: 'dst-1', text: '固化 DESIGN_SYSTEM.md 双主题令牌与 27 项动效库', mins: 60, done: true },
              { id: 'dst-2', text: '重构 Portal 下拉菜单引擎实现全站零遮挡', mins: 45, done: true },
            ],
            artifacts: [{ icon: '#i-file', title: 'docs/DESIGN_SYSTEM.md', meta: '27 项动效 · 复用铁律已归档' }],
          },
          {
            id: 'ds-2', no: '02', name: '闭环与副驾驶联调', status: '进行中', done: false,
            steps: [
              { id: 'dst-3', text: '实现 01 多模态「探索与设计」与右侧渐进画布', mins: 90, done: true },
              { id: 'dst-4', text: '打通 Hub ↔ Studio 双向进度与唯一日历排期', mins: 60, done: true },
              { id: 'dst-5', text: '接入真实 GitHub Repo API 与本地图片 OCR 管线', mins: 90, done: false },
            ],
            artifacts: [
              { icon: '#i-code', title: 'demo/js/motion.js + app.js', meta: '零依赖 · 浏览器 QA 0 报错' },
            ],
          },
          {
            id: 'ds-3', no: '03', name: 'MCP 工具与排期引擎', status: '阻塞中', done: false,
            steps: [
              { id: 'dst-6', text: '修复 @modelcontextprotocol/sdk v1.4 Schema 校验阻塞', mins: 50, done: false },
              { id: 'dst-7', text: '接通 SQLite proposals / approvals / tasks 实体读写', mins: 90, done: false },
            ],
            artifacts: [{ icon: '#i-layers', title: 'PR #18 ToolRegistry 草案', meta: '等待 SDK 确认' }],
          },
          {
            id: 'ds-4', no: '04', name: '文档与 v0.2 发布', status: '待开始', done: false,
            steps: [
              { id: 'dst-8', text: '录制 90 秒产品演示视频与 README 架构图', mins: 60, done: false },
            ],
            artifacts: [],
          },
        ],
      },
    },

    // 02 多目标数据模型（全量关联 topicId / studioId，行动关联 taskId 与 closureType 闭环标准！）
    activeGoalId: 'g-career',
    activeMsId: 'm2',
    planView: 'split',
    planListFilter: 'all',
    goals: [
      {
        id: 'g-career', code: '年度目标 · G-2027-01', topicId: 'tp-career',
        title: '2027 年 5 月前，转岗 AI Agent 开发',
        desc: '以「个人 AI 工作台」为作品主线，知识体系、作品集、内容影响力、求职四个阶段推进。',
        hue: 'var(--c-plan)', deadline: '05.31', statusText: '正常', statusCls: 'ok',
        studioId: null, baseDone: 35, totalActions: 96,
        phases: [
          {
            id: 'p1', idx: 'P1', title: '打地基 · 知识体系', range: '10.01 – 12.15', state: '已完成', left: 0, width: 31,
            milestones: [{
              id: 'm1', title: 'M1 · LLM 应用基础', status: '已验收', statusCls: 'ok', due: '12.15',
              actions: [
                { id: 'a1', taskId: null, text: '完成 Prompt / RAG / Function Calling 三个 demo', ac: '验收：可独立讲清原理并现场改写', closureType: 'link', closureProof: { value: 'https://github.com/feq/llm-demos', note: '三个 Demo 均已跑通', time: '12.10' }, done: true },
                { id: 'a2', taskId: null, text: '读完《Building LLM Apps》并输出 3 篇笔记', ac: '验收：笔记发布到个人站', closureType: 'file', closureProof: { value: 'notes/building-llm-apps.md', note: '已同步个人站', time: '12.14' }, done: true },
              ],
            }],
          },
          {
            id: 'p2', idx: 'P2', title: '打造作品 · 开源工作台', range: '12.16 – 02.28', state: '进行中', left: 31, width: 31, current: true,
            milestones: [
              {
                id: 'm2', title: 'M2 · 闭环与工坊可演示', status: '落后 1 天', statusCls: 'warn', due: '12.28',
                actions: [
                  { id: 'a3', taskId: 'tk-2', text: '输出设计原则与 28 项动效规范', ac: '验收：全部动效均有落点与参数', closureType: 'file', closureProof: { value: 'docs/DESIGN_SYSTEM.md', note: '已归档动效库复用铁律', time: '12.16' }, done: true },
                  { id: 'a4', taskId: 'tk-1', text: '完成 MCP 工具注册与调用链路', ac: '验收：3 个工具可被 Agent 稳定调用', closureType: 'link', done: false },
                  { id: 'a5', taskId: 'tk-5', text: '日历读取与无冲突排期', ac: '验收：一周 20 个任务零冲突', closureType: 'note', done: false },
                  { id: 'a6', taskId: 'tk-4', text: '记忆确认流：AI 提议 → 用户确认 → 写入', ac: '验收：未确认内容 0 写入', closureType: 'check', done: false },
                ],
              },
              {
                id: 'm3', title: 'M3 · v0.2 开源发布', status: '未开始', statusCls: '', due: '02.28',
                actions: [
                  { id: 'a7', taskId: null, text: 'README、演示视频、在线 Demo', ac: '验收：陌生人 5 分钟内跑通', closureType: 'link', done: false },
                ],
              },
            ],
          },
          {
            id: 'p3', idx: 'P3', title: '放大影响 · 内容创作', range: '03.01 – 04.15', state: '未开始', left: 62, width: 19,
            milestones: [{
              id: 'm4', title: 'M4 · 6 期硬核科普视频', status: '未开始', statusCls: '', due: '04.15',
              actions: [{ id: 'a9', taskId: 'tk-3', text: '建立「脚本 → 分镜 → 录制 → 发布」流水线', ac: '', missingAc: true, closureType: 'file', done: false }],
            }],
          },
          {
            id: 'p4', idx: 'P4', title: '求职冲刺', range: '04.16 – 05.31', state: '未开始', left: 81, width: 19,
            milestones: [{
              id: 'm5', title: 'M5 · 拿到 2 个 Offer', status: '未开始', statusCls: '', due: '05.31',
              actions: [{ id: 'a10', taskId: null, text: '投递 30 家，完成 10 场面试复盘', ac: '验收：每场面试 24h 内复盘', closureType: 'note', done: false }],
            }],
          },
        ],
      },
      {
        id: 'g-workbench', code: '项目目标 · G-2026-08', topicId: 'tp-workbench',
        title: '个人 AI 工作台开源 v0.2',
        desc: '聚焦 Hub & Spoke 架构、多模态探索与 28 项动效库，挂载于【开发工坊】持续交付。',
        hue: 'var(--c-execute)', deadline: '12.28', statusText: '落后 1 天', statusCls: 'warn',
        studioId: 'studio-dev', baseDone: 10, totalActions: 20,
        phases: [
          {
            id: 'wp1', idx: 'P1', title: '设计系统与动效库', range: '12.01 – 12.16', state: '已完成', left: 5, width: 35,
            milestones: [{
              id: 'wm1', title: 'W1 · 双主题令牌与动效库', status: '已验收', statusCls: 'ok', due: '12.16',
              actions: [
                { id: 'wa1', taskId: 'tk-2', text: '沉淀 DESIGN_SYSTEM.md 与动效复用铁律', ac: '验收：100% 复用动效库', closureType: 'file', closureProof: { value: 'docs/DESIGN_SYSTEM.md', note: '已纳入标签增删与拖拽横滑原语', time: '12.16' }, done: true },
                { id: 'wa2', taskId: null, text: 'Portal 下拉菜单引擎全站零遮挡', ac: '验收：6 处下拉框全部验证通过', closureType: 'note', closureProof: { value: '浏览器回归 6/6 零遮挡通过', note: '', time: '12.16' }, done: true },
              ],
            }],
          },
          {
            id: 'wp2', idx: 'P2', title: '多模态探索与专业工坊', range: '12.17 – 12.28', state: '进行中', left: 40, width: 42, current: true,
            milestones: [{
              id: 'wm2', title: 'W2 · Hub & Spoke 全链路串联', status: '进行中', statusCls: 'warn', due: '12.24',
              actions: [
                { id: 'wa3', taskId: 'tk-1', text: '打通 MCP 工具注册与双向实体互跳', ac: '验收：会话⇄目标⇄任务⇄日历全链路互跳', closureType: 'link', done: false },
                { id: 'wa4', taskId: 'tk-5', text: '接入真实 Google Calendar 与 0 冲突排期', ac: '验收：读写同步延迟 < 1.5s', closureType: 'note', done: false },
              ],
            }],
          },
        ],
      },
      {
        id: 'g-video', code: '内容目标 · G-2027-02', topicId: 'tp-video',
        title: '硬核计算机知识科普 · 首季 6 期',
        desc: '已挂载【视频工作室】6 步流水线：工坊内完成的每一项子步骤实时回流本目标进度。',
        hue: 'var(--c-research)', deadline: '01.05', statusText: '正常', statusCls: 'ok',
        studioId: 'studio-video', baseDone: 0, totalActions: 11,
        phases: [
          {
            id: 'vp1', idx: 'P1', title: '第 1 期《一条 SQL 的一生》', range: '12.12 – 01.05', state: '进行中', left: 18, width: 46, current: true,
            milestones: [{
              id: 'vm1', title: 'V1 · 视频工作室 6 步流水线同步', status: '进行中', statusCls: '', due: '01.05',
              actions: [
                { id: 'va1', taskId: null, text: '选题与 3200 字侦探式脚本定稿', ac: '验收：口播 10 分钟内', closureType: 'file', closureProof: { value: 'scripts/sql-ep1-v3.md', note: '3200 字定稿', time: '12.15' }, done: true },
                { id: 'va2', taskId: 'tk-3', text: 'B+ 树分裂与 Buffer Pool 动态网页帧', ac: '验收：1080p 60fps 流畅步进录屏', closureType: 'file', done: false },
                { id: 'va3', taskId: null, text: '配音剪辑与 B 站 16:9 封面发布', ac: '验收：首周完播率 ≥ 45%', closureType: 'link', done: false },
              ],
            }],
          },
        ],
      },
      {
        id: 'g-reading', code: '阅读目标 · G-2026-11', topicId: 'tp-career',
        title: '精读《数据密集型应用系统设计 DDIA》',
        desc: '每日午饭后 30 分钟精读，配合技术思维导图与工程案例对照。',
        hue: 'var(--c-explore)', deadline: '02.15', statusText: '落后 2 天', statusCls: 'warn',
        studioId: null, baseDone: 4, totalActions: 12,
        phases: [{
          id: 'rp1', idx: 'P1', title: '分布式数据核心章节（Ch5–Ch9）', range: '12.01 – 02.15', state: '进行中', left: 25, width: 45, current: true,
          milestones: [{
            id: 'rm1', title: 'R1 · 复制、分区与事务笔记', status: '落后 2 天', statusCls: 'warn', due: '01.10',
            actions: [
              { id: 'ra1', taskId: 'tk-6', text: '精读 DDIA 第 5 章：数据复制与主从延迟', ac: '验收：输出 1 份结构化笔记', closureType: 'file', done: false },
              { id: 'ra2', taskId: null, text: '精读 DDIA 第 6 章：数据分区与再平衡', ac: '验收：对比一致性哈希案例', closureType: 'note', done: false },
            ],
          }],
        }],
      },
      {
        id: 'g-energy', code: '习惯目标 · G-2026-12', topicId: 'tp-career',
        title: '体能与深度专注精力管理',
        desc: '每周 3 次力量训练 + 每周日 21:00 固定复盘，支撑长期高强度学习与开发。',
        hue: 'var(--c-memory)', deadline: '长期', statusText: '正常', statusCls: 'ok',
        studioId: null, baseDone: 8, totalActions: 12,
        phases: [{
          id: 'ep1', idx: 'P1', title: '第 4 季度精力维持', range: '10.01 – 12.31', state: '进行中', left: 10, width: 65, current: true,
          milestones: [{
            id: 'em1', title: 'E1 · 每周稳定打卡闭环', status: '进行中', statusCls: 'ok', due: '12.31',
            actions: [
              { id: 'ea1', taskId: 'tk-fit', text: '完成本周 3 次力量训练打卡', ac: '验收：每次 ≥ 45 分钟', closureType: 'check', done: false },
              { id: 'ea2', taskId: 'tk-rev', text: '周日 21:00 完成第 51 周复盘评估', ac: '验收：至少沉淀 1 条新记忆', closureType: 'note', done: false },
            ],
          }],
        }],
      },
    ],

    // 03 唯一时间安排（100% 全部日程关联到真实任务 taskId，支持任意点击跳转原任务！）
    backlog: [
      { id: 't1', taskId: 'tk-1', title: 'MCP 工具注册排查', mins: 50, meta: '50 分钟 · 开发工坊 · 高优先', hue: 'var(--c-execute)', suggest: { day: 2, start: 21, dur: 0.9, reason: '今晚深度时段' } },
      { id: 't2', taskId: 'tk-3', title: '录制科普第 1 期', mins: 90, meta: '90 分钟 · 视频工作室 · 需安静', hue: 'var(--c-research)', suggest: { day: 5, start: 10, dur: 1.5, reason: '周六上午安静窗口' } },
      { id: 't3', taskId: 'tk-6', title: 'DDIA 第 5 章', mins: 40, meta: '40 分钟 · 个人阅读', hue: 'var(--c-plan)', suggest: { day: 3, start: 13, dur: 0.75, reason: '午饭后阅读时段' } },
    ],
    calEvents: [
      { id: 'e1', taskId: 'tk-2', day: 0, start: 10, dur: 1.5, title: '设计令牌评审', sub: '开发工坊 · 10:00', hue: 'var(--c-research)', fixed: true },
      { id: 'e2', taskId: 'tk-2', day: 0, start: 21, dur: 2, title: '深度工作 · 组件库', sub: '开发工坊 · 2h', hue: 'var(--c-execute)', fixed: true },
      { id: 'e3', taskId: 'tk-4', day: 1, start: 14, dur: 1, title: '记忆确认流需求对齐', sub: '开发工坊 · 14:00', hue: 'var(--c-memory)', fixed: true },
      { id: 'e4', taskId: 'tk-2', day: 1, start: 21, dur: 1.5, title: '深度工作 · 动效引擎', sub: '开发工坊 · 1.5h', hue: 'var(--c-execute)', fixed: true },
      { id: 'e5', taskId: 'tk-2', day: 2, start: 10, dur: 2, title: '深度工作 · 路由重构', sub: '开发工坊 · 已完成 2h', hue: 'var(--c-schedule)', fixed: true },
      { id: 'e6', taskId: 'tk-meet', day: 2, start: 14, dur: 1, title: '组会同步', sub: '例会任务 · 14:00', hue: 'var(--ink-3)', fixed: true },
      { id: 'e7', taskId: 'tk-temp', day: 3, start: 10.5, dur: 1, title: '回复社区 Issue 排查', sub: '临时任务 · 10:30', hue: 'var(--c-explore)', fixed: true },
      { id: 'e8', taskId: 'tk-5', day: 3, start: 21, dur: 1.5, title: '日历同步接口联调', sub: '开发工坊 · 1.5h', hue: 'var(--c-schedule)', fixed: true },
      { id: 'e9', taskId: 'tk-2', day: 4, start: 15, dur: 1, title: '周五 Demo 串讲', sub: '开发工坊 · 15:00', hue: 'var(--c-explore)', fixed: true },
      { id: 'e10', taskId: 'tk-fit', day: 4, start: 19, dur: 1, title: '力量训练', sub: '精力习惯 · 19:00', hue: 'var(--c-memory)', fixed: true },
      { id: 'e11', taskId: 'tk-rev', day: 6, start: 21, dur: 1, title: '第 51 周复盘评估', sub: '周复盘 · 21:00', hue: 'var(--c-review)', fixed: true },
    ],

    // 04 执行跟踪（全量挂载 goalId / msId / topicId / closureType / closureProof，支持临时任务一键交给 AI）
    tasks: [
      {
        id: 'tk-1', title: '完成 MCP 工具注册与调用链路', goal: 'M2 · 开源工作台', goalId: 'g-career', msId: 'm2', topicId: 'tp-workbench', studioId: 'studio-dev',
        isToday: true, aiRank: 1, spentSecs: 1500, closureType: 'link', closureProof: null,
        status: 'blocked', prio: 'high', dur: '50m', progress: 60, hue: 'var(--c-execute)',
        tags: ['开源', '加急'], due: '12.16', repeat: '', cron: '',
        ac: '3 个核心工具（日历 / 记忆 / 任务）可被 Agent 稳定调用且具备错误回退',
        blocker: {
          days: 2,
          reason: '等待 @modelcontextprotocol/sdk v1.4 Schema 变更确认，当前注册接口报参数校验异常。',
          draft: '「Hi 团队，关于 MCP SDK v1.4 tool schema 的 breaking change，目前我们在本地注册遇到 Zod 校验报错，方便发一下 migration snippet 吗？」',
        },
        evidence: [
          { text: '已打通本地 stdio transport 握手与心跳检测', time: '12.14 22:15' },
          { text: '提交 PR #18：ToolRegistry 基础抽象与单元测试', time: '12.15 21:40' },
        ],
      },
      {
        id: 'tk-2', title: '完善主控台闭环与 28 项动效交互', goal: 'M2 · 开源工作台', goalId: 'g-workbench', msId: 'wm2', topicId: 'tp-workbench', studioId: 'studio-dev',
        isToday: true, aiRank: 2, spentSecs: 2700, closureType: 'file', closureProof: null,
        status: 'doing', prio: 'high', dur: '90m', progress: 82, hue: 'var(--c-research)',
        tags: ['开源'], due: '12.16', repeat: '', cron: '',
        ac: '所有模块与工坊均可交互演示，明暗主题与三档动效无破损',
        evidence: [
          { text: '完成 Portal 下拉引擎与顶层淡入淡出流星弹幕', time: '12.16 22:50' },
        ],
      },
      {
        id: 'tk-temp', title: '回复社区用户 Windows 下 pnpm 启动报错 Issue', goal: '临时任务（未绑定目标）', goalId: null, msId: null, topicId: null, studioId: null,
        isToday: true, aiRank: 3, spentSecs: 0, closureType: 'link', closureProof: null,
        status: 'todo', prio: 'mid', dur: '30m', progress: 0, hue: 'var(--c-explore)',
        tags: ['临时', '开源'], due: '12.16', repeat: '', cron: '',
        ac: '复现并回复 Issue 链接给出修复步骤',
        evidence: [],
      },
      {
        id: 'tk-3', title: '科普第 1 期《一条 SQL 的一生》分镜动画与封面', goal: 'V1 · 硬核科普视频', goalId: 'g-video', msId: 'vm1', topicId: 'tp-video', studioId: 'studio-video',
        isToday: true, aiRank: 4, spentSecs: 600, closureType: 'file', closureProof: null,
        status: 'blocked', prio: 'mid', dur: '50m', progress: 45, hue: 'var(--c-plan)',
        tags: ['科普'], due: '12.22', repeat: '', cron: '',
        ac: '完成 6 幕 HTML 矢量交互帧与 B 站 16:9 封面',
        blocker: {
          days: 1,
          reason: 'B+ 树分裂动画素材尚未导出高清透明底序列帧。',
          draft: '「今晚直接切到视频工作室，用 HTML 矢量帧替代 AE 导出。」',
        },
        evidence: [{ text: '脚本初稿 3200 字已完成，AI 辅助压缩冗余 22%', time: '12.15 23:05' }],
      },
      {
        id: 'tk-4', title: '实现记忆确认流：AI 提议 → 用户确认 → 写入', goal: 'M2 · 开源工作台', goalId: 'g-career', msId: 'm2', topicId: 'tp-workbench', studioId: 'studio-dev',
        isToday: false, aiRank: null, spentSecs: 1200, closureType: 'check', closureProof: null,
        status: 'doing', prio: 'high', dur: '50m', progress: 55, hue: 'var(--c-memory)',
        tags: ['开源'], due: '12.20', repeat: '', cron: '',
        ac: '未确认内容 0 写入，支持分类筛选与任意时刻撤回',
        evidence: [{ text: '完成 Memory Schema 四分类定义', time: '12.16 16:10' }],
      },
      {
        id: 'tk-5', title: '日历读取与无冲突排期算法验证', goal: 'M2 · 开源工作台', goalId: 'g-career', msId: 'm2', topicId: 'tp-workbench', studioId: 'studio-dev',
        isToday: false, aiRank: null, spentSecs: 900, closureType: 'note', closureProof: null,
        status: 'doing', prio: 'mid', dur: '50m', progress: 45, hue: 'var(--c-schedule)',
        tags: ['开源'], due: '12.21', repeat: '', cron: '',
        ac: '跨所有空间一周 20 个任务零冲突',
        evidence: [{ text: '完成 Google Calendar ICS 解析器', time: '12.16 19:00' }],
      },
      {
        id: 'tk-6', title: '阅读 DDIA 第 5 章：数据复制与主从延迟', goal: 'R1 · 精读 DDIA', goalId: 'g-reading', msId: 'rm1', topicId: 'tp-career', studioId: null,
        isToday: true, aiRank: 5, spentSecs: 0, closureType: 'file', closureProof: null,
        status: 'todo', prio: 'low', dur: '40m', progress: 10, hue: 'var(--c-explore)',
        tags: ['阅读'], due: '12.16', repeat: '工作日', cron: '0 13 * * 1-5',
        ac: '输出 1 份结构化思维笔记并关联到 Agent 状态同步设计',
        evidence: [],
      },
      {
        id: 'tk-meet', title: '周三研发组会同步', goal: '例会日程', goalId: null, msId: null, topicId: null, studioId: null,
        isToday: true, aiRank: null, spentSecs: 3600, closureType: 'check', closureProof: { value: '已完成', note: '已同步本周排期', time: '12.16 15:00' },
        status: 'done', prio: 'low', dur: '60m', progress: 100, hue: 'var(--ink-3)',
        tags: ['例会'], due: '12.16', repeat: '每周三', cron: '0 14 * * 3',
        ac: '对齐本周交付重点',
        evidence: [{ text: '14:00–15:00 组会已完成', time: '12.16 15:00' }],
      },
      {
        id: 'tk-fit', title: '完成本周 3 次力量训练打卡', goal: 'E1 · 体能与精力管理', goalId: 'g-energy', msId: 'em1', topicId: 'tp-career', studioId: null,
        isToday: false, aiRank: null, spentSecs: 2700, closureType: 'check', closureProof: null,
        status: 'doing', prio: 'low', dur: '60m', progress: 66, hue: 'var(--c-memory)',
        tags: ['习惯'], due: '12.20', repeat: '每周一、三、五', cron: '0 19 * * 1,3,5',
        ac: '每次训练 ≥ 45 分钟',
        evidence: [{ text: '已完成周一、周三两次训练', time: '12.16 19:50' }],
      },
      {
        id: 'tk-rev', title: '周日 21:00 完成第 51 周复盘评估', goal: 'E1 · 体能与精力管理', goalId: 'g-energy', msId: 'em1', topicId: 'tp-career', studioId: null,
        isToday: false, aiRank: null, spentSecs: 0, closureType: 'note', closureProof: null,
        status: 'todo', prio: 'mid', dur: '60m', progress: 0, hue: 'var(--c-review)',
        tags: ['复盘'], due: '12.20', repeat: '每周日', cron: '0 21 * * 0',
        ac: '分析计划 vs 实际偏差，至少确认沉淀 1 条新记忆',
        evidence: [],
      },
    ],
    doneBaseCount: 18,

    // 05 复盘评估
    reviewData: {
      w: {
        pct: '72%', eyebrow: '周复盘 · 12.14 – 12.20',
        bars: [
          { label: '周一', plan: 4.0, real: 3.8 }, { label: '周二', plan: 4.5, real: 4.2 },
          { label: '周三', plan: 4.5, real: 3.6 }, { label: '周四', plan: 4.0, real: 3.9 },
          { label: '周五', plan: 3.5, real: 2.8 }, { label: '周六', plan: 5.5, real: 5.2 },
          { label: '周日', plan: 4.0, real: 3.0 },
        ],
        goals: [
          { name: '开源工作台 M2', real: 64, exp: 70, hue: 'var(--c-execute)' },
          { name: '硬核科普视频', real: 45, exp: 40, hue: 'var(--c-research)' },
          { name: '阅读计划 · DDIA', real: 35, exp: 75, hue: 'var(--c-plan)' },
          { name: '转岗 AI Agent', real: 41, exp: 40, hue: 'var(--c-schedule)' },
        ],
      },
      m: {
        pct: '78%', eyebrow: '月复盘 · 2026 年 12 月',
        bars: [{ label: '第 1 周', plan: 28, real: 24 }, { label: '第 2 周', plan: 30, real: 27 }, { label: '第 3 周', plan: 30, real: 26.5 }, { label: '第 4 周', plan: 28, real: 22 }],
        goals: [
          { name: '开源工作台 M2', real: 64, exp: 60, hue: 'var(--c-execute)' },
          { name: '硬核科普视频', real: 45, exp: 35, hue: 'var(--c-research)' },
          { name: '阅读计划 · DDIA', real: 52, exp: 65, hue: 'var(--c-plan)' },
          { name: '转岗 AI Agent', real: 41, exp: 38, hue: 'var(--c-schedule)' },
        ],
      },
      q: {
        pct: '81%', eyebrow: '季复盘 · 2026 Q4',
        bars: [{ label: '10 月', plan: 110, real: 96 }, { label: '11 月', plan: 120, real: 108 }, { label: '12 月', plan: 116, real: 99.5 }],
        goals: [
          { name: '打地基 · 知识体系', real: 100, exp: 100, hue: 'var(--ok)' },
          { name: '开源工作台 M2', real: 64, exp: 65, hue: 'var(--c-execute)' },
          { name: '硬核科普视频', real: 45, exp: 40, hue: 'var(--c-research)' },
          { name: '转岗 AI Agent', real: 41, exp: 40, hue: 'var(--c-schedule)' },
        ],
      },
    },

    // 06 记忆沉淀（含完整时间戳 ts，支持最新/最早/置信度排序）
    memories: [
      { id: 'm1', kind: 'pref', text: '排期不早于 09:00，保留晨间清醒缓冲与 10 分钟规划。', source: '11.03 排期对话', date: '2026-11-03', ts: '2026-11-03 09:20', conf: 96 },
      { id: 'm2', kind: 'lesson', text: '先跑通最小流程，再全局架构，最后抠细节。', source: '10.28 复盘沉淀', date: '2026-10-28', ts: '2026-10-28 21:40', conf: 98 },
      { id: 'm3', kind: 'pref', text: '界面偏爱现代简洁、留白克制，拒绝信息堆叠和花哨无意义装饰。', source: '12.16 对话探索', date: '2026-12-16', ts: '2026-12-16 20:15', conf: 95 },
      { id: 'm4', kind: 'lesson', text: '晚上只排 1 件深度任务，贪多会导致阅读和复盘连续被挤掉。', source: '12.10 周复盘', date: '2026-12-10', ts: '2026-12-10 22:05', conf: 92 },
      { id: 'm5', kind: 'decision', text: '开源工作台采用「Hub 主控台 + Spoke 专业工坊」双层架构。', source: '12.16 架构决策', date: '2026-12-16', ts: '2026-12-16 23:25', conf: 98 },
      { id: 'm6', kind: 'fact', text: '个人性格为 INTJ，决策前偏好先看完整框架、边界条件与量化对比。', source: '10.12 初始化档案', date: '2026-10-12', ts: '2026-10-12 10:00', conf: 99 },
      { id: 'm7', kind: 'pref', text: '午饭后 30 分钟精力柔和，最适合用来做技术书籍阅读与摘录。', source: '12.16 AI 节奏洞察', date: '2026-12-16', ts: '2026-12-16 13:10', conf: 88 },
      { id: 'm8', kind: 'decision', text: '内容创作聚焦「硬核计算机知识科普」，首期选题《一条 SQL 的一生》。', source: '11.22 选题会', date: '2026-11-22', ts: '2026-11-22 16:30', conf: 97 },
      { id: 'm9', kind: 'lesson', text: '用 AI 先生成结构化提纲，单期视频脚本耗时可从 6h 降至 3.5h。', source: '12.15 科普制作复盘', date: '2026-12-15', ts: '2026-12-15 23:10', conf: 93 },
      { id: 'm10', kind: 'fact', text: '单人业余开发可用深度工作时长约为每周 10–12 小时。', source: '11.18 时间统计', date: '2026-11-18', ts: '2026-11-18 21:00', conf: 91 },
      { id: 'm11', kind: 'decision', text: '长期记忆遵循「AI 提议 → 用户确认 → 写入」原则，绝不静默记录。', source: '12.01 架构原则', date: '2026-12-01', ts: '2026-12-01 19:45', conf: 100 },
      { id: 'm12', kind: 'fact', text: '核心作品主线为「个人 AI 工作台」，保留既有实体模型。', source: '12.08 目标规划', date: '2026-12-08', ts: '2026-12-08 20:30', conf: 97 },
    ],
  };

  /* ---- 真实后端数据接入（界面/动效零改动）：仅覆盖同名数据字段，UI 状态字段保持默认 ---- */
  /* 把后端简报/元数据的真实值注入到首页静态文案节点。
     这些节点原先在 index.html 里写死（问候语/用户名/数字/建议/时间线/头像），
     现在统一由后端 briefing / meta / homeTimeline 提供，界面结构与动效保持不变。 */
  function injectBriefing(data) {
    if (!data || typeof data !== 'object') return;
    const briefing = data.briefing || {};
    const meta = data.meta || {};
    const one = (sel) => document.querySelector(sel);

    // 1) 主标题：「时段好，用户名。今天还剩 N 件关键的事。」（保留 <br>/<em> 结构）
    const h1 = one('.home-hero .display');
    if (h1 && briefing.headline) {
      const m = /^(.+?)，(.+?)。今天还剩\s*(\d+)\s*件关键的事。?$/.exec(briefing.headline);
      if (m) {
        h1.innerHTML = `${escapeHtml(m[1])}，${escapeHtml(m[2])}。<br />今天还剩 <em class="hl">${escapeHtml(m[3])}</em> 件关键的事。`;
      } else {
        h1.textContent = briefing.headline;
      }
    }
    // 2) eyebrow 更新时间
    const eyebrow = one('.home-hero .eyebrow');
    if (eyebrow && briefing.updatedAt) {
      eyebrow.innerHTML = `<span class="pulse-dot"></span>${escapeHtml(briefing.updatedAt)}`;
    }
    // 3) lede 建议（含可能的 <a> 链接统一为纯文本，避免伪造跳转）
    const lede = one('.home-hero .lede');
    if (lede && briefing.lede) lede.textContent = briefing.lede;
    // 4) 顶栏面包屑日期（真实日期）
    if (crumbSub && meta.todayLabel) crumbSub.textContent = meta.todayLabel;
    // 5) 页面 data-sub（真实日期）
    const homePage = one('.page[data-page="home"]');
    if (homePage && meta.todayLabel) homePage.dataset.sub = meta.todayLabel;
    // 6) 头像 tooltip（真实用户名 + MBTI）
    const avatar = one('.avatar');
    if (avatar) {
      if (briefing.avatarInitial) avatar.textContent = briefing.avatarInitial;
      if (briefing.displayName) avatar.dataset.tip = `${briefing.displayName}${briefing.mbti ? ' · ' + briefing.mbti : ''}`;
    }
    // 7) 环形闭环说明（真实闭环率 + 待确认记忆）
    const orbitCaption = one('.orbit-caption');
    if (orbitCaption && briefing.closurePct) {
      const b = orbitCaption.querySelector('b'); const s = orbitCaption.querySelector('small');
      if (b) b.textContent = `闭环 · ${briefing.closurePct}`;
      if (s) s.textContent = `${briefing.keyTaskCount} 项关键任务 · ${briefing.pendingMemoryCount} 条待确认记忆`;
    }
    // 8) 提醒下拉（真实阻塞/待办/待确认记忆）
    const bellMenu = one('.bell-dd .dd-menu');
    if (bellMenu && briefing) {
      const label = bellMenu.querySelector('.dd-label');
      if (label) label.textContent = `提醒 · ${briefing.blockedCount + briefing.overdueCount} 项阻塞 / ${briefing.pendingMemoryCount} 条待确认`;
      const items = bellMenu.querySelectorAll('.note-item');
      if (items[0]) items[0].innerHTML = `<span class="note-ic warn"><svg class="ic"><use href="#i-alert"/></svg></span><span><b>${escapeHtml(briefing.blockingTitle || '当前无阻塞任务')}</b><small>${briefing.blockedCount || briefing.overdueCount ? '阻塞/逾期 · 执行跟踪' : '节奏顺畅，无阻塞'}</small></span>`;
      if (items[1]) items[1].innerHTML = `<span class="note-ic"><svg class="ic"><use href="#i-calendar"/></svg></span><span><b>${briefing.backlogCount} 个任务尚未排期</b><small>AI 已找到空闲时段 · 时间安排</small></span>`;
      if (items[2]) items[2].innerHTML = `<span class="note-ic ok"><svg class="ic"><use href="#i-layers"/></svg></span><span><b>${briefing.pendingMemoryCount} 条记忆等待你确认</b><small>来自本周对话 · 记忆沉淀</small></span>`;
    }
    // 9) 首页时间线：优先用后端 homeTimeline，缺失时按真实 calEvents 生成
    const tl = document.getElementById('home-timeline');
    if (tl && Array.isArray(data.homeTimeline) && data.homeTimeline.length > 0) {
      const nowH = new Date().getHours() + new Date().getMinutes() / 60;
      let html = data.homeTimeline.map((e) => {
        const cls = e.done ? 'done' : e.next ? 'next' : '';
        const hue = e.next ? ' style="--hue:var(--c-execute)"' : '';
        return `<li class="tl-item ${cls}"${hue}><time>${escapeHtml(e.time)}</time><div><b>${escapeHtml(e.title)}</b><small>${escapeHtml(e.sub || '')}</small></div></li>`;
      }).join('');
      html += `<li class="tl-now"><time>${String(Math.floor(nowH)).padStart(2,'0')}:${String(Math.round((nowH%1)*60)).padStart(2,'0')}</time><span>现在</span></li>`;
      tl.innerHTML = html;
    } else if (tl && Array.isArray(data.calEvents) && data.calEvents.length > 0) {
      const todayIdx = meta.todayDayIdx;
      const todayEv = data.calEvents.filter((e) => e.day === todayIdx).sort((a, b) => (a.start || 0) - (b.start || 0));
      if (todayEv.length > 0) {
        const nowH = new Date().getHours() + new Date().getMinutes() / 60;
        const fmt = (h) => `${String(Math.floor(h)).padStart(2,'0')}:${String(Math.round((h%1)*60)).padStart(2,'0')}`;
        const rows = todayEv.map((e) => {
          const done = (e.start + (e.dur||1)) <= nowH;
          const next = e.start <= nowH + 1.5 && !done;
          return `<li class="tl-item ${done?'done':next?'next':''}"${next?' style="--hue:var(--c-execute)"':''}><time>${fmt(e.start)}</time><div><b>${escapeHtml(e.title)}</b><small>${escapeHtml(e.sub||((e.dur||1)+'h · 日程'))}</small></div></li>`;
        });
        tl.innerHTML = rows.join('') + `<li class="tl-now"><time>${fmt(nowH)}</time><span>现在</span></li>`;
      }
    }
    // 10) 侧栏「本周闭环」百分比（真实闭环率，保留 odo 滚动动效）
    const pctNum = parseInt(String(briefing.closurePct || '').replace('%', ''), 10);
    if (!Number.isNaN(pctNum)) {
      const sideLoop = document.getElementById('side-loop');
      const odo = sideLoop?.querySelector('.odo[data-odo]');
      if (odo) {
        odo.dataset.odo = String(pctNum);
        if (typeof M().setOdo === 'function') M().setOdo(odo, pctNum);
        else odo.textContent = String(pctNum);
      }
      const bar = sideLoop?.querySelector('.side-loop-bar i');
      if (bar) bar.style.setProperty('--w', pctNum + '%');
      if (sideLoop) sideLoop.dataset.tip = `本周闭环：${briefing.keyTaskCount} 项关键任务 · ${briefing.activeGoalCount} 个活跃目标`;
      // 复盘页的「这周 X% 时间花在目标上」同步为真实值
      const reviewHl = one('.page[data-page="review"] .h1 .hl');
      if (reviewHl) reviewHl.textContent = String(pctNum);
    }
    // 11) 把真实 aiDeck 暴露给 ai-deck.js（该脚本在本文件之后加载，会优先采用）
    if (Array.isArray(data.aiDeck) && data.aiDeck.length > 0) {
      window.__LOOP_AI_DECK__ = data.aiDeck;
    }
  }

  function applyBackendData(data) {
    if (!data || typeof data !== 'object') return;
    const listKeys = ['flashes', 'tasks', 'goals', 'backlog', 'calEvents', 'topics', 'timeEntries', 'memories', 'proposals'];
    for (const k of listKeys) if (Array.isArray(data[k])) store[k] = data[k];
    if (typeof data.doneBaseCount === 'number') store.doneBaseCount = data.doneBaseCount;
    if (data.reviewData && typeof data.reviewData === 'object') store.reviewData = data.reviewData;
    if (data.studios && typeof data.studios === 'object') store.studios = data.studios;
    if (Array.isArray(data.adoptedSugs)) store.adoptedSugs = new Set(data.adoptedSugs);
    // 硬编码引用在真实 ID 下会失效，改为指向真实首项，避免空白（仅数据指针，不动界面）
    if (store.topics.length && !store.topics.some((t) => t.id === store.activeTopicId)) store.activeTopicId = store.topics[0].id;
    window.__LOOP_BACKEND_DATA__ = data;
    injectBriefing(data);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function formatHour(h) {
    const hh = Math.floor(h);
    const mm = Math.round((h - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  function parseHourStr(str) {
    const [h, m] = str.split(':').map(Number);
    return h + (m || 0) / 60;
  }
  function getActiveTopic() { return store.topics.find((t) => t.id === store.activeTopicId) || store.topics[0]; }
  function getActiveGoal() { return store.goals.find((g) => g.id === store.activeGoalId) || store.goals[0]; }

  /* =========================================================
     意图确认模型：初始诉求 → 候选最终意图 → 用户确认
     约束 / 命中记忆 独立确认；未确认前不写入规划
     ========================================================= */
  function intentUid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function normalizeIntentItem(item, prefix, idx, defaultStatus) {
    if (typeof item === 'string') {
      return { id: intentUid(prefix), text: item, status: defaultStatus, source: '' };
    }
    if (!item || typeof item !== 'object') return null;
    return {
      ...item,
      id: item.id || intentUid(prefix),
      text: item.text || '',
      status: item.status || defaultStatus,
      source: item.source || '',
      isNew: !!item.isNew
    };
  }

  function ensureIntentState(topic) {
    if (!topic) return null;
    if (!topic.intent) topic.intent = { goal: '', constraints: [], real: '', memories: [] };
    const it = topic.intent;
    if (!it.initial) it.initial = it.goal || '';
    if (!Array.isArray(it.constraints)) it.constraints = [];
    if (!Array.isArray(it.memories)) it.memories = [];
    if (!it.status) {
      if (topic.status === 'planned' || topic.status === 'designing') it.status = 'confirmed';
      else if (it.real && !/^待确认/.test(it.real)) it.status = 'proposed';
      else it.status = 'exploring';
    }
    const defaultItemStatus = it.status === 'confirmed' ? 'confirmed' : 'pending';
    it.constraints = it.constraints
      .map((c, i) => normalizeIntentItem(c, 'c', i, defaultItemStatus))
      .filter(Boolean);
    it.memories = it.memories
      .map((m, i) => normalizeIntentItem(m, 'm', i, defaultItemStatus))
      .filter(Boolean);
    if (it.scope === undefined) it.scope = '';
    if (it.acceptance === undefined) it.acceptance = '';
    if (it.outOfScope === undefined) it.outOfScope = '';
    if (it.version === undefined) it.version = it.status === 'confirmed' ? 1 : 0;
    if (it.status === 'confirmed') {
      if (!it.confirmedAt) it.confirmedAt = '12.16';
      if (!it.confirmedBy) it.confirmedBy = 'user';
    }
    return it;
  }

  function isIntentConfirmed(topic) {
    ensureIntentState(topic);
    return topic.intent.status === 'confirmed' && !!topic.intent.real;
  }

  function canAdoptPlan(topic) {
    return isIntentConfirmed(topic) && !topic.planStale;
  }

  function intentPendingCounts(topic) {
    ensureIntentState(topic);
    const count = (list) => list.filter((x) => x.status === 'pending').length;
    return { constraints: count(topic.intent.constraints), memories: count(topic.intent.memories) };
  }

  function addIntentItem(topic, group, text, extra = {}) {
    ensureIntentState(topic);
    const item = {
      id: intentUid(group === 'constraints' ? 'c' : 'm'),
      text,
      status: 'pending',
      source: extra.source || '',
      isNew: !!extra.isNew
    };
    topic.intent[group].push(item);
    return item;
  }

  /* =========================================================
     统一全链路双向跳转引擎（Topic ⇄ Goal/Action ⇄ Task ⇄ Calendar Event）
     ========================================================= */
  function jumpToTopic(topicId, autoContinuePrompt = '') {
    const t = store.topics.find((x) => x.id === topicId);
    if (!t) return;
    store.activeTopicId = topicId;
    store.activeCanvasTab = autoContinuePrompt ? 0 : (t.status === 'planned' ? 2 : 0);
    if (autoContinuePrompt) {
      t.messages.push({ role: 'ai', html: `<p>${escapeHtml(autoContinuePrompt)}</p>` });
    }
    switchWorkspace('hub', 'explore');
    setTimeout(() => {
      renderExplore();
      if (autoContinuePrompt) document.getElementById('chat-input')?.focus();
    }, 120);
  }

  function jumpToGoal(goalId, msId = null) {
    const g = store.goals.find((x) => x.id === goalId);
    if (!g) return;
    store.activeGoalId = goalId;
    store.activeMsId = msId;
    switchWorkspace('hub', 'plan');
    setTimeout(() => renderPlan(), 100);
  }

  function jumpToTask(taskId) {
    const t = store.tasks.find((x) => x.id === taskId);
    if (!t) return;
    store.execScope = 'all';
    store.taskFilter = 'all';
    store.execPrio = 'all';
    store.execSpace = 'all';
    store.execQuery = '';
    switchWorkspace('hub', 'execute');
    setTimeout(() => {
      const segScope = document.querySelector('[data-seg="exec-scope"]');
      const segFilter = document.querySelector('[data-seg="filter"]');
      if (segScope) { segScope.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.val === 'all')); M().syncSeg(segScope); }
      if (segFilter) { segFilter.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.val === 'all')); M().syncSeg(segFilter); }
      renderTasks(false);
      const card = document.querySelector(`.task-card[data-flip-id="${taskId}"]`);
      if (card) {
        card.classList.add('is-open');
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 240);
  }

  function jumpToEvent(evId) {
    switchWorkspace('hub', 'schedule');
    setTimeout(() => openCalEditor(evId), 260);
  }

  function upgradeTempTaskToAI(taskId) {
    const task = store.tasks.find((x) => x.id === taskId);
    if (!task) return;
    if (task.topicId && store.topics.some((t) => t.id === task.topicId)) {
      jumpToTopic(task.topicId, `已回到任务「${task.title}」的关联探索会话，继续告诉我你想怎么优化方案或拆解步骤。`);
      return;
    }
    createNewExploreTopic(task.title);
    const created = store.topics[0];
    if (created) {
      task.topicId = created.id;
      if (task.ac) addIntentItem(created, 'constraints', `验收要求：${task.ac}`, { source: '来自任务验收标准' });
      created.messages.push({
        role: 'ai',
        html: `<p>已将临时任务「<b>${escapeHtml(task.title)}</b>」接入 01 探索与设计！它已和原任务双向绑定，聊清方案后可直接立项或同步拆解回执行跟踪。</p>`,
      });
    }
    switchWorkspace('hub', 'explore');
    M().toast(`已将临时任务「${task.title.slice(0, 14)}…」升级至 01 AI 探索`, { type: 'ok' });
  }

  /* =========================================================
     统一闭环验收引擎（支持 check / file / link / note + 备注，Task 与 Goal Action 双向同步）
     ========================================================= */
  function syncClosureState({ taskId, goalId, actionId, done, proof }) {
    // 1. Update matching task
    let task = taskId ? store.tasks.find((t) => t.id === taskId) : null;
    // 2. Update matching goal action(s)
    store.goals.forEach((g) => {
      g.phases.forEach((p) => {
        p.milestones.forEach((m) => {
          m.actions.forEach((a) => {
            const matchByAction = actionId && a.id === actionId;
            const matchByTask = taskId && a.taskId === taskId;
            if (matchByAction || matchByTask) {
              a.done = done;
              if (proof) a.closureProof = proof;
              if (!task && a.taskId) task = store.tasks.find((t) => t.id === a.taskId);
            }
          });
        });
      });
    });

    if (task) {
      task.status = done ? 'done' : 'doing';
      task.progress = done ? 100 : Math.min(80, task.progress || 50);
      if (proof) {
        task.closureProof = proof;
        const meta = CLOSURE_META[proof.type] || CLOSURE_META.check;
        task.evidence.unshift({
          text: `[${meta.label}] ${proof.value}${proof.note ? ` · 备注：${proof.note}` : ''}`,
          time: proof.time || '刚刚',
        });
      }
    }

    renderHomeToday();
    updateExecStats();
    if (currentRoute === 'execute') renderTasks(true);
    if (currentRoute === 'plan') renderPlan();
  }

  function requestClosure({ taskId = null, goalId = null, actionId = null, title, ac, closureType = 'check', triggerEl = null }) {
    const cType = closureType || 'check';
    if (cType === 'check') {
      if (triggerEl) M().burstAt(triggerEl, 'var(--ok)');
      syncClosureState({ taskId, goalId, actionId, done: true, proof: { type: 'check', value: '直接勾选闭环', note: '', time: '刚刚' } });
      M().toast(`已闭环：「${title.slice(0, 18)}」`, { type: 'ok', duration: 2200 });
      return;
    }

    // Open Closure Proof modal for file / link / note
    const layer = document.getElementById('closure-layer');
    if (!layer) return;
    store.pendingClosure = { taskId, goalId, actionId, title, ac, closureType: cType };

    const meta = CLOSURE_META[cType] || CLOSURE_META.note;
    const tag = document.getElementById('cl-type-tag');
    if (tag) tag.innerHTML = `${closureIconSvg(cType)}${meta.label}`;
    document.getElementById('cl-title').textContent = title;
    document.getElementById('cl-ac').textContent = ac ? `验收标准：${ac}` : '请提交闭环证明与备注以完成验收';
    document.getElementById('cl-proof-label').textContent = meta.prompt;
    const inp = document.getElementById('cl-proof-input');
    inp.value = '';
    inp.placeholder = meta.placeholder;
    document.getElementById('cl-note').value = '';
    document.getElementById('cl-file-pick-wrap').hidden = cType !== 'file';
    M().clearFieldError(document.getElementById('cl-proof-field'));

    layer.hidden = false;
    requestAnimationFrame(() => { layer.classList.add('is-open'); inp.focus(); });
  }

  function closeClosureModal() {
    const layer = document.getElementById('closure-layer');
    if (!layer || layer.hidden) return;
    layer.classList.remove('is-open');
    store.pendingClosure = null;
    setTimeout(() => { if (!layer.classList.contains('is-open')) layer.hidden = true; }, Math.max(40, M().dur(240)));
  }

  function bindClosureAndGoalModals() {
    const clLayer = document.getElementById('closure-layer');
    clLayer?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-closure]')) closeClosureModal();
    });
    document.getElementById('cl-file-picker')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) {
        const inp = document.getElementById('cl-proof-input');
        inp.value = `artifacts/${f.name}`;
        M().clearFieldError(document.getElementById('cl-proof-field'));
      }
      e.target.value = '';
    });
    document.getElementById('closure-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const pc = store.pendingClosure;
      if (!pc) return;
      const val = document.getElementById('cl-proof-input')?.value.trim() || '';
      const note = document.getElementById('cl-note')?.value.trim() || '';
      const field = document.getElementById('cl-proof-field');

      if (!val) {
        M().fieldError(field, `请先填写${CLOSURE_META[pc.closureType]?.label || '闭环证明'}`);
        return;
      }
      if (pc.closureType === 'link' && !/^https?:\/\/\S+/i.test(val)) {
        M().fieldError(field, '请输入有效链接（以 http:// 或 https:// 开头）');
        return;
      }

      M().btnSuccess(document.getElementById('cl-submit'), {
        loadingMs: 220, holdMs: 460,
        onDone: () => {
          syncClosureState({
            taskId: pc.taskId, goalId: pc.goalId, actionId: pc.actionId,
            done: true,
            proof: { type: pc.closureType, value: val, note, time: '刚刚' },
          });
          LoopBridge.post('/api/v1/tasks/' + encodeURIComponent(LoopBridge.resolveId(pc.taskId)) + '/closure-proof', { closureType: pc.closureType, proofValue: val, note });
          closeClosureModal();
          M().toast(`已提交闭环证明并同步完成「${pc.title.slice(0, 14)}…」`, { type: 'ok', duration: 3000 });
        },
      });
    });

    // Goal Editor modal
    const geLayer = document.getElementById('goal-edit-layer');
    geLayer?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-goal-edit]')) closeGoalEditor();
      if (e.target.closest('#ge-to-topic')) {
        const g = getActiveGoal();
        closeGoalEditor();
        if (g?.topicId) jumpToTopic(g.topicId, `已回到目标「${g.title}」的 01 探索与设计会话，告诉我你想如何优化阶段或拆解新方案！`);
        else { createNewExploreTopic(g.title); switchWorkspace('hub', 'explore'); }
      }
    });
    document.getElementById('goal-edit-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const g = getActiveGoal();
      if (!g) return;
      g.title = document.getElementById('ge-title')?.value.trim() || g.title;
      g.desc = document.getElementById('ge-desc')?.value.trim() || g.desc;
      g.deadline = document.getElementById('ge-deadline')?.value.trim() || g.deadline;
      const stVal = document.getElementById('ge-studio')?.value || 'none';
      g.studioId = stVal === 'none' ? null : stVal;
      closeGoalEditor();
      renderPlan();
      M().toast(`已更新目标「${g.title}」`, { type: 'ok' });
      LoopBridge.patch('/api/v1/goals/' + encodeURIComponent(LoopBridge.resolveId(g.id)), { title: g.title, description: g.desc, targetDate: g.deadline, studioId: g.studioId });
    });
  }

  function openGoalEditor() {
    const g = getActiveGoal();
    const layer = document.getElementById('goal-edit-layer');
    if (!g || !layer) return;
    document.getElementById('ge-title').value = g.title;
    document.getElementById('ge-desc').value = g.desc;
    document.getElementById('ge-deadline').value = g.deadline;
    syncTimeField('ge-deadline', false);
    document.getElementById('ge-studio').value = g.studioId || 'none';
    layer.hidden = false;
    requestAnimationFrame(() => layer.classList.add('is-open'));
  }

  function closeGoalEditor() {
    const layer = document.getElementById('goal-edit-layer');
    if (!layer || layer.hidden) return;
    layer.classList.remove('is-open');
    setTimeout(() => { if (!layer.classList.contains('is-open')) layer.hidden = true; }, Math.max(40, M().dur(240)));
  }

  /* =========================================================
     1. 空间切换（Hub ↔ 专业工坊 Spoke）与路由转场
     ========================================================= */
  const viewEl = document.getElementById('view');
  const crumbEl = document.querySelector('.crumb');
  const crumbTitle = document.getElementById('crumb-title');
  const crumbSub = document.getElementById('crumb-sub');

  function syncNavInk() {
    const nav = store.activeSpace === 'hub' ? document.getElementById('hub-nav') : document.getElementById('studio-nav');
    const ink = nav?.querySelector('.nav-ink');
    const active = nav?.querySelector('.nav-item.is-active');
    if (!ink || !active) return;
    ink.style.opacity = '1';
    ink.style.transform = `translateY(${active.offsetTop}px)`;
    ink.style.height = `${active.offsetHeight}px`;
  }

  function updateCrumb(title, sub, hue) {
    if (!crumbEl) return;
    crumbEl.classList.add('is-swap');
    document.documentElement.style.setProperty('--crumb-hue', hue || 'var(--accent)');
    setTimeout(() => {
      if (crumbTitle) crumbTitle.textContent = title;
      if (crumbSub) crumbSub.textContent = sub;
      crumbEl.classList.remove('is-swap');
    }, Math.max(20, M().dur(120)));
  }

  function switchWorkspace(spaceId, targetRoute = null) {
    const hubNav = document.getElementById('hub-nav');
    const studioNav = document.getElementById('studio-nav');
    const sideLoop = document.getElementById('side-loop');
    const av = document.getElementById('ws-cur-av');
    const nameEl = document.getElementById('ws-cur-name');
    const subEl = document.getElementById('ws-cur-sub');

    store.activeSpace = spaceId;

    // Update top-left workspace dropdown active checkmark
    document.querySelectorAll('#ws-dd .dd-item, .dd-portal .dd-item[data-ws-id]').forEach((item) => {
      const match = item.dataset.wsId === spaceId;
      item.classList.toggle('is-active', match);
      const chk = item.querySelector('.dd-check');
      if (match && !chk) item.insertAdjacentHTML('beforeend', '<svg class="ic dd-check"><use href="#i-check"/></svg>');
      if (!match && chk) chk.remove();
    });

    if (spaceId === 'hub') {
      if (av) { av.textContent = 'F'; av.className = 'ws-avatar'; }
      if (nameEl) nameEl.textContent = '个人主控台';
      if (subEl) subEl.textContent = 'Hub · 统筹全局与唯一日历';
      if (hubNav) hubNav.hidden = false;
      if (studioNav) studioNav.hidden = true;
      if (sideLoop) sideLoop.hidden = false;
      navigate(targetRoute || 'home');
      syncHomeRings();
    } else {
      const sm = STUDIO_META[spaceId];
      const st = store.studios[spaceId];
      if (!sm || !st) return;
      if (av) { av.textContent = sm.short; av.className = `ws-avatar ${sm.avCls}`; }
      if (nameEl) nameEl.textContent = sm.name;
      if (subEl) subEl.textContent = sm.sub;
      if (hubNav) hubNav.hidden = true;
      if (sideLoop) sideLoop.hidden = true;
      if (studioNav) {
        studioNav.hidden = false;
        renderStudioSidebar(st);
      }
      navigate('studio');
      renderStudio();
      M().toast(`已进入【${sm.name}】· 子任务与进度将自动回流主控台`, { type: 'info', duration: 2400 });
    }
  }

  function renderStudioSidebar(studio) {
    const nav = document.getElementById('studio-nav');
    if (!nav || !studio) return;
    nav.innerHTML = `
      <span class="nav-ink" aria-hidden="true"></span>
      <button type="button" class="nav-item" data-enter-space="hub"><svg class="ic"><use href="#i-left"/></svg><span>返回个人主控台</span></button>
      <div class="nav-label"><span>${escapeHtml(studio.name)}流水线</span><span class="nav-label-line"></span></div>
      ${studio.stages.map((st, idx) => `
        <button type="button" class="nav-item ${idx === studio.activeStageIdx ? 'is-active' : ''}" data-studio-stage="${idx}" style="--hue:${studio.hue}">
          <i class="nav-idx">${st.no}</i>
          <span>${escapeHtml(st.name)}</span>
          ${st.done ? '<b class="nav-count">✓</b>' : ''}
        </button>
      `).join('')}
      <div class="nav-label"><span>主控台联动</span><span class="nav-label-line"></span></div>
      <button type="button" class="nav-item" data-hub-jump="schedule" style="--hue:var(--c-schedule)"><svg class="ic"><use href="#i-calendar"/></svg><span>去唯一日历排期</span></button>
      <button type="button" class="nav-item" data-hub-topic="${studio.topicId}" style="--hue:var(--c-explore)"><svg class="ic"><use href="#i-file"/></svg><span>查看 01 立项档案</span></button>
    `;
    requestAnimationFrame(syncNavInk);
  }

  function calcStudioProgress(studio) {
    const all = studio.stages.flatMap((s) => s.steps);
    const done = all.filter((x) => x.done).length;
    return { done, total: all.length, pct: all.length ? Math.round((done / all.length) * 100) : 0 };
  }

  function syncHomeRings() {
    const vPct = calcStudioProgress(store.studios['studio-video']).pct;
    const dPct = calcStudioProgress(store.studios['studio-dev']).pct;
    const pv = document.getElementById('home-pct-video');
    const pd = document.getElementById('home-pct-dev');
    if (pv) pv.textContent = `${vPct}%`;
    if (pd) pd.textContent = `${dPct}%`;
  }

  /* =========================================================
     实操专注计时器引擎（首页「今日全部待办」与 04 执行跟踪全局同步）
     ========================================================= */
  function formatClock(secs) {
    const s = Math.max(0, Math.floor(secs));
    const mm = Math.floor(s / 60);
    const ss = s % 60;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  function formatSpent(secs) {
    const s = Math.max(0, Math.floor(secs || 0));
    if (s === 0) return '0m';
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m}m${String(rem).padStart(2, '0')}s` : `${m}m`;
  }

  function formatDuration(secs) {
    const s = Math.max(0, Math.round(secs || 0));
    if (s === 0) return '0m';
    if (s < 60) return `${s}s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${h}h${rem}m` : `${h}h`;
  }

  function timeEntrySecs(entry) {
    if (Number.isFinite(entry.durSecs)) return entry.durSecs;
    return Math.max(0, Math.round((entry.end - entry.start) * 3600));
  }

  function timeDayLabel(day) {
    const d = new Date(2026, 11, 16);
    d.setDate(d.getDate() + day);
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    let prefix = names[d.getDay()];
    if (day === 0) prefix = '今天';
    else if (day === -1) prefix = '昨天';
    else if (day < -2) prefix = `上周${names[d.getDay()]}`;
    return `${prefix} · ${d.getMonth() + 1}.${d.getDate()}`;
  }

  function timeSourceLabel(source) {
    return { timer: '专注计时', manual: '手动记录', import: '导入' }[source] || '计时';
  }

  function sumTimeEntries(list) {
    return (list || []).reduce((sum, entry) => sum + timeEntrySecs(entry), 0);
  }

  function aggregateTimeEntries(entries) {
    const map = new Map();
    (entries || []).forEach((entry) => {
      const key = entry.taskId || entry.title;
      const cur = map.get(key) || {
        title: entry.title,
        hue: entry.hue || 'var(--accent)',
        durSecs: 0,
        start: entry.start
      };
      cur.durSecs += timeEntrySecs(entry);
      cur.start = Math.min(cur.start, entry.start);
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => a.start - b.start);
  }

  function buildTimeStripHtml(segments) {
    const list = (segments || []).filter((seg) => (seg.durSecs || 0) > 0);
    const total = list.reduce((sum, seg) => sum + seg.durSecs, 0);
    if (!total) return '<span class="time-strip-empty">今天还没有时间记录</span>';
    return list.map((seg, i) => {
      const weight = Math.max(0.01, seg.durSecs / total);
      const tip = `${seg.title} · ${formatDuration(seg.durSecs)}`;
      return `<i class="time-strip-seg" style="flex:${weight.toFixed(4)} 1 0;--hue:${seg.hue || 'var(--accent)'};--i:${i}" title="${escapeHtml(tip)}"></i>`;
    }).join('');
  }

  function groupTimeEntries(entries) {
    const groups = new Map();
    entries.forEach((entry) => {
      if (!groups.has(entry.day)) groups.set(entry.day, []);
      groups.get(entry.day).push(entry);
    });
    return Array.from(groups.entries()).sort((a, b) => b[0] - a[0]);
  }

  function timeEntryRowHtml(entry) {
    const goal = entry.goal ? escapeHtml(entry.goal) : '未绑定目标';
    const note = entry.note ? ` · ${escapeHtml(entry.note)}` : '';
    return `<div class="tr-row">
      <span class="tr-row-hue" style="--hue:${entry.hue || 'var(--accent)'}"></span>
      <div class="tr-row-main"><b>${escapeHtml(entry.title)}</b><small>${goal}${note} · ${timeSourceLabel(entry.source)}</small></div>
      <div class="tr-row-time"><b>${formatDuration(timeEntrySecs(entry))}</b><small>${formatHour(entry.start)}–${formatHour(entry.end)}</small></div>
    </div>`;
  }

  function renderTimeRecords() {
    const layer = document.getElementById('time-records-layer');
    if (!layer) return;
    const entries = Array.isArray(store.timeEntries) ? store.timeEntries : [];
    const todayEntries = entries.filter((entry) => entry.day === 0);
    const weekEntries = entries.filter((entry) => entry.day >= -2);
    const filter = store.timeFilter || 'all';
    const filtered = entries.filter((entry) => {
      if (filter === 'today') return entry.day === 0;
      if (filter === 'week') return entry.day >= -2;
      return true;
    }).sort((a, b) => (b.day - a.day) || (b.start - a.start));

    const summary = document.getElementById('tr-summary');
    if (summary) {
      summary.innerHTML = `
        <div class="tr-metric"><small>今天</small><b>${formatDuration(sumTimeEntries(todayEntries))}</b><span>${todayEntries.length} 条已落盘</span></div>
        <div class="tr-metric"><small>本周</small><b>${formatDuration(sumTimeEntries(weekEntries))}</b><span>${weekEntries.length} 条已落盘</span></div>
        <div class="tr-metric"><small>全部</small><b>${formatDuration(sumTimeEntries(entries))}</b><span>${entries.length} 条时间事实</span></div>
      `;
    }

    updateTimeRecordsLive();

    const strip = document.getElementById('tr-time-strip');
    if (strip) strip.innerHTML = buildTimeStripHtml(aggregateTimeEntries(todayEntries));
    const legend = document.getElementById('tr-legend');
    if (legend) {
      const agg = aggregateTimeEntries(todayEntries);
      legend.innerHTML = agg.length
        ? agg.map((seg) => `<span class="tr-legend-item"><i style="--hue:${seg.hue}"></i><span class="tr-legend-title">${escapeHtml(seg.title)}</span><b>${formatDuration(seg.durSecs)}</b></span>`).join('')
        : '<span class="tr-legend-empty">今天开始计时后，这里会出现任务时长构成。</span>';
    }
    const compSub = document.getElementById('tr-comp-sub');
    if (compSub) {
      compSub.textContent = todayEntries.length
        ? `今天共 ${formatDuration(sumTimeEntries(todayEntries))} · ${aggregateTimeEntries(todayEntries).length} 个任务`
        : '今天还没有已落盘的时间记录';
    }

    const filterCount = document.getElementById('tr-count');
    if (filterCount) filterCount.textContent = `${filtered.length} 条记录`;
    const list = document.getElementById('tr-list');
    if (list) {
      if (!filtered.length) {
        list.innerHTML = `<div class="tr-empty"><b>还没有时间记录</b><small>在任务上点击「开始做」，暂停时就会自动生成一条时间事实。</small></div>`;
      } else {
        list.innerHTML = groupTimeEntries(filtered).map(([day, items]) => `
          <section class="tr-day">
            <div class="tr-day-head"><b>${timeDayLabel(day)}</b><span>${formatDuration(sumTimeEntries(items))} · ${items.length} 条</span></div>
            <div class="tr-day-list">${items.sort((a, b) => b.start - a.start).map(timeEntryRowHtml).join('')}</div>
          </section>
        `).join('');
      }
    }

    const seg = layer.querySelector('[data-seg="time-range"]');
    if (seg) {
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.val === filter));
      requestAnimationFrame(() => M().syncSeg(seg));
    }
  }

  function openTimeRecords() {
    const layer = document.getElementById('time-records-layer');
    if (!layer) return;
    renderTimeRecords();
    layer.hidden = false;
    requestAnimationFrame(() => {
      layer.classList.add('is-open');
      const seg = layer.querySelector('[data-seg="time-range"]');
      if (seg) M().syncSeg(seg);
    });
  }

  function closeTimeRecords() {
    const layer = document.getElementById('time-records-layer');
    if (!layer || layer.hidden) return;
    layer.classList.remove('is-open');
    setTimeout(() => { if (!layer.classList.contains('is-open')) layer.hidden = true; }, Math.max(60, M().dur(260)));
  }

  function updateTimeRecordsLive() {
    const live = document.getElementById('tr-live');
    if (!live) return;
    const task = store.timer.taskId ? store.tasks.find((t) => t.id === store.timer.taskId) : null;
    live.hidden = !task;
    if (!task) return;
    const title = document.getElementById('tr-live-title');
    const clock = document.getElementById('tr-live-clock');
    if (title) title.textContent = task.title;
    if (clock) clock.textContent = formatClock(getActiveElapsedSecs());
  }

  function updateTimeTrigger() {
    const btn = document.querySelector('.time-trigger');
    const dot = document.getElementById('time-live-dot');
    const live = !!store.timer.taskId;
    if (btn) {
      btn.classList.toggle('is-live', live);
      btn.setAttribute('aria-label', live ? '任务执行时间记录（计时中）' : '任务执行时间记录');
      btn.setAttribute('data-tip', live ? '任务执行时间记录 · 计时中' : '任务执行时间记录');
    }
    if (dot) dot.hidden = !live;
  }

  function recordTimerTimeEntry(task, elapsed) {
    if (!task) return;
    const now = new Date();
    const end = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const start = Math.max(0, end - elapsed / 3600);
    store.timeEntries.unshift({
      id: 'te-' + Date.now() + '-' + Math.floor(Math.random() * 900),
      taskId: task.id,
      title: task.title,
      goal: task.goal,
      hue: task.hue,
      day: 0,
      start,
      end,
      durSecs: elapsed,
      source: 'timer',
      note: task.status === 'done' ? '专注计时 · 已完成' : '专注计时'
    });
    LoopBridge.post('/api/v1/time-entries', { taskId: LoopBridge.resolveId(task.id), title: task.title, goalLabel: task.goal, hue: task.hue, source: 'timer', durationSecs: elapsed });
  }

  const LAB_TIME_SEGMENTS = [
    { title: '开源工作台', durSecs: 7200, hue: 'var(--c-execute)' },
    { title: '科普视频', durSecs: 3600, hue: 'var(--c-research)' },
    { title: '阅读 DDIA', durSecs: 2400, hue: 'var(--c-plan)' },
    { title: '组会', durSecs: 1800, hue: 'var(--c-schedule)' }
  ];

  function renderLabTimeStrip() {
    const host = document.getElementById('lab-time-strip');
    if (host) host.innerHTML = buildTimeStripHtml(LAB_TIME_SEGMENTS);
  }

  /* =========================================================
     统一时间字段：日期 / 星期 / 时刻 / 时长 / 重复
     原生控件只作为数据源，界面统一为 Time Field 动效组件
     ========================================================= */
  const TF_TODAY = new Date(2026, 11, 16);
  let tfActive = null;
  let tfMonth = null;
  let tfCloseTimer = null;
  let tfFocusReturn = null;
  let tfCalView = 'days';       // 'days' | 'years'
  let tfYearBase = null;        // 年份网格当前起点
  let tfTimeStep = 'hour';      // 'hour' | 'minute'
  let tfTimeHour = 9;
  let tfTimeMinute = 0;
  let tfDurUnit = 'min';        // 自定义时长输入单位：'min' | 'hour'

  function tfPad(n) { return String(n).padStart(2, '0'); }

  /* 今日日程占用（day===2 代表今天，与 findTodayConflicts 口径一致） */
  function tfTodayEvents() {
    return store.calEvents.filter((ev) => ev.day === 2);
  }
  function tfHourBusyInfo(h) {
    return tfTodayEvents().find((ev) => h < ev.start + ev.dur && h + 1 > ev.start) || null;
  }
  function tfTodayBusySummary() {
    const evs = tfTodayEvents();
    if (!evs.length) return '今日暂无已占用时段 · 全天可选';
    return '今日已占用 ' + evs.map((ev) => `${formatHour(ev.start)}–${formatHour(ev.start + ev.dur)}`).join('、');
  }
  /* 时长字段单位推断：选项最大值 ≥ 60 视为分钟制，否则小时制（支持 data-tf-unit 覆盖） */
  function tfDurationUnit(control, wrapper) {
    const attr = wrapper?.dataset?.tfUnit;
    if (attr === 'min' || attr === 'hour') return attr;
    const vals = Array.from(control?.options || []).map((o) => Number(o.value)).filter(Number.isFinite);
    return vals.length && Math.max(...vals) >= 60 ? 'min' : 'hour';
  }

  /* 时间字段值兼容：select 的 value 可能是 "HH:MM" 或数字小时（10.5 = 10:30） */
  function tfTimeMode(control) {
    const vals = Array.from(control?.options || []).map((o) => o.value).filter((v) => v && v !== 'none');
    return vals.length && vals.every((v) => /^\d+(\.\d+)?$/.test(v)) ? 'decimal' : 'clock';
  }
  function tfClockFromValue(value, mode) {
    if (mode === 'decimal') {
      const f = parseFloat(value);
      if (!isFinite(f)) return { h: 9, m: 0 };
      let h = Math.floor(f); let m = Math.round((f - h) * 60);
      if (m >= 60) { h += 1; m = 0; }
      return { h: Math.min(23, Math.max(0, h)), m };
    }
    const mm = /^(\d{1,2}):(\d{2})$/.exec(value || '');
    if (mm) return { h: Math.min(23, parseInt(mm[1], 10)), m: Math.min(59, parseInt(mm[2], 10)) };
    return { h: 9, m: 0 };
  }
  function tfValueFromClock(h, m, mode) {
    return mode === 'decimal'
      ? String(Math.round((h + m / 60) * 100) / 100)
      : `${tfPad(h)}:${tfPad(m)}`;
  }
  function tfApplyTimeClock(h, m) {
    if (!tfActive) return;
    const control = tfActive.control;
    const mode = tfActive.valueMode || 'clock';
    const value = tfValueFromClock(h, m, mode);
    if (control.tagName === 'SELECT' && !Array.from(control.options).some((o) => o.value === value)) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = `${tfPad(h)}:${tfPad(m)}`;
      control.appendChild(opt);
    }
    tfApplyValue(value);
  }

  function tfWrapperFor(id) {
    return Array.from(document.querySelectorAll('[data-tf-input]')).find((w) => w.dataset.tfInput === id) || null;
  }

  function tfCompactText(text, kind) {
    let value = String(text || '')
      .replace(/（[^）]*）/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/^今日\s*/, '')
      .trim();
    if (kind === 'duration') {
      value = value
        .replace(/(\d+(?:\.\d+)?)\s*分钟/, '$1m')
        .replace(/(\d+(?:\.\d+)?)\s*小时/, '$1h');
    }
    return value || String(text || '').trim();
  }

  function tfParseDate(value, variant) {
    if (variant === 'date') {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return new Date(TF_TODAY);
    }
    const m = /^(\d{1,2})\.(\d{1,2})$/.exec(value || '');
    if (m) return new Date(2026, Number(m[1]) - 1, Number(m[2]));
    return new Date(TF_TODAY);
  }

  function tfDateDisplay(value, variant) {
    if (variant === 'date-md') {
      if (value === '长期') return '长期';
      const m = /^(\d{1,2})\.(\d{1,2})$/.exec(value || '');
      if (m) return `${tfPad(Number(m[1]))}.${tfPad(Number(m[2]))}`;
      return '选择日期';
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!m) return '选择日期';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    return `${d.getMonth() + 1}.${tfPad(d.getDate())} ${week}`;
  }

  function tfSelectedText(control) {
    if (!control || control.tagName !== 'SELECT') return '';
    return control.options[control.selectedIndex]?.textContent.trim() || '';
  }

  function tfFullText(control, wrapper) {
    const variant = wrapper.dataset.tfield;
    if (variant === 'date') {
      const d = tfParseDate(control.value, variant);
      const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
      return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${week}`;
    }
    if (variant === 'date-md') {
      return control.value === '长期' ? '长期（不设截止日）' : (control.value || '未选择');
    }
    return tfSelectedText(control) || '未选择';
  }

  function tfFieldLabel(wrapper) {
    return wrapper.dataset.tfTitle || wrapper.querySelector('span')?.textContent.trim() || '时间字段';
  }

  function syncTimeField(id, animate = true) {
    const wrapper = tfWrapperFor(id);
    const control = document.getElementById(id);
    if (!wrapper || !control) return;
    const trigger = wrapper.querySelector('.tfield-trigger');
    const valueEl = trigger?.querySelector('.tfield-value');
    if (!trigger || !valueEl) return;
    const variant = wrapper.dataset.tfield;
    const next = (variant === 'date' || variant === 'date-md')
      ? tfDateDisplay(control.value, variant)
      : tfCompactText(tfSelectedText(control), wrapper.dataset.tfKind || '');
    const changed = valueEl.textContent !== next;
    valueEl.textContent = next;
    if (changed && animate) {
      trigger.classList.remove('is-tick');
      void trigger.offsetWidth;
      trigger.classList.add('is-tick');
      setTimeout(() => trigger.classList.remove('is-tick'), Math.max(80, M().dur(460)));
    }
    const full = tfFullText(control, wrapper);
    trigger.title = full;
    trigger.setAttribute('aria-label', `${tfFieldLabel(wrapper)}，当前 ${full}`);
    // 闭环方式：触发器左侧图标跟随选中值，避免图标与当前选择不符
    if (wrapper.dataset.tfKind === 'closure') {
      const leadUse = wrapper.querySelector(':scope > .ic use, :scope > svg.ic use');
      const meta = CLOSURE_META[control.value];
      if (leadUse && meta) leadUse.setAttribute('href', meta.icon);
    }
  }

  function enhanceTimeField(wrapper) {
    if (!wrapper || wrapper.dataset.tfReady === '1') return wrapper;
    const id = wrapper.dataset.tfInput;
    const control = id ? document.getElementById(id) : null;
    if (!control) return wrapper;

    if (wrapper.tagName === 'LABEL') {
      const div = document.createElement('div');
      Array.from(wrapper.attributes).forEach((attr) => {
        if (attr.name !== 'for') div.setAttribute(attr.name, attr.value);
      });
      while (wrapper.firstChild) div.appendChild(wrapper.firstChild);
      wrapper.replaceWith(div);
      wrapper = div;
    }

    wrapper.classList.add('has-tfield');
    control.hidden = true;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'tfield-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = `<span class="tfield-value"></span><span class="tfield-caret"><svg class="ic"><use href="#i-down"/></svg></span>`;
    wrapper.appendChild(trigger);
    wrapper.dataset.tfReady = '1';

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (tfActive && tfActive.wrapper === wrapper) tfClosePicker();
      else tfOpenPicker(wrapper);
    });
    wrapper.addEventListener('click', (e) => {
      if (e.target.closest('.tfield-trigger')) return;
      if (e.target.closest('[data-tf-input]')) return; // hidden native control, not interactive
      trigger.click();
    });
    control.addEventListener('change', () => syncTimeField(id, true));
    syncTimeField(id, false);
    return wrapper;
  }

  function tfSetSheetHeader() {
    if (!tfActive) return;
    const title = document.getElementById('tfp-title');
    const current = document.getElementById('tfp-current-value');
    const hint = document.getElementById('tfp-hint');
    if (title) title.textContent = tfActive.title;
    if (current) current.textContent = tfFullText(tfActive.control, tfActive.wrapper);
    if (hint) {
      hint.textContent = tfActive.kind === 'time'
        ? '绿色可选 / 橙色今日已安排；先选小时，再选分钟'
        : tfActive.kind === 'duration'
          ? '点选快捷时长，或在下方输入任意数值'
          : tfActive.kind === 'closure'
            ? '选择该任务完成后需提交的闭环证明类型'
            : tfActive.variant === 'date-md'
              ? '可跨年选择月日，或设为长期'
              : tfActive.kind === 'repeat'
                ? '选择后立即更新重复规则'
                : '点击年份可跨年，点击日期立即更新';
    }
  }

  function tfMonthLabel() {
    if (!tfMonth) return '';
    const y = tfMonth.getFullYear();
    const m = tfMonth.getMonth() + 1;
    return tfActive?.variant === 'date-md' ? `${m} 月` : `${y} 年 ${m} 月`;
  }

  function tfCalendarHtml(dir = '') {
    if (!tfMonth) return '';
    const y = tfMonth.getFullYear();
    const m = tfMonth.getMonth();
    const firstDay = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    const activeVariant = tfActive?.variant === 'date-md' ? 'date-md' : 'date';
    const value = tfActive?.control.value || '';
    let selectedKey = '';
    if (activeVariant === 'date') {
      const sm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      if (sm) selectedKey = `${sm[1]}-${sm[2]}-${sm[3]}`;
    } else if (/^\d{1,2}\.\d{1,2}$/.test(value)) {
      const sm = /^(\d{1,2})\.(\d{1,2})$/.exec(value);
      selectedKey = `2026-${tfPad(Number(sm[1]))}-${tfPad(Number(sm[2]))}`;
    }
    let cells = '';
    for (let i = 0; i < firstDay; i++) cells += '<span class="tfp-day is-empty"></span>';
    for (let d = 1; d <= days; d++) {
      const key = `${y}-${tfPad(m + 1)}-${tfPad(d)}`;
      const classes = ['tfp-day'];
      if (key === '2026-12-16') classes.push('is-today');
      if (key === selectedKey) classes.push('is-selected');
      const i = Math.min(d - 1 + firstDay, 12);
      cells += `<button type="button" class="${classes.join(' ')}" data-tf-day="${key}" style="--i:${i}" aria-label="${y} 年 ${m + 1} 月 ${d} 日">${d}</button>`;
    }
    const quick = activeVariant === 'date'
      ? `<button type="button" class="btn btn-ghost sm" data-tf-quick="today">今天</button><button type="button" class="btn btn-ghost sm" data-tf-quick="tomorrow">明天</button>`
      : `<button type="button" class="btn btn-ghost sm tfp-long-btn ${value === '长期' ? 'is-selected' : ''}" data-tf-long>长期（不设截止日）</button>`;
    return `<div class="tfp-cal">
      <div class="tfp-cal-head">
        <button type="button" class="tfp-month-btn" data-tf-year="-1" aria-label="上一年"><svg class="ic"><use href="#i-left"/></svg><svg class="ic"><use href="#i-left"/></svg></button>
        <button type="button" class="tfp-period-btn" data-tf-year-view="1" aria-label="选择年份">${y} 年 ${m + 1} 月</button>
        <button type="button" class="tfp-month-btn" data-tf-year="1" aria-label="下一年"><svg class="ic"><use href="#i-right"/></svg><svg class="ic"><use href="#i-right"/></svg></button>
      </div>
      <div class="tfp-month-nav">
        <button type="button" class="tfp-month-btn sm" data-tf-month="-1" aria-label="上个月"><svg class="ic"><use href="#i-left"/></svg></button>
        <span>${m + 1} 月</span>
        <button type="button" class="tfp-month-btn sm" data-tf-month="1" aria-label="下个月"><svg class="ic"><use href="#i-right"/></svg></button>
      </div>
      <div class="tfp-weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
      <div class="tfp-days ${dir ? `is-${dir}` : ''}">${cells}</div>
      <div class="tfp-cal-foot">${quick}</div>
    </div>`;
  }

  function tfYearsHtml() {
    if (!tfMonth || tfYearBase === null) return '';
    const curY = tfMonth.getFullYear();
    let cells = '';
    for (let y = tfYearBase; y < tfYearBase + 12; y++) {
      const classes = ['tfp-year'];
      if (y === curY) classes.push('is-selected');
      if (y === TF_TODAY.getFullYear()) classes.push('is-current');
      cells += `<button type="button" class="${classes.join(' ')}" data-tf-pick-year="${y}" style="--i:${y - tfYearBase}" aria-label="${y} 年">${y}</button>`;
    }
    return `<div class="tfp-years">
      <div class="tfp-cal-head">
        <button type="button" class="tfp-month-btn" data-tf-year-page="-1" aria-label="前 12 年"><svg class="ic"><use href="#i-left"/></svg></button>
        <b>${tfYearBase} – ${tfYearBase + 11}</b>
        <button type="button" class="tfp-month-btn" data-tf-year-page="1" aria-label="后 12 年"><svg class="ic"><use href="#i-right"/></svg></button>
      </div>
      <div class="tfp-year-grid">${cells}</div>
      <div class="tfp-cal-foot"><button type="button" class="btn btn-ghost sm" data-tf-year-back>返回日历</button></div>
    </div>`;
  }

  function tfTimeHtml() {
    if (!tfActive) return '';
    const h = tfTimeHour;
    const m = tfTimeMinute;
    let hours = '';
    for (let i = 0; i < 24; i++) {
      const busy = tfHourBusyInfo(i);
      const cls = ['tfp-num', busy ? 'is-busy' : 'is-free'];
      if (i === h) cls.push('is-selected');
      if (tfTimeStep === 'hour') cls.push('is-active-col');
      const label = busy ? `${tfPad(i)} 点 · 已占用「${busy.title}」` : `${tfPad(i)} 点 · 可选`;
      hours += `<button type="button" class="${cls.join(' ')}" data-tf-hour="${i}" style="--i:${i}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${tfPad(i)}</button>`;
    }
    let minutes = '';
    for (let i = 0; i < 60; i += 5) {
      minutes += `<button type="button" class="tfp-num ${i === m ? 'is-selected' : ''} ${tfTimeStep === 'minute' ? 'is-active-col' : ''}" data-tf-minute="${i}" style="--i:${i / 5}" aria-label="${tfPad(i)} 分">${tfPad(i)}</button>`;
    }
    return `<div class="tfp-time">
      <div class="tfp-time-head">
        <button type="button" class="tfp-time-part ${tfTimeStep === 'hour' ? 'is-active' : ''}" data-tf-time-step="hour">${tfPad(h)}<small>时</small></button>
        <b>:</b>
        <button type="button" class="tfp-time-part ${tfTimeStep === 'minute' ? 'is-active' : ''}" data-tf-time-step="minute">${tfPad(m)}<small>分</small></button>
        <span class="tfp-time-hint">${tfTimeStep === 'hour' ? '① 选择小时' : '② 选择分钟'}</span>
      </div>
      <div class="tfp-time-legend">
        <span class="lg-item"><i class="lg-dot is-free"></i>可选</span>
        <span class="lg-item"><i class="lg-dot is-busy"></i>今日已安排</span>
        <span class="lg-sum">${tfTodayBusySummary()}</span>
      </div>
      <div class="tfp-time-cols ${tfTimeStep === 'minute' ? 'show-minutes' : ''}">
        <div class="tfp-time-col tfp-time-col-hour ${tfTimeStep === 'hour' ? 'is-focus' : ''}"><div class="tfp-col-title">① 小时</div><div class="tfp-num-grid">${hours}</div></div>
        <div class="tfp-time-col tfp-time-col-min"><div class="tfp-col-title">② 分钟（每 5 分钟）</div><div class="tfp-num-grid">${minutes}</div></div>
      </div>
      <div class="tfp-cal-foot"><button type="button" class="btn btn-primary sm" data-tf-time-ok>确定 ${tfPad(h)}:${tfPad(m)}</button></div>
    </div>`;
  }

  function tfOptionsHtml() {
    if (!tfActive) return '';
    const control = tfActive.control;
    const kind = tfActive.kind || '';
    const isGrid = kind === 'time' || kind === 'duration' || kind === 'day';
    const options = Array.from(control.options || []).map((opt, i) => {
      const selected = opt.value === control.value;
      // 闭环方式：选项前渲染线性 SVG 图标（替代 emoji，与全站描边风格统一）
      const icon = kind === 'closure' ? closureIconSvg(opt.value) : '';
      const cls = kind === 'closure' ? ' has-ic' : '';
      return `<button type="button" class="tfp-option${cls} ${selected ? 'is-selected' : ''}" data-tf-value="${escapeHtml(opt.value)}" style="--i:${i}">${icon}${escapeHtml(opt.textContent.trim())}</button>`;
    }).join('');
    let custom = '';
    if (kind === 'duration') {
      const unit = tfDurationUnit(control, tfActive.wrapper);
      custom = `<div class="tfp-dur-custom">
        <div class="tfp-dur-custom-cap">自定义时长</div>
        <div class="tfp-dur-custom-row">
          <input type="number" id="tfp-dur-input" class="tfp-dur-input" min="1" max="1440" step="1" inputmode="numeric" placeholder="输入数字，如 45" aria-label="自定义时长数值" />
          <div class="tfp-dur-units" role="group" aria-label="单位">
            <button type="button" class="tfp-dur-unit ${unit === 'min' ? 'is-active' : ''}" data-tf-dur-unit="min">分钟</button>
            <button type="button" class="tfp-dur-unit ${unit === 'hour' ? 'is-active' : ''}" data-tf-dur-unit="hour">小时</button>
          </div>
        </div>
        <button type="button" class="btn btn-primary sm tfp-dur-apply" data-tf-dur-apply>应用自定义时长</button>
      </div>`;
    }
    return `<div class="tfp-options ${isGrid ? 'is-grid' : ''}">${options}</div>${custom}`;
  }

  function tfApplyCustomDuration() {
    if (!tfActive || tfActive.kind !== 'duration') return;
    const input = document.getElementById('tfp-dur-input');
    const raw = parseFloat(input?.value);
    if (!isFinite(raw) || raw <= 0) { input?.focus(); input?.classList.add('is-invalid'); return; }
    const control = tfActive.control;
    const fieldUnit = tfDurationUnit(control, tfActive.wrapper); // 字段自身的单位制
    // 用户输入单位 → 统一换算成分钟
    const minutes = tfDurUnit === 'hour' ? raw * 60 : raw;
    // 分钟 → 字段 value
    const value = fieldUnit === 'hour'
      ? String(Math.round((minutes / 60) * 100) / 100)
      : String(Math.round(minutes));
    // 动态补 option，保证 syncTimeField 有文本可显示
    if (control.tagName === 'SELECT' && !Array.from(control.options).some((o) => o.value === value)) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = fieldUnit === 'hour'
        ? `${Math.round((minutes / 60) * 100) / 100} 小时`
        : `${Math.round(minutes)} 分钟`;
      control.appendChild(opt);
    }
    tfApplyValue(value);
  }

  function tfRenderBody(dir = '') {
    const body = document.getElementById('tfp-body');
    if (!body || !tfActive) return;
    if (tfActive.kind === 'time') {
      body.innerHTML = tfTimeHtml();
    } else if (tfActive.variant === 'date' || tfActive.variant === 'date-md') {
      body.innerHTML = tfCalView === 'years' ? tfYearsHtml() : tfCalendarHtml(dir);
    } else {
      body.innerHTML = tfOptionsHtml();
    }
    tfSetSheetHeader();
  }

  function tfOpenPicker(wrapper) {
    const layer = document.getElementById('tfield-picker');
    const control = document.getElementById(wrapper.dataset.tfInput);
    if (!layer || !control) return;
    clearTimeout(tfCloseTimer);
    if (tfActive) tfClosePicker(true);

    const variant = wrapper.dataset.tfield;
    const kind = wrapper.dataset.tfKind || '';
    tfCalView = 'days';
    if (variant === 'date' || variant === 'date-md') {
      const d = tfParseDate(control.value, variant);
      tfMonth = new Date(d.getFullYear(), d.getMonth(), 1);
      tfYearBase = Math.floor(d.getFullYear() / 12) * 12;
    }
    if (kind === 'time') {
      const mode = tfTimeMode(control);
      const clock = tfClockFromValue(control.value, mode);
      tfTimeHour = clock.h;
      tfTimeMinute = clock.m;
      tfTimeStep = 'hour';
    }
    if (kind === 'duration') {
      tfDurUnit = tfDurationUnit(control, wrapper);
    }
    tfFocusReturn = wrapper.querySelector('.tfield-trigger');
    tfActive = {
      wrapper, control, variant, kind,
      valueMode: kind === 'time' ? tfTimeMode(control) : '',
      title: `选择${wrapper.dataset.tfTitle ? wrapper.dataset.tfTitle.replace(/^选择/, '') : (wrapper.querySelector('span')?.textContent.trim() || '')}`
    };
    tfSetSheetHeader();
    tfRenderBody();
    layer.hidden = false;
    wrapper.classList.add('is-open');
    const trigger = wrapper.querySelector('.tfield-trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      layer.classList.add('is-open');
      setTimeout(() => {
        const focusTarget = layer.querySelector('.tfp-option.is-selected, .tfp-day.is-selected, .tfp-panel');
        focusTarget?.focus?.({ preventScroll: true });
      }, Math.max(40, M().dur(80)));
    });
  }

  function tfClosePicker(immediate = false) {
    const layer = document.getElementById('tfield-picker');
    if (!layer || layer.hidden) {
      if (tfActive) {
        tfActive.wrapper.classList.remove('is-open');
        tfActive.wrapper.querySelector('.tfield-trigger')?.setAttribute('aria-expanded', 'false');
      }
      tfActive = null;
      return;
    }
    clearTimeout(tfCloseTimer);
    if (tfActive) {
      tfActive.wrapper.classList.remove('is-open');
      tfActive.wrapper.querySelector('.tfield-trigger')?.setAttribute('aria-expanded', 'false');
    }
    layer.classList.remove('is-open');
    const finish = () => {
      if (layer.classList.contains('is-open')) return;
      layer.hidden = true;
      tfActive = null;
      if (tfFocusReturn) {
        tfFocusReturn.focus({ preventScroll: true });
        tfFocusReturn = null;
      }
    };
    if (immediate) finish();
    else tfCloseTimer = setTimeout(finish, Math.max(50, M().dur(260)));
  }

  function tfApplyValue(value) {
    if (!tfActive) return;
    const control = tfActive.control;
    control.value = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
    syncTimeField(control.id, true);
    tfClosePicker();
  }

  function bindTimeFields() {
    document.querySelectorAll('[data-tfield]').forEach(enhanceTimeField);

    const layer = document.getElementById('tfield-picker');
    if (!layer) return;
    layer.addEventListener('click', (e) => {
      if (e.target.closest('[data-tf-close]')) { tfClosePicker(); return; }

      // ---- 自定义时长：单位切换 / 应用 ----
      const durUnitBtn = e.target.closest('[data-tf-dur-unit]');
      if (durUnitBtn) {
        tfDurUnit = durUnitBtn.dataset.tfDurUnit;
        layer.querySelectorAll('[data-tf-dur-unit]').forEach((b) => b.classList.toggle('is-active', b === durUnitBtn));
        const input = document.getElementById('tfp-dur-input');
        if (input) { input.placeholder = tfDurUnit === 'hour' ? '输入数字，如 1.5' : '输入数字，如 45'; input.classList.remove('is-invalid'); }
        return;
      }
      if (e.target.closest('[data-tf-dur-apply]')) { tfApplyCustomDuration(); return; }

      // ---- 时间表：先选小时后选分钟 ----
      const timeStep = e.target.closest('[data-tf-time-step]');
      if (timeStep) { tfTimeStep = timeStep.dataset.tfTimeStep; tfRenderBody(); return; }
      const hourBtn = e.target.closest('[data-tf-hour]');
      if (hourBtn) {
        tfTimeHour = Number(hourBtn.dataset.tfHour);
        tfTimeStep = 'minute';
        tfRenderBody();
        return;
      }
      const minBtn = e.target.closest('[data-tf-minute]');
      if (minBtn) { tfTimeMinute = Number(minBtn.dataset.tfMinute); tfRenderBody(); return; }
      if (e.target.closest('[data-tf-time-ok]')) { tfApplyTimeClock(tfTimeHour, tfTimeMinute); return; }

      // ---- 年份网格视图 ----
      if (e.target.closest('[data-tf-year-view]')) {
        tfCalView = 'years'; tfRenderBody(); return;
      }
      if (e.target.closest('[data-tf-year-back]')) {
        tfCalView = 'days'; tfRenderBody(); return;
      }
      const yearPage = e.target.closest('[data-tf-year-page]');
      if (yearPage) {
        tfYearBase += 12 * Number(yearPage.dataset.tfYearPage);
        tfRenderBody(); return;
      }
      const pickYear = e.target.closest('[data-tf-pick-year]');
      if (pickYear && tfMonth) {
        tfMonth.setFullYear(Number(pickYear.dataset.tfPickYear));
        tfCalView = 'days'; tfRenderBody('next'); return;
      }
      const yearBtn = e.target.closest('[data-tf-year]');
      if (yearBtn && tfMonth) {
        tfMonth.setFullYear(tfMonth.getFullYear() + Number(yearBtn.dataset.tfYear));
        tfRenderBody(Number(yearBtn.dataset.tfYear) < 0 ? 'prev' : 'next');
        return;
      }

      const monthBtn = e.target.closest('[data-tf-month]');
      if (monthBtn && tfMonth) {
        tfMonth.setMonth(tfMonth.getMonth() + Number(monthBtn.dataset.tfMonth));
        tfRenderBody(Number(monthBtn.dataset.tfMonth) < 0 ? 'prev' : 'next');
        return;
      }
      const dayBtn = e.target.closest('[data-tf-day]');
      if (dayBtn && tfActive) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayBtn.dataset.tfDay || '');
        if (m) {
          const value = tfActive.variant === 'date-md'
            ? `${m[2]}.${m[3]}`
            : `${m[1]}-${m[2]}-${m[3]}`;
          tfApplyValue(value);
        }
        return;
      }
      const quick = e.target.closest('[data-tf-quick]');
      if (quick && tfActive) {
        const d = new Date(TF_TODAY.getFullYear(), TF_TODAY.getMonth(), TF_TODAY.getDate());
        if (quick.dataset.tfQuick === 'tomorrow') d.setDate(d.getDate() + 1);
        tfApplyValue(`${d.getFullYear()}-${tfPad(d.getMonth() + 1)}-${tfPad(d.getDate())}`);
        return;
      }
      if (e.target.closest('[data-tf-long]') && tfActive) {
        tfApplyValue('长期');
        return;
      }
      const option = e.target.closest('[data-tf-value]');
      if (option && tfActive) tfApplyValue(option.dataset.tfValue);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && tfActive) {
        e.preventDefault();
        e.stopPropagation();
        tfClosePicker();
        return;
      }
      if (e.key === 'Enter' && tfActive && tfActive.kind === 'duration' && e.target.id === 'tfp-dur-input') {
        e.preventDefault();
        e.stopPropagation();
        tfApplyCustomDuration();
      }
    }, true);

    document.addEventListener('reset', (e) => {
      const form = e.target;
      if (!form || !form.querySelectorAll) return;
      setTimeout(() => {
        form.querySelectorAll('[data-tf-input]').forEach((w) => syncTimeField(w.dataset.tfInput, false));
      }, 0);
    }, true);
  }

  function getActiveElapsedSecs() {
    if (!store.timer.taskId || !store.timer.startedAt) return 0;
    return Math.max(0, Math.floor((Date.now() - store.timer.startedAt) / 1000));
  }

  function renderFocusTimerBar() {
    const bar = document.getElementById('focus-timer-bar');
    if (!bar) return;
    if (!store.timer.taskId) {
      bar.hidden = true;
      return;
    }
    const task = store.tasks.find((t) => t.id === store.timer.taskId);
    if (!task) { bar.hidden = true; return; }
    const elapsed = getActiveElapsedSecs();
    bar.hidden = false;
    bar.innerHTML = `
      <span class="ft-live"><span class="pulse-dot"></span>正在专注计时</span>
      <span class="ft-title">${escapeHtml(task.title)}</span>
      <span class="ft-clock" id="ft-clock-val">${formatClock(elapsed)}</span>
      <div class="ft-acts">
        <button type="button" class="btn btn-primary sm" data-timer-pause data-ripple><span class="btn-label">⏸ 暂停并记录时长</span></button>
        <button type="button" class="btn btn-ghost sm" data-timer-done>✓ 完成</button>
      </div>
    `;
  }

  function startTaskTimer(taskId) {
    if (store.timer.taskId === taskId) {
      pauseTaskTimer(false);
      return;
    }
    if (store.timer.taskId) {
      pauseTaskTimer(false, true);
    }
    const task = store.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (task.status === 'todo') task.status = 'doing';
    store.timer.taskId = taskId;
    store.timer.startedAt = Date.now();
    clearInterval(store.timer.intervalId);
    store.timer.intervalId = setInterval(() => {
      const elapsed = getActiveElapsedSecs();
      const clock = document.getElementById('ft-clock-val');
      if (clock) clock.textContent = formatClock(elapsed);
      document.querySelectorAll(`[data-timer-btn="${taskId}"]`).forEach((btn) => {
        btn.textContent = `⏸ 暂停 ${formatClock(elapsed)}`;
      });
      updateTimeRecordsLive();
    }, 1000);

    renderFocusTimerBar();
    renderHomeToday();
    updateTimeTrigger();
    if (currentRoute === 'execute') { renderTasks(false); updateExecStats(); }
    M().toast(`已开始计时：「${task.title.slice(0, 16)}…」`, { type: 'info', duration: 2200 });
  }

  function pauseTaskTimer(markDone = false, silent = false) {
    if (!store.timer.taskId) return;
    const task = store.tasks.find((t) => t.id === store.timer.taskId);
    const elapsed = Math.max(1, getActiveElapsedSecs());
    clearInterval(store.timer.intervalId);
    store.timer = { taskId: null, startedAt: 0, intervalId: null };

    if (task) {
      task.spentSecs = (task.spentSecs || 0) + elapsed;
      task.evidence.unshift({
        text: `专注计时 ${formatClock(elapsed)}（累计已用 ${formatSpent(task.spentSecs)}）`,
        time: '刚刚',
      });
      if (markDone) {
        task.status = 'done';
        task.progress = 100;
      }
      recordTimerTimeEntry(task, elapsed);
      if (!silent) {
        M().toast(
          markDone
            ? `已完成「${task.title.slice(0, 14)}…」并记录本次 ${formatClock(elapsed)}`
            : `已暂停并记录专注时长 ${formatClock(elapsed)}（累计 ${formatSpent(task.spentSecs)}）`,
          { type: 'ok', duration: 3000 }
        );
      }
    }
    renderFocusTimerBar();
    renderHomeToday();
    updateTimeTrigger();
    if (currentRoute === 'execute') { renderTasks(true); updateExecStats(); }
    if (currentRoute === 'review') renderHeatmap();
    const timeLayer = document.getElementById('time-records-layer');
    if (timeLayer && !timeLayer.hidden) renderTimeRecords();
  }

  function renderHomeToday() {
    const host = document.getElementById('home-today-list');
    const summary = document.getElementById('home-today-summary');
    if (!host) return;

    const todayAll = store.tasks.filter((t) => t.isToday);
    const doneCnt = todayAll.filter((t) => t.status === 'done').length;
    const totalSecs = todayAll.reduce((acc, t) => acc + (t.spentSecs || 0), 0);
    if (summary) {
      summary.textContent = `共 ${todayAll.length} 项 · 已完成 ${doneCnt} · 已计时 ${formatDuration(totalSecs)}`;
    }

    const filtered = todayAll.filter((t) => {
      if (store.homeTodayFilter === 'todo') return t.status !== 'done';
      if (store.homeTodayFilter === 'blocked') return t.status === 'blocked';
      return true;
    }).sort((a, b) => {
      if (a.id === store.timer.taskId) return -1;
      if (b.id === store.timer.taskId) return 1;
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (b.status === 'done' && a.status !== 'done') return -1;
      return (a.aiRank || 99) - (b.aiRank || 99);
    });

    host.innerHTML = filtered.map((t) => {
      const isTiming = store.timer.taskId === t.id;
      const isDone = t.status === 'done';
      const sm = STATUS_META[t.status] || STATUS_META.todo;
      const stMeta = t.studioId ? STUDIO_META[t.studioId] : null;
      const clMeta = CLOSURE_META[t.closureType || 'check'] || CLOSURE_META.check;
      const elapsed = isTiming ? formatClock(getActiveElapsedSecs()) : '';
      return `
        <div class="today-item ${isTiming ? 'is-timing' : ''} ${isDone ? 'is-done' : ''}" data-flip-id="ht-${t.id}">
          <label class="check" data-tip="${isDone ? '取消完成' : `闭环标准：${clMeta.label}`}">
            <input type="checkbox" data-home-check="${t.id}" ${isDone ? 'checked' : ''} />
            <span class="check-box"><svg class="ic"><use href="#i-check"/></svg></span>
          </label>
          <div class="today-item-main">
            <div class="today-item-top">
              ${t.aiRank && !isDone ? `<span class="ai-rank">建议 #${t.aiRank}</span>` : ''}
              <span class="prio-dot ${t.prio}"></span>
              <span class="today-item-title">${escapeHtml(t.title)}</span>
              <span class="pill ${sm.cls}">${sm.label}</span>
              <span class="closure-badge ${isDone ? 'is-proved' : clMeta.cls}">${closureIconSvg(t.closureType || 'check')}${isDone ? '已验闭环' : clMeta.label}</span>
              ${t.goalId ? `<button type="button" class="ent-link" style="--hue:var(--c-plan)" data-jump-goal="${t.goalId}" data-jump-ms="${t.msId || ''}">目标 ↗</button>` : `<button type="button" class="ent-link" style="--hue:var(--c-explore)" data-upgrade-ai="${t.id}"><svg class="ic"><use href="#i-sparkle"/></svg>交给 AI</button>`}
              ${stMeta ? `<button type="button" class="studio-jump-btn" style="--hue:${stMeta.hue}" data-enter-space="${t.studioId}">${escapeHtml(stMeta.name)} ↗</button>` : ''}
            </div>
            <div class="today-item-sub">
              <span>预计 ${escapeHtml(t.dur)}</span>
              <span class="spent-badge">已用 ${formatSpent(t.spentSecs)}</span>
              <span>${escapeHtml(t.goal)}</span>
            </div>
          </div>
          ${!isDone ? `
            <button type="button" class="timer-btn ${isTiming ? 'is-running' : ''}" data-timer-btn="${t.id}" data-ripple>
              ${isTiming ? `⏸ 暂停 ${elapsed}` : '▶ 开始做'}
            </button>
          ` : '<span class="pill ok">已完成</span>'}
        </div>
      `;
    }).join('') || '<div class="muted" style="text-align:center;padding:28px;font-size:13px">当前筛选下没有今日待办 ✓</div>';
  }

  function renderStudio() {
    const root = document.getElementById('studio-root');
    const studio = store.studios[store.activeSpace];
    if (!root || !studio) return;

    const prog = calcStudioProgress(studio);
    const curStage = studio.stages[studio.activeStageIdx] || studio.stages[0];
    updateCrumb(`${studio.name} · ${curStage.name}`, `${studio.projectTitle} · 进度 ${prog.pct}%`, studio.hue);
    renderStudioSidebar(studio);

    root.innerHTML = `
      <div class="studio-hero" style="--hue:${studio.hue}">
        <div class="studio-hero-main">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="tag" style="--hue:${studio.hue}">专业工坊 Spoke</span>
            <span class="pill ok">双向同步主控台 · ${prog.done}/${prog.total} 子步骤 (${prog.pct}%)</span>
          </div>
          <h2 class="h1">${escapeHtml(studio.projectTitle)}</h2>
          <p class="muted" style="font-size:var(--t-sm)">${escapeHtml(studio.projectSub)}</p>
        </div>
        <div class="studio-hero-acts">
          <button type="button" class="btn btn-ghost sm" data-hub-topic="${studio.topicId}"><svg class="ic"><use href="#i-file"/></svg>查看 01 决策档案</button>
          <button type="button" class="btn btn-ghost sm" data-hub-jump="schedule"><svg class="ic"><use href="#i-calendar"/></svg>唯一日历</button>
          <button type="button" class="btn btn-primary sm" data-enter-space="hub" data-ripple><span class="btn-label"><svg class="ic"><use href="#i-home"/></svg>返回个人主控台</span></button>
        </div>
      </div>

      <div class="studio-stepper" style="--hue:${studio.hue}">
        ${studio.stages.map((st, idx) => {
          const sd = st.steps.filter((x) => x.done).length;
          return `
            <button type="button" class="st-step ${idx === studio.activeStageIdx ? 'is-active' : ''} ${st.done ? 'is-done' : ''}" data-studio-stage="${idx}">
              <div class="st-step-top"><span>STEP ${st.no}</span><span>${sd}/${st.steps.length}</span></div>
              <b>${escapeHtml(st.name)}</b>
              <small>${escapeHtml(st.status)}</small>
            </button>
          `;
        }).join('')}
      </div>

      <div class="studio-grid" style="--hue:${studio.hue}">
        <div class="block">
          <div class="block-head">
            <h3>${escapeHtml(curStage.no)} · ${escapeHtml(curStage.name)} · 子步骤清单</h3>
            <span class="pill ${curStage.done ? 'ok' : ''}">${escapeHtml(curStage.status)}</span>
          </div>
          <ul class="actions">
            ${curStage.steps.map((s) => `
              <li class="action ${s.done ? 'is-done' : ''}">
                <label class="check">
                  <input type="checkbox" data-studio-check="${s.id}" ${s.done ? 'checked' : ''} />
                  <span class="check-box"><svg class="ic"><use href="#i-check"/></svg></span>
                </label>
                <span class="action-text">${escapeHtml(s.text)}</span>
                <em class="ac">${s.mins} 分钟</em>
                <button type="button" class="push-sched-btn" data-studio-push="${s.id}" data-tip="推送到主控台唯一日历做 0 冲突排期">推入主控台日历</button>
              </li>
            `).join('')}
          </ul>
          <form class="pdet-add" id="studio-add-step" style="grid-template-columns:1fr 90px auto;margin-top:12px">
            <input class="input" id="st-step-text" placeholder="添加本环节子步骤…" autocomplete="off" />
            <input class="input" id="st-step-mins" type="number" value="45" min="10" step="5" />
            <button class="btn btn-ghost sm" type="submit" data-ripple>+ 添加</button>
          </form>
          <div class="studio-sync-note">
            <svg class="ic"><use href="#i-check"/></svg>
            <span>你在本工坊勾选子步骤或排期，进度与产出物会自动回流主控台的「目标规划」「唯一日历」与「周复盘」。</span>
          </div>
        </div>

        <div class="block">
          <div class="block-head"><h3>本阶段产出物（Artifacts）</h3><span class="pill">${curStage.artifacts.length}</span></div>
          <div class="studio-artifacts">
            ${curStage.artifacts.length
              ? curStage.artifacts.map((a) => `
                  <div class="art-card">
                    <span class="art-ic"><svg class="ic"><use href="${a.icon || '#i-file'}"/></svg></span>
                    <div class="art-info"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(a.meta)}</small></div>
                  </div>
                `).join('')
              : '<p class="muted" style="font-size:12.5px;padding:10px 0">暂无产出物，可在下方登记脚本、素材或代码链接。</p>'
            }
          </div>
          <form class="ev-form" id="studio-add-art" style="margin-top:12px">
            <input class="input" id="st-art-title" placeholder="登记新产出物（脚本 / 动画帧 / PR 链接）…" autocomplete="off" />
            <button class="btn btn-ghost sm" type="submit" data-ripple>+ 登记</button>
          </form>
        </div>
      </div>
    `;
    syncCopilotContext();
  }

  function bindStudio() {
    document.addEventListener('click', (e) => {
      const enterBtn = e.target.closest('[data-enter-space]');
      if (enterBtn) {
        e.preventDefault();
        switchWorkspace(enterBtn.dataset.enterSpace);
        return;
      }

      const hubJump = e.target.closest('[data-hub-jump]');
      if (hubJump) {
        switchWorkspace('hub', hubJump.dataset.hubJump);
        return;
      }

      const hubTopic = e.target.closest('[data-hub-topic]');
      if (hubTopic) {
        store.activeTopicId = hubTopic.dataset.hubTopic;
        store.activeCanvasTab = 2; // jump directly to 立项档案
        switchWorkspace('hub', 'explore');
        return;
      }

      const stageBtn = e.target.closest('[data-studio-stage]');
      if (stageBtn) {
        const st = store.studios[store.activeSpace];
        if (st) {
          st.activeStageIdx = Number(stageBtn.dataset.studioStage);
          renderStudio();
        }
        return;
      }

      const pushBtn = e.target.closest('[data-studio-push]');
      if (pushBtn) {
        const studio = store.studios[store.activeSpace];
        const stage = studio?.stages[studio.activeStageIdx];
        const step = stage?.steps.find((x) => x.id === pushBtn.dataset.studioPush);
        if (!step) return;
        const id = 'st-' + Date.now();
        store.backlog.unshift({
          id,
          title: `[${studio.name}] ${step.text}`,
          mins: step.mins,
          meta: `${step.mins} 分钟 · 来自 ${studio.name} · ${stage.name}`,
          hue: studio.hue,
          suggest: { day: 4, start: 16, dur: Math.max(0.65, step.mins / 60), reason: '周五下午空闲窗口' },
        });
        store.tasks.unshift({
          id: 'tk-' + id,
          title: step.text,
          goal: `${studio.name} · ${stage.name}`,
          studioId: studio.id,
          status: 'todo', prio: 'mid', dur: `${step.mins}m`, progress: 0, hue: studio.hue,
          tags: [studio.name], due: '本周', repeat: '', cron: '',
          ac: `完成 ${studio.name}「${stage.name}」子步骤并登记产出物`,
          evidence: [],
        });
        LoopBridge.post('/api/v1/studios/' + encodeURIComponent(studio.id) + '/push-task', { stageName: stage.name, stepText: step.text, mins: step.mins, goalId: studio.goalId || null }).then((r) => { if (r && r.id) LoopBridge.bindId(id, r.id); });
        updateScheduleBadge();
        updateExecStats();
        M().toast(`已推入主控台唯一日历待排期队列（0 冲突统一排布）`, {
          type: 'ok',
          actionLabel: '去唯一日历',
          onAction: () => switchWorkspace('hub', 'schedule'),
        });
      }
    });

    document.getElementById('studio-root')?.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-studio-check]');
      if (!cb) return;
      const studio = store.studios[store.activeSpace];
      const stage = studio?.stages[studio.activeStageIdx];
      const step = stage?.steps.find((x) => x.id === cb.dataset.studioCheck);
      if (!step) return;
      step.done = cb.checked;
      stage.done = stage.steps.every((x) => x.done);
      stage.status = stage.done ? '已完成' : '进行中';
      if (cb.checked) M().burstAt(cb.closest('.check'), 'var(--ok)');

      // Bidirectional sync back to Hub Goal progress!
      const prog = calcStudioProgress(studio);
      const goal = store.goals.find((g) => g.id === studio.goalId);
      if (goal) {
        goal.baseDone = prog.done;
        goal.totalActions = prog.total;
      }
      syncHomeRings();
      LoopBridge.put('/api/v1/studios/' + encodeURIComponent(studio.id), { stages: studio.stages, activeStageIdx: studio.activeStageIdx, goalId: studio.goalId || null });
      renderStudio();
      M().toast(`已完成并同步回个人主控台（总进度 ${prog.pct}%）`, { type: 'ok', duration: 2200 });
    });

    document.getElementById('studio-root')?.addEventListener('submit', (e) => {
      const studio = store.studios[store.activeSpace];
      const stage = studio?.stages[studio.activeStageIdx];
      if (!stage) return;
      if (e.target.id === 'studio-add-step') {
        e.preventDefault();
        const t = document.getElementById('st-step-text')?.value.trim();
        const m = Number(document.getElementById('st-step-mins')?.value) || 45;
        if (!t) return;
        stage.steps.push({ id: 'stp-' + Date.now(), text: t, mins: m, done: false });
        stage.done = false;
        stage.status = '进行中';
        renderStudio();
      } else if (e.target.id === 'studio-add-art') {
        e.preventDefault();
        const t = document.getElementById('st-art-title')?.value.trim();
        if (!t) return;
        stage.artifacts.unshift({ icon: '#i-file', title: t, meta: '刚刚登记 · 已同步主控台证据' });
        renderStudio();
        M().toast('产出物已登记并回流主控台档案', { type: 'ok', duration: 2200 });
      }
    });
  }

  function enterPageHooks(route, pageEl) {
    M().syncAllIndicators(pageEl);
    M().initOdos(pageEl);

    if (route === 'home') { syncHomeRings(); renderHomeToday(); renderFocusTimerBar(); }
    if (route === 'explore') renderExplore();
    if (route === 'plan') renderPlan();
    if (route === 'schedule') renderSchedule();
    if (route === 'execute') { renderTasks(); updateExecStats(); }
    if (route === 'review') { renderHeatmap(); renderReview(); }
    if (route === 'memory') { renderMemories(); updateMemoryCount(); }
    if (route === 'studio') renderStudio();
    if (route === 'motion') renderLabTimeStrip();
    syncCopilotContext();
  }

  function navigate(rawRoute, pushHash = true) {
    let route = rawRoute;
    // Backward compatibility: #research opens unified #explore on Tab 2 (方案对比)!
    if (route === 'research') {
      route = 'explore';
      store.activeCanvasTab = 1;
    }
    if (!ROUTES.includes(route)) route = 'home';

    if (route !== 'studio' && store.activeSpace !== 'hub') {
      store.activeSpace = 'hub';
      document.getElementById('hub-nav').hidden = false;
      document.getElementById('studio-nav').hidden = true;
      document.getElementById('side-loop').hidden = false;
      document.getElementById('ws-cur-av').textContent = 'F';
      document.getElementById('ws-cur-av').className = 'ws-avatar';
      document.getElementById('ws-cur-name').textContent = '个人主控台';
      document.getElementById('ws-cur-sub').textContent = 'Hub · 统筹全局与唯一日历';
    }

    if (route === currentRoute || routeTransitioning) {
      if (route === 'explore') renderExplore();
      if (route === 'studio') renderStudio();
      return;
    }

    const nextPage = document.querySelector(`.page[data-page="${route}"]`);
    if (!nextPage) return;

    const prevPage = currentRoute ? document.querySelector(`.page[data-page="${currentRoute}"]`) : null;
    currentRoute = route;
    document.body.dataset.route = route;
    M().applyMotionSettings();

    if (pushHash && route !== 'studio' && location.hash !== `#${route}`) {
      history.replaceState(null, '', `#${route}`);
    }

    if (route !== 'studio') {
      document.querySelectorAll('#hub-nav .nav-item').forEach((item) => {
        item.classList.toggle('is-active', item.dataset.routeLink === route);
      });
      syncNavInk();
      updateCrumb(nextPage.dataset.title || '今日', nextPage.dataset.sub || '', nextPage.dataset.hue || 'var(--accent)');
    }
    M().closeAllDropdowns();

    const showNext = () => {
      nextPage.hidden = false;
      nextPage.classList.remove('is-leaving', 'is-entering');
      nextPage.querySelectorAll('[data-reveal]').forEach((el, idx) => el.style.setProperty('--ri', idx));
      void nextPage.offsetWidth;
      nextPage.classList.add('is-entering');
      if (viewEl) viewEl.scrollTo({ top: 0, behavior: 'instant' });
      requestAnimationFrame(() => enterPageHooks(route, nextPage));
      routeTransitioning = false;
    };

    if (prevPage && !prevPage.hidden && M().mult() > 0) {
      routeTransitioning = true;
      prevPage.classList.remove('is-entering');
      prevPage.classList.add('is-leaving');
      setTimeout(() => {
        prevPage.hidden = true;
        prevPage.classList.remove('is-leaving');
        showNext();
      }, Math.max(80, M().dur(230)));
    } else {
      document.querySelectorAll('.page').forEach((p) => {
        if (p !== nextPage) {
          p.hidden = true;
          p.classList.remove('is-entering', 'is-leaving');
        }
      });
      showNext();
    }
  }

  /* =========================================================
     2. 顶层闪念流星弹幕 + 快收集 + Cron 表达式引擎
     ========================================================= */
  function describeCron(expr) {
    const parts = String(expr || '').trim().split(/\s+/);
    if (parts.length !== 5) return { valid: false, text: '需为标准 5 位表达式：分 时 日 月 周' };
    const [min, hr, dom, mon, dow] = parts;
    const okField = /^(\*|\d+(-\d+)?(,\d+(-\d+)?)*)(\/\d+)?$/;
    if (!parts.every((p) => okField.test(p))) return { valid: false, text: 'Cron 格式有误，例：0 21 * * 1,2,3' };
    const timeStr = hr === '*' ? '每小时' : `${String(hr).padStart(2, '0')}:${String(min === '*' ? '00' : min).padStart(2, '0')}`;
    if (dom === '*' && mon === '*' && dow === '*') return { valid: true, text: `每天 ${timeStr} 执行`, short: '每天' };
    if (dom === '*' && mon === '*' && dow === '1-5') return { valid: true, text: `每个工作日（周一至五）${timeStr}`, short: '工作日' };
    if (dom === '*' && mon === '*' && dow !== '*') {
      const days = dow.split(',').map((d) => DOW_MAP[d] || d).join('、');
      return { valid: true, text: `每周${days} ${timeStr} 执行`, short: `每周${days}` };
    }
    if (dom !== '*' && dow === '*') return { valid: true, text: `每月 ${dom.replace(/,/g, '、')} 日 ${timeStr} 执行`, short: `每月 ${dom} 日` };
    return { valid: true, text: `按周期规则 (${expr}) 执行`, short: 'Cron' };
  }

  function buildCronFromControls() {
    const mode = document.getElementById('qc-repeat')?.value || 'none';
    const panel = document.getElementById('qc-cron-panel');
    const weekRow = document.getElementById('qc-cron-week-row');
    const monthRow = document.getElementById('qc-cron-month-row');
    const exprInp = document.getElementById('qc-cron-expr');
    if (!panel || !exprInp) return;

    if (mode === 'none') { panel.hidden = true; store.qcCron = ''; return; }
    panel.hidden = false;
    if (weekRow) weekRow.hidden = mode !== 'weekly';
    if (monthRow) monthRow.hidden = mode !== 'monthly';

    const slotVal = document.getElementById('qc-slot')?.value || '21:00';
    let hh = '21'; let mm = '0';
    if (slotVal !== 'none' && slotVal.includes(':')) {
      const [h, m] = slotVal.split(':');
      hh = String(Number(h)); mm = String(Number(m));
    }
    if (mode === 'daily') exprInp.value = `${mm} ${hh} * * *`;
    else if (mode === 'weekday') exprInp.value = `${mm} ${hh} * * 1-5`;
    else if (mode === 'weekly') {
      const dows = Array.from(document.querySelectorAll('#qc-dow-pills .qc-dow.is-on')).map((b) => b.dataset.dow);
      exprInp.value = `${mm} ${hh} * * ${dows.length ? dows.join(',') : '1'}`;
    } else if (mode === 'monthly') {
      const doms = Array.from(document.querySelectorAll('#qc-dom-pills .qc-dow.is-on')).map((b) => b.dataset.dom);
      exprInp.value = `${mm} ${hh} ${doms.length ? doms.join(',') : '1'} * *`;
    }
    validateAndPreviewCron();
  }

  function validateAndPreviewCron() {
    const exprInp = document.getElementById('qc-cron-expr');
    const humanEl = document.getElementById('qc-cron-human');
    if (!exprInp || !humanEl) return;
    const info = describeCron(exprInp.value);
    humanEl.textContent = info.text;
    humanEl.classList.toggle('is-bad', !info.valid);
    store.qcCron = info.valid ? exprInp.value.trim() : '';
  }

  // 弹幕分批巡游：2 条泳道 × 4 条/泳道，保证同泳道相邻弹幕有足够间距不重叠
  const DM_BATCH = 8;
  const DM_DUR = 36;
  const DM_SWITCH = 18;
  let dmPage = 0;
  let dmTimer = null;

  function renderDanmaku(freshId = null) {
    const host = document.getElementById('danmaku-layer');
    if (!host) return;
    if (dmTimer) { clearTimeout(dmTimer); dmTimer = null; }
    if (store.flashes.length === 0) { host.innerHTML = ''; return; }
    const LANES = 2;
    const laneGap = parseFloat(getComputedStyle(host).getPropertyValue('--danmaku-lane-gap')) || 34;
    const pageCount = Math.max(Math.ceil(store.flashes.length / DM_BATCH), 1);
    if (dmPage >= pageCount) dmPage = 0;
    // 新建/恢复的闪念切到它所在的批次，保证立刻可见
    if (freshId) {
      const fi = store.flashes.findIndex((f) => f.id === freshId);
      if (fi >= 0) dmPage = Math.floor(fi / DM_BATCH);
    }
    const batch = store.flashes.slice(dmPage * DM_BATCH, (dmPage + 1) * DM_BATCH);
    const perLane = Math.max(Math.ceil(batch.length / LANES), 1);
    host.innerHTML = batch.map((fl, idx) => {
      const lane = idx % LANES;
      const laneIdx = Math.floor(idx / LANES);
      // 同泳道内按动画周期均匀铺开，第二泳道错开半个相位
      const phase = (laneIdx + (lane ? 0.5 : 0)) / perLane;
      const delaySec = fl.id === freshId ? -0.4 : -(phase * DM_DUR + 0.6);
      const laneTop = 4 + lane * laneGap;
      const tagList = fl.tags && fl.tags.length ? fl.tags : ['闪念'];
      const hue = fl.hue || 'var(--c-explore)';
      const tags = tagList.map((tag, i) => `<span class="tag-chip dm-tag-chip" style="--hue:${hue};--i:${i}">#${escapeHtml(tag)}</span>`).join('');
      return `
        <div class="dm-comet" data-dm-id="${fl.id}" style="--lane-top:${laneTop}px;--dm-dur:${DM_DUR}s;--dm-delay:${delaySec.toFixed(1)}s;--hue:${hue}" role="button" tabindex="0">
          <span class="dm-dot"></span>
          <span class="dm-tags">${tags}</span>
          <span class="dm-text">${escapeHtml(fl.text)}</span>
          <span class="dm-cta">去探索 →</span>
          <button type="button" class="dm-close" data-dm-dismiss="${fl.id}" aria-label="忽略此闪念">×</button>
        </div>
      `;
    }).join('');
    // 多批次时定时轮换，让闪念池中的每条都能循环露出
    if (pageCount > 1) {
      dmTimer = setTimeout(() => {
        dmPage = (dmPage + 1) % Math.max(Math.ceil(store.flashes.length / DM_BATCH), 1);
        renderDanmaku();
      }, DM_SWITCH * 1000);
    }
  }

  function promoteFlashToExplore(flashId) {
    const idx = store.flashes.findIndex((f) => f.id === flashId);
    if (idx === -1) return;
    const [fl] = store.flashes.splice(idx, 1);
    createNewExploreTopic(fl.text);
    LoopBridge.post('/api/v1/flashes/' + encodeURIComponent(LoopBridge.resolveId(fl.id)) + '/promote');
    renderDanmaku();
    switchWorkspace('hub', 'explore');
  }

  function findTodayConflicts(startHour, durHours) {
    const endHour = startHour + durHours;
    return store.calEvents
      .filter((ev) => ev.day === 2)
      .filter((ev) => startHour < ev.start + ev.dur && endHour > ev.start)
      .map((ev) => ({ ev, overlapMins: Math.round((Math.min(endHour, ev.start + ev.dur) - Math.max(startHour, ev.start)) * 60) }));
  }

  function evaluateQcConflict() {
    const box = document.getElementById('qc-conflict');
    const slotVal = document.getElementById('qc-slot')?.value || 'none';
    const durHrs = (Number(document.getElementById('qc-dur')?.value) || 50) / 60;
    if (!box) return;
    box.className = 'qc-conflict';
    if (slotVal === 'none') {
      box.classList.add('is-info');
      box.innerHTML = '<div class="qc-conflict-head"><svg class="ic"><use href="#i-calendar"/></svg>暂不排入今日日程 · 保存后进入「03 唯一时间安排」待排期</div>';
      return;
    }
    const startH = parseHourStr(slotVal);
    const endStr = formatHour(startH + durHrs);
    const conflicts = findTodayConflicts(startH, durHrs);
    if (conflicts.length === 0) {
      box.classList.add('is-ok');
      box.innerHTML = `<div class="qc-conflict-head"><svg class="ic"><use href="#i-check"/></svg>今日 ${slotVal}–${endStr} 空闲 · 0 冲突，保存后直接写入今日日程</div>`;
    } else {
      const c = conflicts[0];
      const freeSlots = [13, 15.5, 16, 21, 22].filter((st) => st + durHrs <= 23.25 && findTodayConflicts(st, durHrs).length === 0).slice(0, 3);
      box.classList.add('is-warn');
      box.innerHTML = `
        <div class="qc-conflict-head"><svg class="ic"><use href="#i-alert"/></svg>与今日「${escapeHtml(c.ev.title)} ${formatHour(c.ev.start)}–${formatHour(c.ev.start + c.ev.dur)}」冲突（重叠 ${c.overlapMins} 分钟）</div>
        <div class="qc-alt-slots">
          <small>AI 推荐无冲突时段：</small>
          ${freeSlots.map((st) => `<button type="button" class="qc-alt-btn" data-pick-slot="${formatHour(st)}">改到 ${formatHour(st)}–${formatHour(st + durHrs)}</button>`).join('')}
          <button type="button" class="qc-alt-btn" data-pick-slot="none">仅进待排期</button>
        </div>
      `;
    }
  }

  function openQuickCaptureModal(mode = 'flash') {
    store.qcMode = mode;
    const seg = document.querySelector('[data-seg="qc-mode"]');
    if (seg) seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.val === mode));
    ['qc-due', 'qc-dur', 'qc-slot', 'qc-repeat', 'qc-closure'].forEach((id) => syncTimeField(id, false));
    syncQcModeUI();
    evaluateQcConflict();
    M().openQuickCapture('#qc-title');
  }

  function syncQcModeUI() {
    const isFlash = store.qcMode === 'flash';
    document.getElementById('qc-task-fields').hidden = isFlash;
    document.getElementById('qc-to-explore').hidden = !isFlash;
    document.getElementById('qc-title').placeholder = isFlash ? '记下闪现的灵感、待查 GitHub 或想法碎片…' : '输入临时任务标题，例如：回复 MCP SDK 维护者 PR 评论…';
    document.querySelector('#qc-submit .btn-label').textContent = isFlash ? '发射到弹幕' : '创建任务';
    document.getElementById('qc-foot-hint').textContent = isFlash ? '存入闪念池并在首页顶层流星弹幕循环展示' : '保存后同步到唯一日历与执行跟踪';
  }

  function bindQuickCaptureAndDanmaku() {
    document.getElementById('danmaku-layer')?.addEventListener('click', (e) => {
      const dis = e.target.closest('[data-dm-dismiss]');
      if (dis) {
        e.stopPropagation();
        const idx = store.flashes.findIndex((f) => f.id === dis.dataset.dmDismiss);
        if (idx !== -1) {
          const [rem] = store.flashes.splice(idx, 1);
          renderDanmaku();
          LoopBridge.post('/api/v1/flashes/' + encodeURIComponent(LoopBridge.resolveId(rem.id)) + '/dismiss', { dismissed: true });
          if (currentRoute === 'explore') renderExplore();
          M().toast(`已收起闪念「${rem.text.slice(0, 14)}…」`, { type: 'info', actionLabel: '恢复', onAction: () => { store.flashes.splice(idx, 0, rem); renderDanmaku(rem.id); } });
        }
        return;
      }
      const comet = e.target.closest('.dm-comet[data-dm-id]');
      if (comet) promoteFlashToExplore(comet.dataset.dmId);
    });

    const form = document.getElementById('qc-form');
    if (!form) return;
    form.addEventListener('seg:change', (e) => { if (e.detail.name === 'qc-mode') { store.qcMode = e.detail.value; syncQcModeUI(); } });
    document.getElementById('qc-slot')?.addEventListener('change', () => { evaluateQcConflict(); buildCronFromControls(); });
    document.getElementById('qc-dur')?.addEventListener('change', evaluateQcConflict);
    document.getElementById('qc-repeat')?.addEventListener('change', buildCronFromControls);
    document.getElementById('qc-dow-pills')?.addEventListener('click', (e) => {
      const p = e.target.closest('.qc-dow'); if (!p) return;
      p.classList.toggle('is-on');
      if (!document.querySelector('#qc-dow-pills .qc-dow.is-on')) p.classList.add('is-on');
      buildCronFromControls();
    });
    document.getElementById('qc-dom-pills')?.addEventListener('click', (e) => {
      const p = e.target.closest('.qc-dow'); if (!p) return;
      p.classList.toggle('is-on');
      if (!document.querySelector('#qc-dom-pills .qc-dow.is-on')) p.classList.add('is-on');
      buildCronFromControls();
    });
    document.getElementById('qc-cron-expr')?.addEventListener('input', () => {
      const sel = document.getElementById('qc-repeat');
      if (sel && sel.value !== 'custom') { sel.value = 'custom'; syncTimeField('qc-repeat', true); }
      validateAndPreviewCron();
    });
    document.getElementById('qc-conflict')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-slot]'); if (!btn) return;
      const sel = document.getElementById('qc-slot');
      const val = btn.dataset.pickSlot;
      if (!Array.from(sel.options).some((o) => o.value === val)) {
        const opt = document.createElement('option'); opt.value = val; opt.textContent = `今日 ${val}（AI 无冲突）`; sel.appendChild(opt);
      }
      sel.value = val; syncTimeField('qc-slot', true); evaluateQcConflict(); buildCronFromControls();
    });
    const tagsHost = document.getElementById('qc-tags');
    const qcSuggestions = document.getElementById('qc-tag-suggestions');
    const qcTagHueMap = {
      '加急': 'var(--accent)', '开源': 'var(--c-explore)', '科普': 'var(--c-research)',
      '阅读': 'var(--c-plan)', '杂事': 'var(--ink-3)'
    };
    const qcCustomHues = ['var(--c-explore)', 'var(--c-research)', 'var(--c-schedule)', 'var(--accent)', 'var(--c-plan)'];
    let qcCustomHueIdx = 0;
    const qcHasTag = (label) => !!tagsHost && Array.from(tagsHost.querySelectorAll('[data-qc-tag]')).some((el) => el.dataset.qcTag === label);
    const syncQcTagSuggestions = () => {
      qcSuggestions?.querySelectorAll('[data-add-qc-tag]').forEach((btn) => {
        const used = qcHasTag(btn.dataset.addQcTag);
        btn.disabled = used;
        btn.classList.toggle('is-used', used);
      });
    };
    const addQcTag = (label, hue) => {
      if (!tagsHost) return;
      const clean = String(label || '').trim().replace(/^#/, '');
      if (!clean || qcHasTag(clean)) return;
      const chip = M().addTagChip(tagsHost, { label: clean, hue: hue || qcCustomHues[qcCustomHueIdx++ % qcCustomHues.length] });
      if (chip) { chip.dataset.qcTag = clean; chip.classList.add('is-picked'); }
      syncQcTagSuggestions();
    };
    syncQcTagSuggestions();
    tagsHost?.addEventListener('click', (e) => {
      const del = e.target.closest('[data-tag-del]');
      if (del) { M().removeTagChip(del.closest('.tag-chip'), syncQcTagSuggestions); return; }
    });
    qcSuggestions?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add-qc-tag]');
      if (!btn || btn.disabled) return;
      addQcTag(btn.dataset.addQcTag, qcTagHueMap[btn.dataset.addQcTag]);
    });
    const qcTagInput = document.getElementById('qc-tag-custom');
    qcTagInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        const raw = e.target.value.trim().replace(/^#/, '');
        if (raw) addQcTag(raw);
        e.target.value = '';
      }
    });
    qcTagInput?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); }
    });
    form.querySelector('[data-action="toggle-qc-notes"]')?.addEventListener('click', () => {
      const ta = document.getElementById('qc-notes'); ta.hidden = !ta.hidden; if (!ta.hidden) ta.focus();
    });
    document.getElementById('qc-to-explore')?.addEventListener('click', () => {
      const title = document.getElementById('qc-title')?.value.trim();
      if (!title) { M().fieldError(form.querySelector('[data-field="qc-title"]'), '先写下想法再进入探索'); return; }
      document.getElementById('qc-title').value = '';
      M().closeQuickCapture();
      createNewExploreTopic(title);
      switchWorkspace('hub', 'explore');
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (document.activeElement?.id === 'qc-tag-custom' && e.submitter?.id !== 'qc-submit') return;
      const titleInput = document.getElementById('qc-title');
      const title = titleInput.value.trim();
      if (!title) { M().fieldError(form.querySelector('[data-field="qc-title"]'), '先写一句话标题，再保存'); return; }
      const tags = Array.from(form.querySelectorAll('[data-qc-tag].is-picked')).map((el) => el.dataset.qcTag);
      const notes = document.getElementById('qc-notes')?.value.trim() || '';
      const submitBtn = document.getElementById('qc-submit');

      if (store.qcMode === 'flash') {
        M().btnSuccess(submitBtn, {
          loadingMs: 200, holdMs: 480,
          onDone: () => {
            const newId = 'fl-' + Date.now();
            const hues = ['var(--c-explore)', 'var(--c-research)', 'var(--c-schedule)', 'var(--c-memory)'];
            store.flashes.unshift({ id: newId, text: title, tags, hue: hues[store.flashes.length % hues.length], time: '刚刚' });
            LoopBridge.post('/api/v1/flashes', { text: title, tags }).then((r) => { if (r && r.id) LoopBridge.bindId(newId, r.id); });
            titleInput.value = '';
            M().closeQuickCapture();
            renderDanmaku(newId);
            if (currentRoute === 'explore') renderExplore();
            M().toast(`闪念已加入首页流星弹幕：「${title.slice(0, 16)}」`, { type: 'ok', actionLabel: '立即探索', onAction: () => promoteFlashToExplore(newId) });
          },
        });
        return;
      }

      const dueShort = (document.getElementById('qc-due')?.value || '2026-12-16').slice(5).replace('-', '.');
      const durMins = Number(document.getElementById('qc-dur')?.value) || 50;
      const slotVal = document.getElementById('qc-slot')?.value || 'none';
      const repeatVal = document.getElementById('qc-repeat')?.value || 'none';
      const closureType = document.getElementById('qc-closure')?.value || 'check';
      const cronExpr = repeatVal !== 'none' ? (document.getElementById('qc-cron-expr')?.value.trim() || '') : '';
      const cronInfo = cronExpr ? describeCron(cronExpr) : null;
      if (repeatVal !== 'none' && (!cronInfo || !cronInfo.valid)) { M().toast('Cron 表达式格式有误', { type: 'err' }); return; }

      M().btnSuccess(submitBtn, {
        loadingMs: 240, holdMs: 520,
        onDone: () => {
          const id = 'tk-' + Date.now();
          store.tasks.unshift({
            id, title, goal: tags.length ? `临时任务 · #${tags.join(' #')}` : '临时任务', goalId: null, msId: null, topicId: null, studioId: null,
            isToday: slotVal !== 'none' || dueShort === '12.16', aiRank: null, spentSecs: 0, closureType, closureProof: null,
            status: 'todo', prio: tags.includes('加急') ? 'high' : 'mid', dur: `${durMins}m`, progress: 0, hue: 'var(--c-execute)',
            tags, due: dueShort, repeat: cronInfo ? cronInfo.short : '', cron: cronExpr,
            ac: notes || `截止 ${dueShort}${cronExpr ? ` · ${cronInfo.text} (${cronExpr})` : ''}`,
            evidence: notes ? [{ text: `备注：${notes}`, time: '刚刚' }] : [],
          });
          LoopBridge.post('/api/v1/loop/quick-task', { title, tags, notes, dueDate: dueShort, durMins, slotVal, cronExpr, repeatLabel: cronInfo ? cronInfo.short : '', closureType }).then((r) => { if (r && r.task && r.task.id) LoopBridge.bindId(id, r.task.id); });
          if (slotVal !== 'none') {
            store.calEvents.push({ id: 'qc-' + id, taskId: id, day: 2, start: parseHourStr(slotVal), dur: Math.max(0.5, durMins / 60), title, sub: `今日快排 · ${durMins}m`, hue: 'var(--c-execute)', ai: true });
            const tl = document.querySelector('.timeline');
            if (tl) {
              const li = document.createElement('li'); li.className = 'tl-item next'; li.style.setProperty('--hue', 'var(--c-execute)');
              li.innerHTML = `<time>${slotVal}</time><div><b>${escapeHtml(title)}</b><small>快速任务 · ${durMins}m</small></div>`;
              const beforeNode = Array.from(tl.children).find((node) => { const t = node.querySelector('time')?.textContent.trim(); return t && t > slotVal; });
              if (beforeNode) tl.insertBefore(li, beforeNode); else tl.appendChild(li);
            }
          } else {
            store.backlog.unshift({ id: 'bl-' + id, taskId: id, title, mins: durMins, meta: `${durMins} 分钟 · 截止 ${dueShort}`, hue: 'var(--c-execute)', suggest: { day: 3, start: 16, dur: Math.max(0.65, durMins / 60), reason: '明日下午空闲' } });
          }
          titleInput.value = '';
          M().closeQuickCapture();
          updateExecStats(); updateScheduleBadge(); renderHomeToday();
          if (currentRoute === 'execute') renderTasks(true);
          if (currentRoute === 'schedule') renderSchedule();
          M().toast(slotVal !== 'none' ? `已创建「${title}」并排入今日 ${slotVal}` : `已创建「${title}」并进入待排期`, { type: 'ok' });
        },
      });
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-promote-flash]');
      if (btn) promoteFlashToExplore(btn.dataset.promoteFlash);
    });
  }

  /* =========================================================
     3. 01 探索与设计（合体：多模态截图/GitHub + 边聊边改方案 + 立项档案）
     ========================================================= */
  const detailLayer = document.getElementById('detail-layer');
  const detailEl = document.getElementById('detail');
  let activeOptionEl = null;
  let activeOptionKey = 'B';

  function computeOptionScore(opt, weights, pinnedCount = 0) {
    const wE = weights.effort || 3; const wU = weights.ux || 4; const wR = weights.risk || 3;
    const raw = ((100 - opt.effort) * wE + opt.ux * wU + (100 - opt.risk) * wR) / (wE + wU + wR);
    const pinBonus = opt.key === 'B' || opt.key === 'D' ? Math.min(3.5, pinnedCount * 1.1) : 0;
    return Number(Math.min(9.9, Math.max(4.0, (raw + pinBonus) / 9.2)).toFixed(1));
  }

  /* ===== 探索与设计主流程：真实会话 + 推荐 + SSE 流式 ===== */
  function normalizeBackendTopic(d) {
    if (!d || !d.id) return null;
    return {
      id: d.id, sessionId: d.sessionId || '', title: d.title || '新探索课题',
      sub: d.sub || '刚刚 · 探索中', status: d.status || 'exploring',
      clarity: typeof d.clarity === 'number' ? d.clarity : 20, step: d.step || 0,
      studioId: d.studioId || null, goalId: d.goalId || null, demoKind: 'idea',
      intent: d.intent || { goal: d.title || '', constraints: [], real: '', memories: [] },
      messages: Array.isArray(d.messages) ? d.messages : [],
      research: d.research || { weights: { effort: 3, ux: 4, risk: 3 }, sources: [], options: [] },
      archive: d.archive || null, planStale: !!d.planStale, pinned: !!d.pinned,
    };
  }

  function openTopicSuggestions() {
    const tempId = 'tp-sug-' + Date.now();
    const pending = {
      id: tempId, sessionId: '', title: '新建探索课题', sub: '刚刚 · 等待选择方向',
      status: 'exploring', clarity: 12, step: 0, studioId: null, goalId: null, demoKind: 'idea',
      intent: { initial: '', goal: '等待选择探索方向', constraints: [], real: '', memories: [] },
      messages: [{ role: 'ai', html: '<p>新课题已就绪。我结合了你<b>当前的闪念与待办</b>，挑出概率最高的 3 件事作为推荐；点一条，或直接在下方输入框敲回车开始。</p><div class="choice-row" id="sug-row"><div class="typing"><i></i><i></i><i></i></div></div>' }],
      research: { weights: { effort: 3, ux: 4, risk: 3 }, sources: [], options: [] }, archive: null,
    };
    store.topics.unshift(pending);
    store.activeTopicId = tempId;
    store.activeCanvasTab = 0;
    renderExplore();
    LoopBridge.call('GET', '/api/v1/explore/suggestions').then((d) => {
      const list = (d && d.suggestions) || [];
      window.__LOOP_SUGGESTIONS__ = list;
      const row = document.getElementById('sug-row');
      if (!row) return;
      if (!list.length) { row.innerHTML = '<small>暂无推荐，直接在输入框开始即可。</small>'; return; }
      row.innerHTML = list.map((s, i) =>
        `<button class="choice" data-reply="sug-${i}"><b>${escapeHtml(s.title.slice(0, 30))}</b><small> · ${Math.round(s.probability * 100)}% · ${escapeHtml(s.source)}：${escapeHtml(s.reason.slice(0, 24))}</small></button>`
      ).join('');
    });
  }

  function startExploreSession(initialText) {
    const text = (initialText || '').trim();
    const title = text ? text.slice(0, 22) : '新探索课题';
    const tempId = 'tp-' + Date.now();
    const temp = normalizeBackendTopic({
      id: tempId, title, sub: '刚刚 · 正在创建会话', status: 'exploring', clarity: 16,
      intent: { initial: text, goal: title, constraints: [], real: '', memories: [] },
      messages: [], research: { weights: { effort: 3, ux: 4, risk: 3 }, sources: [], options: [] },
    });
    store.topics = store.topics.filter((t) => t.id !== 'tp-sug-' && !String(t.id).startsWith('tp-sug-'));
    store.topics.unshift(temp);
    store.activeTopicId = tempId;
    store.activeCanvasTab = 0;
    renderExplore();
    // 创建真实会话（createExploreTopicRecord 会写 ai_sessions + explore_topics + 首条欢迎消息）
    LoopBridge.post('/api/v1/explore/topics', { title }).then((d) => {
      const real = normalizeBackendTopic(d);
      if (!real) return;
      const idx = store.topics.findIndex((t) => t.id === tempId);
      if (idx >= 0) store.topics[idx] = real; else store.topics.unshift(real);
      store.activeTopicId = real.id;
      renderExplore();
      // 加载 skill 后以 SSE 流式开始第一轮探讨
      if (text) sendExploreMessage(text);
    });
  }

  function sendExploreMessageLive(topic, text) {
    ensureIntentState(topic);
    topic.messages.push({ role: 'user', html: escapeHtml(text) });
    renderExplore();
    const scroll = document.getElementById('chat-scroll');
    const typing = document.createElement('div');
    typing.className = 'msg ai';
    typing.innerHTML = '<span class="ai-av"><svg class="ic"><use href="#i-sparkle"/></svg></span><div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>';
    scroll?.appendChild(typing);
    const bubble = typing.querySelector('.bubble');
    let acc = '', toolHtml = '', intentReady = null, sawToken = false;
    const paint = () => {
      if (!bubble) return;
      bubble.innerHTML = toolHtml + `<p>${escapeHtml(acc).replace(/\n/g, '<br/>')}</p>${sawToken ? '' : '<span class="typing"><i></i><i></i><i></i></span>'}`;
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    };
    return LoopBridge.stream(
      '/api/v1/explore/topics/' + encodeURIComponent(LoopBridge.resolveId(topic.id)) + '/chat/stream',
      { content: text },
      (ev, data) => {
        if (ev === 'meta') {
          toolHtml += `<div class="tool-run-card"><div class="tool-step">已加载 Skill：${escapeHtml(data.skillName || 'idea-discovery-mentor')}</div></div>`;
          paint();
        } else if (ev === 'token') {
          sawToken = true;
          acc += String(data.delta || '');
          paint();
        } else if (ev === 'tool') {
          toolHtml += `<div class="tool-run-card"><div class="tool-step">调用工具 ${escapeHtml(data.name || '')}…</div></div>`;
          paint();
        } else if (ev === 'tool_result') {
          const items = Array.isArray(data.items) ? data.items : [];
          toolHtml += `<div class="tool-run-card">${items.slice(0, 5).map((it) => `<div class="tool-step">${escapeHtml(String(it.title || '').slice(0, 80))}${it.url ? ` · <a href="${escapeHtml(it.url)}" target="_blank" rel="noopener">来源</a>` : ''}</div>`).join('')}</div>`;
          if (items.length) {
            toolHtml += `<div class="choice-row"><button class="choice" data-action="save-explore-material" data-title="${escapeHtml(String(items[0].title || '探索参考').slice(0, 40))}">保存到素材库</button></div>`;
          }
          paint();
        } else if (ev === 'intent') {
          topic.clarity = Math.round((Number(data.confidence) || 0) * 100);
          if (data.ready) intentReady = data;
        } else if (ev === 'done' && data.topic) {
          const fresh = normalizeBackendTopic(data.topic);
          if (fresh) {
            const i = store.topics.findIndex((t) => t.id === topic.id);
            if (i >= 0) store.topics[i] = fresh;
          }
        }
      }
    ).then((ok) => {
      typing.remove();
      if (!sawToken || !ok) {
        // 后端流失败：保留用户消息，给出可继续的提示，界面不崩
        topic.messages.push({ role: 'ai', html: '<p>连接探索服务失败，请稍后再试或直接继续输入。</p>' });
        renderExplore();
        return;
      }
      const cur = getActiveTopic();
      const target = cur && cur.id === topic.id ? cur : topic;
      if (toolHtml) target.messages.push({ role: 'ai', html: toolHtml });
      target.messages.push({ role: 'ai', html: `<p>${escapeHtml(acc).replace(/\n/g, '<br/>')}</p>` });
      renderExplore();
      if (intentReady) {
        const cand = candidateFromText(target, String(intentReady.goal || text));
        cand.real = String(intentReady.goal || text);
        cand.acceptance = (intentReady.constraints || []).join('；') || cand.acceptance;
        proposeFinalIntent(target, cand);
      }
    });
  }

  function createNewExploreTopic(initialIdea) {
    if (window.LoopBridge && window.LoopBridge.isLive) {
      if ((initialIdea || '').trim()) startExploreSession(initialIdea);
      else openTopicSuggestions();
      return;
    }
    const id = 'tp-' + Date.now();
    const title = initialIdea ? initialIdea.slice(0, 22) : `新探索课题 #${store.topics.length + 1}`;
    store.topics.unshift({
      id, title, sub: '刚刚 · 等待输入截图、链接或想法', status: 'exploring', clarity: initialIdea ? 35 : 15, step: 0,
      studioId: null, goalId: null, demoKind: 'idea',
      intent: { initial: initialIdea || '刚刚新建了一个探索课题', goal: initialIdea || '等待输入目标或截图', constraints: ['单人业余时间 10–12h/周'], real: '', memories: ['原则：先跑通最小流程'] },
      messages: initialIdea
        ? [
            { role: 'user', html: escapeHtml(initialIdea) },
            { role: 'ai', html: `<p>收到「<b>${escapeHtml(initialIdea)}</b>」。你可以补充截图或链接，也可以先告诉我你想做到什么深度：</p><div class="choice-row"><button class="choice" data-reply="mvp">1 小时最小体验验证（轻量）</button><button class="choice" data-reply="dev">做成开源功能模块（挂载开发工坊）</button><button class="choice" data-reply="video">拆解原理做成一期科普（挂载视频工作室）</button></div>` },
          ]
        : [{ role: 'ai', html: '<p>新课题已创建！你可以直接打字、贴 GitHub 链接，或点击下方「<b>模拟发 GitHub 截图</b> / <b>模拟发技术话题截图</b>」体验多模态自动拉取与研究。</p><div class="choice-row"><button class="choice" data-reply="mvp">1 小时最小体验验证（轻量）</button><button class="choice" data-reply="dev">做成开源功能模块（挂载开发工坊）</button><button class="choice" data-reply="video">拆解原理做成一期科普（挂载视频工作室）</button></div>' }],
      research: {
        weights: { effort: 3, ux: 4, risk: 3 },
        sources: [{ id: 'ns-' + id, icon: '#i-layers', tag: '命中记忆', title: '个人原则：先跑通最小流程，再全局架构，最后抠细节', meta: '长期记忆 · 自动注入', pinned: true }],
        options: [],
      },
      archive: null,
    });
    LoopBridge.post('/api/v1/explore/topics', { title, initialIdea: initialIdea || title }).then((r) => { if (r && r.id) LoopBridge.bindId(id, r.id); });
    store.activeTopicId = id;
    store.activeCanvasTab = 0;
    renderExplore();
  }

  function triggerMultimodalDemo(kind, customFileName = '', customFile = null) {
    const id = 'tp-mm-' + Date.now();
    if (kind === 'github') {
      store.topics.unshift({
        id, title: 'GitHub 试玩 · mcp-workbench-kit', sub: '刚刚 · OCR + 自动拉取仓库完成',
        status: 'exploring', clarity: 68, step: 0, studioId: null, goalId: null, demoKind: 'github',
        intent: {
          initial: '我刷到这个仓库挺有意思，想先下载跑跑看看。',
          goal: '评估开源仓库 anthropics/mcp-workbench-kit 并决定落地方式',
          constraints: ['业余时间可控', '与现有 Loop AI 工作台保持架构一致'],
          real: '',
          memories: [
            '目标：2027.05 转岗 AI Agent 开发',
            '原则：先跑通最小流程',
            '时间：每周 10–12h',
            { id: 'gh-new-mem', text: '决策：外部开源项目优先接入现有平台的工具中心，而不是另做独立产品', isNew: true, source: 'AI 从本次对话提炼' }
          ],
        },
        messages: [
          {
            role: 'user',
            html: `
              <div class="mm-shot-card">
                <div class="mm-shot-top"><span><svg class="ic"><use href="#i-camera"/></svg>截图 · GitHub</span><span>★ 8.4k · TypeScript</span></div>
                <div class="mm-shot-repo">anthropics / mcp-workbench-kit</div>
                <div class="mm-shot-desc">Lightweight MCP tool registry &amp; agent approval sandbox for local personal workbenches.</div>
              </div>
              <div>我刷到这个仓库挺有意思，想试一下！</div>
            `,
          },
          {
            role: 'ai',
            html: `
              <div class="tool-run-card">
                <div class="tool-step"><svg class="ic"><use href="#i-check"/></svg>OCR 识别截图仓库：<code>anthropics/mcp-workbench-kit</code></div>
                <div class="tool-step"><svg class="ic"><use href="#i-check"/></svg>自动拉取 GitHub 资料：README / package.json / <code>src/registry.ts</code>（依赖 Node 20+）</div>
                <div class="tool-step"><svg class="ic"><use href="#i-check"/></svg>检索长期记忆：命中「转岗 AI Agent」「MCP 工具注册阻塞 2 天」「先跑通最小流程」</div>
              </div>
              <p>这个项目恰好能解决你当前 <b>MCP 工具注册阻塞</b>！结合你的背景，我推测你最终想做到下面三个层次之一，你打算做到哪一步？</p>
              <div class="choice-row">
                <button class="choice" data-reply="gh-try">① 1 小时本地跑通 Demo 体验原理（轻量，不挂载工坊）</button>
                <button class="choice" data-reply="gh-dev">② 改造成 Loop 工作台的 MCP 插件并开源（挂载开发工坊）</button>
                <button class="choice" data-reply="gh-video">③ 拆解源码做成一期硬核科普视频（挂载视频工作室）</button>
              </div>
            `,
          },
        ],
        research: {
          weights: { effort: 4, ux: 4, risk: 3 },
          sources: [
            { id: 'gh-s1', icon: '#i-code', tag: 'GitHub 自动拉取', title: 'anthropics/mcp-workbench-kit：README + 核心 ToolRegistry 架构摘要', meta: '★ 8.4k · TypeScript · MIT · 刚刚抓取', pinned: true },
            { id: 'gh-s2', icon: '#i-file', tag: 'OCR 截图提取', title: '原始截图识别：MCP Approval Sandbox 与本地 Stdio 桥接方案', meta: '截图 OCR · 置信度 99%', pinned: true },
            { id: 'gh-s3', icon: '#i-layers', tag: '关联记忆', title: '当前阻塞：MCP SDK v1.4 Schema 校验异常（已阻塞 2 天）', meta: '执行跟踪关联 · 高相关', pinned: true },
          ],
          options: [
            {
              key: 'A', tag: '极速体验', title: '1 小时本地跑通 + 写 1 篇踩坑笔记', weeks: 1,
              desc: '仅拉取仓库跑通 2 个内置示例，验证它是否能替代你卡住的 MCP 注册模块。',
              effort: 18, ux: 68, risk: 10, note: '轻量任务，无需挂载专业工坊',
              steps: [
                { title: 'Clone 仓库并跑通本地 stdio 示例', desc: '验证 Node 20 环境与 Tool Schema 定义方式。', time: '30m' },
                { title: '记录架构亮点并决定是否引入 Loop', desc: '输出 1 份评估结论归档到记忆。', time: '30m' },
              ],
              risks: [{ level: 'ok', label: '零风险', title: '仅花 1 小时即可做完技术尽调', desc: '高度契合「先跑通最小流程」。', accepted: true }],
              evidences: [{ hue: 'var(--c-schedule)', meta: '证据 1 / 1', title: '先跑通再决定是否投入改造，零沉没成本' }],
            },
            {
              key: 'B', tag: '高价值推荐', title: '改造为 Loop MCP 插件并解阻 M2', weeks: 2,
              desc: '先 1 小时跑通，确认兼容后直接接入 Loop 工作台，一举解决阻塞 2 天的 M2 任务。',
              effort: 48, ux: 92, risk: 24, note: '建议挂载【开发工坊】分阶段联调',
              steps: [
                { title: 'Day 1：本地跑通原仓库并提取 Schema 适配层', desc: '对照当前报错定位 Zod 校验差异。', time: '1h' },
                { title: 'W1：封装为 Loop MCP Plugin 并接入日历/记忆工具', desc: '写入开发工坊 PR 流水线。', time: 'W1' },
                { title: 'W2：补齐单元测试并发布到 v0.2 仓库', desc: '直接成为转岗面试深度提问素材。', time: 'W2' },
              ],
              risks: [{ level: 'warn', label: '低风险', title: 'MIT 协议兼容，需注意上游版本锁定', desc: '缓解：锁定 commit tag。', accepted: false }],
              evidences: [{ hue: 'var(--c-explore)', meta: 'GitHub 源码分析', title: '其 Approval Sandbox 与你现有 proposals/approvals 实体天然一致' }],
            },
          ],
        },
        archive: null,
      });
      LoopBridge.post('/api/v1/explore/topics', { title: initialIdea }).then((r) => { if (r && r.id) LoopBridge.bindId(id, r.id); });
      store.activeTopicId = id;
      store.activeCanvasTab = 0;
      renderExplore();
      M().toast('已自动 OCR 识别并拉取 GitHub 仓库资料，结合记忆生成追问', { type: 'ok', duration: 3000 });
    } else {
      const label = customFileName || 'Agent 长期记忆三层架构图.png';
      const uploadedUrl = customFile ? URL.createObjectURL(customFile) : '';
      store.topics.unshift({
        id, title: `OCR 话题 · ${label.replace(/\.\w+$/, '').slice(0, 14)}`, sub: '刚刚 · 截图 OCR + 记忆联想完成',
        status: 'exploring', clarity: 62, step: 0, studioId: null, goalId: null, demoKind: 'ocr',
        intent: {
          initial: '上传了一张技术架构截图，想看看它能做成什么。',
          goal: `基于截图「${label}」探索可落地的个人项目或内容选题`,
          constraints: ['单人可控', '优先服务转岗与作品集'],
          real: '',
          memories: ['决策：长期记忆采用用户确认制', '主线：硬核计算机知识科普'],
        },
        messages: [
          {
            role: 'user',
            html: `<div class="mm-shot-card"><div class="mm-shot-top"><span><svg class="ic"><use href="#i-image"/></svg>上传截图</span><span>OCR 自动解析</span></div><div class="mm-shot-repo">${escapeHtml(label)}</div>${uploadedUrl ? `<img class="mm-shot-img" src="${escapeHtml(uploadedUrl)}" alt="上传截图" />` : ''}<div class="mm-shot-desc">识别关键词：Episodic Memory / Semantic Store / Human-in-the-loop Approval / Vector + FTS Hybrid</div></div><div>结合我的记忆，帮我想想这个能做成什么？</div>`,
          },
          {
            role: 'ai',
            html: `
              <div class="tool-run-card">
                <div class="tool-step"><svg class="ic"><use href="#i-check"/></svg>OCR 提取 4 组核心架构概念：<code>FTS + 确认流 + 分层记忆</code></div>
                <div class="tool-step"><svg class="ic"><use href="#i-check"/></svg>联想记忆：你已有 <code>memories_fts</code> 与「用户确认制」原则，且正在策划硬核科普</div>
              </div>
              <p>我猜你有两个最顺手的落地方向，选一个我就直接在右侧生成对比方案：</p>
              <div class="choice-row">
                <button class="choice" data-reply="ocr-dev">落地到 Loop 06 记忆沉淀升级（挂载开发工坊）</button>
                <button class="choice" data-reply="ocr-video">做成科普第 2 期《AI 是怎么记住你的》（挂载视频工作室）</button>
              </div>
            `,
          },
        ],
        research: {
          weights: { effort: 3, ux: 4, risk: 3 },
          sources: [
            { id: 'ocr-s1', icon: '#i-file', tag: 'OCR 识别', title: `截图摘录：${label}（分层记忆与人工确认闭环）`, meta: '刚刚识别 · 相关度 98%', pinned: true, ...(uploadedUrl ? { kind: 'image', fileUrl: uploadedUrl, fileName: customFile.name, mime: customFile.type, parseStatus: 'done', messageIndex: 0 } : {}) },
            { id: 'ocr-s2', icon: '#i-layers', tag: '命中记忆', title: '长期记忆遵循「AI 提议 → 用户确认 → 写入」，绝不静默记录', meta: '12.01 架构原则', pinned: true },
          ],
          options: [
            {
              key: 'A', tag: '架构实战', title: '升级 Loop 记忆检索与置信度衰减', weeks: 2,
              desc: '结合现有 SQLite FTS，把截图中的分层记忆落到个人工作台。', effort: 45, ux: 88, risk: 22, note: '',
              steps: [{ title: '设计工作记忆 vs 长期记忆晋升规则', desc: '引入人工确认阈值。', time: 'W1' }, { title: '接入 Hybrid 检索并上线演示', desc: '补齐回溯与撤回。', time: 'W2' }],
              risks: [{ level: 'ok', label: '低风险', title: '与现有 memories_fts 表结构高度一致', desc: '平滑演进。', accepted: true }],
              evidences: [{ hue: 'var(--c-memory)', meta: '实体对齐', title: '后端已具备 memories + memories_fts 基础设施' }],
            },
          ],
        },
        archive: null,
      });
      store.activeTopicId = id;
      store.activeCanvasTab = 0;
      renderExplore();
      M().toast(`已完成「${label}」OCR 识别并关联个人记忆`, { type: 'ok', duration: 2800 });
    }
  }

  function setCanvasTab(idx) {
    store.activeCanvasTab = idx;
    const tabs = document.getElementById('canvas-tabs');
    if (tabs) {
      M().activateTab(tabs, idx);
      requestAnimationFrame(() => M().syncTabs(tabs));
    }
  }

  function renderExplore(flipOptions = false, keepChatScroll = false) {
    store.topics.forEach(ensureIntentState);
    const topic = getActiveTopic();
    if (!topic) return;

    // Left rail
    const listEl = document.getElementById('topic-list');
    if (listEl) {
      const q = store.topicSearch.trim().toLowerCase();
      const filtered = store.topics.filter((t) => !q || t.title.toLowerCase().includes(q) || t.intent.goal.toLowerCase().includes(q));
      listEl.innerHTML = filtered.map((t) => {
        const sm = TOPIC_STATUS_META[t.status] || TOPIC_STATUS_META.exploring;
        const intentProposed = t.intent.status === 'proposed';
        return `
          <li>
            <button type="button" class="topic-item ${t.id === topic.id ? 'is-active' : ''}" data-select-topic="${t.id}">
              <div class="topic-item-top"><b>${escapeHtml(t.title)}</b><span class="pill ${intentProposed ? 'warn' : sm.cls}">${intentProposed ? '意图待确认' : sm.label}</span></div>
              <div class="topic-item-meta"><span>清晰度 ${t.clarity}%</span><span>${t.research.options.length} 方案</span></div>
              <div class="topic-mini-bar"><i style="--w:${t.clarity}%"></i></div>
            </button>
          </li>
        `;
      }).join('');
    }

    const railFlashes = document.getElementById('topic-flashes');
    if (railFlashes) {
      railFlashes.hidden = store.flashes.length === 0;
      if (store.flashes.length > 0) {
        railFlashes.innerHTML = `<small>闪念池（点击升级为课题）</small>${store.flashes.slice(0, 3).map((fl) => `<button type="button" class="topic-flash-btn" data-promote-flash="${fl.id}"><span>${escapeHtml(fl.text.slice(0, 15))}</span><span>+</span></button>`).join('')}`;
      }
    }

    // Center chat
    const sm = TOPIC_STATUS_META[topic.status] || TOPIC_STATUS_META.exploring;
    document.getElementById('chat-topic-title').textContent = topic.title;
    document.getElementById('chat-topic-sub').textContent = topic.sub;
    const stPill = document.getElementById('chat-topic-status');
    const intentProposed = topic.intent.status === 'proposed';
    stPill.textContent = intentProposed ? '意图待确认' : sm.label;
    stPill.className = `pill ${intentProposed ? 'warn' : sm.cls}`;

    const scroll = document.getElementById('chat-scroll');
    if (scroll) {
      const prevScrollTop = scroll.scrollTop;
      scroll.innerHTML = topic.messages.map((m, idx) => {
        const html = m.intentCard ? buildIntentProposalCard(topic) : m.html;
        return m.role === 'ai'
          ? `<div class="msg ai" data-msg-index="${idx}"><span class="ai-av"><svg class="ic"><use href="#i-sparkle"/></svg></span><div class="bubble">${html}</div></div>`
          : `<div class="msg user" data-msg-index="${idx}"><div class="bubble">${html}</div></div>`;
      }).join('');
      if (keepChatScroll) scroll.scrollTop = prevScrollTop;
      else scroll.scrollTop = scroll.scrollHeight;
    }

    // Right 3-Tab Canvas
    document.getElementById('tab-opt-cnt').textContent = topic.research.options.length;
    renderCanvasIntent(topic);
    renderCanvasOptions(topic, flipOptions);
    renderCanvasArchive(topic);

    const tabs = document.getElementById('canvas-tabs');
    if (tabs) {
      tabs.querySelectorAll('.tab').forEach((b, i) => b.classList.toggle('is-active', i === store.activeCanvasTab));
      tabs.querySelectorAll('.tab-panel').forEach((p, i) => {
        p.classList.toggle('is-active', i === store.activeCanvasTab);
        p.classList.remove('is-left');
      });
      requestAnimationFrame(() => M().syncTabs(tabs));
    }
    syncCopilotContext();
  }

  function buildIntentProposalCard(topic) {
    ensureIntentState(topic);
    const it = topic.intent;
    const pending = intentPendingCounts(topic);
    const fields = [
      ['本次交付', it.scope],
      ['验收标准', it.acceptance],
      ['暂不做', it.outOfScope]
    ].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');

    if (it.status === 'confirmed') {
      return `<div class="intent-proposal-card is-confirmed">
        <div class="ip-head">
          <span class="pill ok"><svg class="ic"><use href="#i-check"/></svg>最终意图已确认</span>
          <span class="tag" style="--hue:var(--c-explore)">v${it.version}</span>
        </div>
        <p class="ip-stmt">${escapeHtml(it.real || '')}</p>
        ${fields ? `<dl class="ip-fields">${fields}</dl>` : ''}
        <div class="ip-confirmed-meta">已由你确认 · ${escapeHtml(it.confirmedAt || '')}${pending.constraints || pending.memories ? ` · 仍有 ${pending.constraints} 条约束、${pending.memories} 条记忆待确认` : ''}</div>
      </div>`;
    }

    return `<div class="intent-proposal-card">
      <div class="ip-head">
        <span class="pill warn">AI 归纳 · 待你确认</span>
        <span class="tag" style="--hue:var(--c-explore)">候选最终意图</span>
      </div>
      <p class="ip-lead">我理解你的最终意图是：</p>
      <p class="ip-stmt">${escapeHtml(it.real || '（还没有形成最终意图）')}</p>
      ${fields ? `<dl class="ip-fields">${fields}</dl>` : ''}
      <div class="ip-hint">${pending.constraints || pending.memories ? `约束 ${pending.constraints} 项、命中记忆 ${pending.memories} 项也待你在右侧确认；确认前不会写入规划。` : '确认后才会记录为最终意图，并解锁正式规划。'}</div>
      <div class="ip-acts">
        <button class="btn btn-primary sm" type="button" data-action="confirm-intent"><span class="btn-label"><svg class="ic"><use href="#i-check"/></svg>确认最终意图</span></button>
        <button class="btn btn-ghost sm" type="button" data-action="discuss-intent">再聊聊</button>
      </div>
    </div>`;
  }

  function ensureDraftOptionForIntent(topic, candidate) {
    if (!topic || topic.research.options.length > 0) return;
    const weeks = /1\s*小时|最小|验证|试用/.test(candidate.real || '') ? 1 : 3;
    topic.research.options.push({
      key: 'A',
      tag: '意图草案',
      title: `${(candidate.real || topic.title).slice(0, 24)} · 最小落地方案`,
      weeks,
      desc: candidate.scope || '先确认最终意图，再确定最小交付边界。',
      effort: 32, ux: 78, risk: 18,
      note: '基于候选最终意图生成的草案；最终意图确认后才可采纳。',
      steps: [
        { title: '验证最终意图与最小范围', desc: candidate.acceptance || '确认验收标准与不做的边界。', time: 'W1' },
        { title: '完成一次可演示的闭环交付', desc: candidate.outOfScope || '不扩展到最终意图之外。', time: `W${weeks}` }
      ],
      risks: [{ level: 'ok', label: '低风险', title: '范围可控', desc: '先确认意图再投入。', accepted: true }],
      evidences: [{ hue: 'var(--c-explore)', meta: '意图与资料', title: '最终意图确认后回填到方案证据' }]
    });
  }

  function proposeFinalIntent(topic, candidate) {
    ensureIntentState(topic);
    const it = topic.intent;
    if (it.status === 'confirmed') {
      it.history = it.history || [];
      it.history.push({
        version: it.version, real: it.real, scope: it.scope,
        acceptance: it.acceptance, outOfScope: it.outOfScope, confirmedAt: it.confirmedAt
      });
      topic.planStale = true;
    }
    it.real = candidate.real || '';
    it.scope = candidate.scope || '';
    it.acceptance = candidate.acceptance || '';
    it.outOfScope = candidate.outOfScope || '';
    it.status = 'proposed';
    it.confirmedAt = null;
    it.confirmedBy = null;
    it.awaitingRevision = false;
    if (candidate.studioId !== undefined) topic.studioId = candidate.studioId;
    topic.clarity = Math.min(92, Math.max(topic.clarity || 0, candidate.clarity || 82));
    ensureDraftOptionForIntent(topic, candidate);
    topic.messages = topic.messages.filter((m) => !m.intentCard);
    topic.messages.push({ role: 'ai', html: '', intentCard: true });
    store.activeCanvasTab = 0;
    renderExplore(true);
  }

  function confirmIntent(topic) {
    ensureIntentState(topic);
    const it = topic.intent;
    if (!it.real) { M().toast('还没有可以确认的最终意图，继续聊聊', { type: 'info' }); return; }
    if (it.status === 'confirmed') { M().toast('这个最终意图已经确认过了', { type: 'info' }); return; }
    it.status = 'confirmed';
    it.version = (it.version || 0) + 1;
    it.confirmedAt = '12.16';
    it.confirmedBy = 'user';
    it.awaitingRevision = false;
    if (topic.status === 'exploring') topic.status = 'designing';
    topic.clarity = Math.max(topic.clarity || 0, 92);
    const pending = intentPendingCounts(topic);
    topic.messages.push({
      role: 'ai',
      html: `<p>最终意图已由你确认并记录为 <b>v${it.version}</b>。${pending.constraints || pending.memories ? `还有 ${pending.constraints} 条约束、${pending.memories} 条命中记忆等你逐项确认，未确认前不会进入规划。` : '现在可以进入正式规划了。'}</p>`
    });
    renderExplore(true);
    M().toast(topic.planStale ? '已确认最终意图 · 旧方案已标记过期' : '已确认最终意图 · 正式规划已解锁', { type: 'ok' });
    // 真实落库：确认最终意图 → 按意图与约束生成候选方案进入方案对比
    if (topic.sessionId) {
      const rid = encodeURIComponent(LoopBridge.resolveId(topic.id));
      LoopBridge.post('/api/v1/explore/topics/' + rid + '/intent/confirm', {
        goal: it.real || it.goal || topic.title,
        constraints: (it.constraints || []).map((c) => String(c.text || c)),
        acceptance: it.acceptance || ''
      }).then((d) => {
        if (!d) return;
        const fresh = normalizeBackendTopic(d);
        if (fresh) { const i = store.topics.findIndex((t) => t.id === topic.id); if (i >= 0) store.topics[i] = fresh; }
        return LoopBridge.post('/api/v1/explore/topics/' + rid + '/options/generate', { requirements: it.real || '' });
      }).then((g) => {
        if (!g) return;
        const fresh = normalizeBackendTopic(g);
        if (fresh) { const i = store.topics.findIndex((t) => t.id === topic.id); if (i >= 0) store.topics[i] = fresh; }
        store.activeCanvasTab = 1;
        renderExplore(true);
        M().toast('已按确认后的意图生成候选方案', { type: 'ok' });
      });
    }
  }

  function startIntentRevision(topic) {
    ensureIntentState(topic);
    const it = topic.intent;
    if (it.status !== 'confirmed') return;
    it.history = it.history || [];
    it.history.push({
      version: it.version, real: it.real, scope: it.scope,
      acceptance: it.acceptance, outOfScope: it.outOfScope, confirmedAt: it.confirmedAt
    });
    it.real = '';
    it.scope = '';
    it.acceptance = '';
    it.outOfScope = '';
    it.status = 'exploring';
    it.confirmedAt = null;
    it.confirmedBy = null;
    it.awaitingRevision = true;
    topic.planStale = true;
    if (topic.status === 'designing') topic.status = 'exploring';
    topic.messages = topic.messages.filter((m) => !m.intentCard);
    topic.messages.push({
      role: 'ai',
      html: `<p>好，我们重新讨论最终意图。已确认的 <b>v${it.version}</b> 已留存为历史版本；说说你想改成什么，我会重新起草，再请你确认。旧方案已标记为过期。</p>`
    });
    store.activeCanvasTab = 0;
    renderExplore(true);
    M().toast('已进入最终意图修订，旧方案已标记过期', { type: 'info' });
    setTimeout(() => document.getElementById('chat-input')?.focus(), 0);
  }

  function regenerateOptionsForIntent(topic) {
    ensureIntentState(topic);
    if (!isIntentConfirmed(topic)) {
      store.activeCanvasTab = 0;
      renderExplore(true);
      M().toast('先把最终意图确认下来，再重新生成方案', { type: 'info' });
      return;
    }
    topic.research.options = [];
    topic.planStale = false;
    ensureDraftOptionForIntent(topic, {
      real: topic.intent.real, scope: topic.intent.scope,
      acceptance: topic.intent.acceptance, outOfScope: topic.intent.outOfScope
    });
    store.activeCanvasTab = 1;
    renderExplore(true);
    M().toast('已基于新意图重新生成方案草案', { type: 'ok' });
  }

  function startIntentDiscussion(topic) {
    ensureIntentState(topic);
    if (topic.intent.awaitingRevision) { document.getElementById('chat-input')?.focus(); return; }
    topic.intent.awaitingRevision = true;
    topic.messages.push({
      role: 'ai',
      html: '<p>好，我们继续聊。你希望把最终意图改成什么？直接告诉我，我会先起草候选最终意图；你确认后才会写入。</p>'
    });
    renderExplore(true);
    setTimeout(() => document.getElementById('chat-input')?.focus(), 0);
  }

  function addConfirmedMemoryFromItem(item) {
    if (!item || !item.isNew || !item.text) return false;
    if (store.memories.some((m) => m.text === item.text)) return false;
    const kind = /偏好|喜欢|不喜欢|习惯/.test(item.text) ? 'pref'
      : /决策|决定/.test(item.text) ? 'decision'
        : /原则|经验/.test(item.text) ? 'lesson' : 'fact';
    const newMemId = 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5);
    store.memories.unshift({
      id: newMemId,
      kind, text: item.text, source: '01 探索对话确认',
      date: '2026-12-16', ts: '2026-12-16 21:30', conf: 96
    });
    LoopBridge.post('/api/v1/memories/direct', { kind, text: item.text, source: '01 探索对话确认' }).then((r) => { if (r && r.id) LoopBridge.bindId(newMemId, r.id); });
    return true;
  }

  function setIntentItemStatus(topic, group, id, status) {
    ensureIntentState(topic);
    const item = topic.intent[group].find((x) => x.id === id);
    if (!item) return;
    item.status = status;
    let memoryAdded = false;
    if (status === 'confirmed' && group === 'memories') {
      memoryAdded = addConfirmedMemoryFromItem(item);
      if (memoryAdded) updateMemoryCount();
    }
    renderExplore(true, true);
    if (status === 'confirmed') {
      M().toast(group === 'memories'
        ? (item.isNew && memoryAdded ? '已确认写入长期记忆' : '已确认纳入本次意图')
        : '已确认约束，将用于规划', { type: 'ok' });
    } else {
      M().toast('已忽略，不会写入', { type: 'info' });
    }
  }

  function confirmAllIntentItems(topic, group) {
    ensureIntentState(topic);
    const pending = topic.intent[group].filter((x) => x.status === 'pending');
    if (!pending.length) return;
    let added = 0;
    pending.forEach((item) => {
      item.status = 'confirmed';
      if (group === 'memories' && addConfirmedMemoryFromItem(item)) added += 1;
    });
    if (added) updateMemoryCount();
    renderExplore(true, true);
    M().toast(`已确认 ${pending.length} 条${group === 'constraints' ? '约束' : '记忆'}`, { type: 'ok' });
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function materialKindLabel(kind) {
    return { image: '截图', link: '链接', file: '文件', memory: '记忆', note: '笔记' }[kind] || '资料';
  }

  function ensureMaterialState(topic, src) {
    if (!topic || !src) return src;
    if (!src.kind) {
      const hay = `${src.tag || ''} ${src.title || ''} ${src.meta || ''}`;
      if (/ocr|截图|图片|image/i.test(hay)) src.kind = 'image';
      else if (/github|链接|http|网页/i.test(hay)) src.kind = 'link';
      else if (/记忆|关联记忆|命中记忆/i.test(hay)) src.kind = 'memory';
      else if (/\.(pdf|docx?|xlsx?|pptx?)$|文件|文档/i.test(hay)) src.kind = 'file';
      else src.kind = 'note';
    }
    if (!src.icon) {
      src.icon = { image: '#i-file', link: '#i-link', memory: '#i-layers', file: '#i-file', note: '#i-edit' }[src.kind] || '#i-file';
    }
    if (src.messageIndex === undefined) src.messageIndex = 0;
    if (src.parseStatus === undefined) src.parseStatus = 'done';
    if (!src.url && /^https?:\/\//i.test(src.title || '')) src.url = src.title;
    if (!src.url && /mcp-workbench-kit/i.test(`${src.tag} ${src.title} ${src.meta}`)) {
      src.url = 'https://github.com/anthropics/mcp-workbench-kit';
    }
    if (!src.summary && src.parseStatus !== 'parsing' && src.parseStatus !== 'failed') {
      const content = buildSourcePreviewContent(src);
      src.summary = content.summary || '';
      src.bullets = src.bullets || content.bullets || [];
      src.code = src.code || content.code || '';
    }
    if (!Array.isArray(src.bullets)) src.bullets = [];
    if (src.code === undefined) src.code = '';
    return src;
  }

  function materialCardHtml(topic, src) {
    ensureMaterialState(topic, src);
    const label = materialKindLabel(src.kind);
    const statusLabel = src.parseStatus === 'parsing' ? '解析中…' : src.parseStatus === 'failed' ? '解析失败' : '已解析';
    return `<div class="cv-source material-card ${src.pinned ? 'is-pinned' : ''} ${src.parseStatus === 'parsing' ? 'is-parsing' : ''}" data-preview-src="${escapeHtml(src.id)}" data-cursor="link" tabindex="0">
      <div class="cv-source-top">
        <span class="material-kind k-${src.kind}"><svg class="ic"><use href="${src.icon}"/></svg>${label}</span>
        <span class="material-tag">${escapeHtml(src.tag || '')}</span>
        <div class="source-acts" style="opacity:1">
          <button type="button" class="source-act-btn ${src.pinned ? 'is-on' : ''}" data-cv-pin="${escapeHtml(src.id)}" data-tip="钉选核心证据"><svg class="ic"><use href="#i-pin"/></svg></button>
          <button type="button" class="source-act-btn" data-cv-del="${escapeHtml(src.id)}" data-tip="剔除"><svg class="ic"><use href="#i-x"/></svg></button>
        </div>
      </div>
      <b>${escapeHtml(src.title || '未命名资料')}</b>
      <p class="cv-source-summary">${escapeHtml(src.summary || (src.parseStatus === 'parsing' ? '正在解析摘要…' : '点击查看摘要'))}</p>
      <div class="cv-source-foot">
        <small>${escapeHtml(src.meta || '')}</small>
        <span class="material-foot-right"><span class="material-status ${src.parseStatus === 'failed' ? 'is-failed' : ''}">${statusLabel}</span><span class="cv-preview-hint">摘要 ↗</span></span>
      </div>
    </div>`;
  }

  function materialsPanelHtml(topic) {
    const sources = topic.research.sources || [];
    return `<div class="cv-section materials-panel">
      <div class="cv-section-hd">
        <h4>资料 · 本次讨论</h4>
        <span class="pill">${sources.length}</span>
      </div>
      <div class="material-tools">
        <label class="material-upload">
          <svg class="ic"><use href="#i-plus"/></svg>上传截图 / 文件
          <input type="file" id="cv-material-file" multiple hidden />
        </label>
        <button type="button" class="btn btn-ghost sm" data-action="cv-add-source"><svg class="ic"><use href="#i-link"/></svg>链接 / 笔记</button>
      </div>
      <form class="ev-form" id="cv-source-form" hidden>
        <input class="input" id="cv-src-title" placeholder="粘贴链接，或输入一段笔记 / 文档线索…" autocomplete="off" />
        <button class="btn btn-primary sm" type="submit">加入资料</button>
      </form>
      <div class="cv-sources">
        ${sources.length ? sources.map((s) => materialCardHtml(topic, s)).join('') : '<div class="material-empty"><b>还没有资料</b><small>上传截图、文件，或贴一个链接，解析后生成摘要。</small></div>'}
      </div>
      <p class="material-hint">点击卡片查看摘要；可打开原文件 / 原链接，或回到它出现的对话位置。</p>
    </div>`;
  }

  function intentListHtml(topic, group) {
    ensureIntentState(topic);
    const items = topic.intent[group].filter((x) => x.status !== 'rejected');
    const pending = items.filter((x) => x.status === 'pending').length;
    const label = group === 'constraints' ? '约束' : '命中记忆';
    if (!items.length) {
      return `<div class="cv-section intent-verify-section">
        <div class="intent-verify-head"><h4>${label}</h4></div>
        <p class="intent-empty">还没有${label}。</p>
      </div>`;
    }
    return `<div class="cv-section intent-verify-section">
      <div class="intent-verify-head">
        <h4>${label} <span>${items.length}</span></h4>
        ${pending
          ? `<span class="intent-verify-pending">${pending} 待确认</span><button type="button" class="link-btn" data-confirm-all="${group}">全部确认</button>`
          : '<span class="intent-verify-ok">已确认</span>'}
      </div>
      <ul class="intent-verify-list">
        ${items.map((item) => {
          const confirmed = item.status === 'confirmed';
          return `<li class="intent-verify-item ${item.status} ${item.isNew ? 'is-new' : ''}">
            <span class="verify-mark">${confirmed ? '<svg class="ic"><use href="#i-check"/></svg>' : '<i></i>'}</span>
            <div class="verify-body">
              <p>${escapeHtml(item.text)}</p>
              <small>${confirmed ? '已确认' : item.isNew ? '新记忆候选 · 待确认' : '待确认'}${item.source ? ` · ${escapeHtml(item.source)}` : ''}</small>
            </div>
            ${confirmed ? '' : `<div class="verify-acts">
              <button type="button" class="verify-btn is-ok" data-confirm-item="${escapeHtml(item.id)}" data-intent-group="${group}">确认</button>
              <button type="button" class="verify-btn" data-reject-item="${escapeHtml(item.id)}" data-intent-group="${group}">忽略</button>
            </div>`}
          </li>`;
        }).join('')}
      </ul>
    </div>`;
  }

  function summarizeUploadedFile(file, kind, fileUrl) {
    return new Promise((resolve) => {
      if (kind === 'image') {
        const img = new Image();
        img.onload = () => resolve({
          summary: `截图「${file.name}」已上传并解析（${img.naturalWidth} × ${img.naturalHeight}），已作为本次讨论的资料归档。`,
          bullets: ['原图已保留，可在预览中查看。', '可将截图中的要求或信息用于后续意图确认。']
        });
        img.onerror = () => resolve({
          summary: `截图「${file.name}」已上传，但无法读取图片尺寸；可打开原图核对。`,
          bullets: []
        });
        img.src = fileUrl;
        return;
      }
      const isText = (file.type || '').startsWith('text/') || /\.(md|markdown|txt|json|csv|js|ts|jsx|tsx|py|html?|css|ya?ml|log)$/i.test(file.name || '');
      if (isText) {
        file.text().then((text) => {
          const clean = text.replace(/\s+/g, ' ').trim();
          const excerpt = clean.slice(0, 220);
          resolve({
            summary: excerpt ? `已读取文本「${file.name}」，摘要：${excerpt}${clean.length > 220 ? '…' : ''}` : `「${file.name}」内容为空。`,
            bullets: ['原文件已保留，可在预览中查看正文片段。'],
            code: text.slice(0, 4000)
          });
        }).catch(() => resolve({
          summary: `「${file.name}」已上传，但文本解析失败；原文件已保留。`,
          bullets: [], failed: true
        }));
        return;
      }
      resolve({
        summary: `文件「${file.name}」已上传并归档，已读取类型与大小；更完整的正文摘要需要接入文档解析服务。`,
        bullets: ['原文件已保留，可在预览中打开。', '可在后续对话中直接引用这份资料。']
      });
    });
  }

  function addUploadedMaterial(file) {
    const topic = getActiveTopic();
    if (!topic) return;
    ensureIntentState(topic);
    const fileUrl = URL.createObjectURL(file);
    const kind = (file.type || '').startsWith('image/') ? 'image' : 'file';
    const msgIndex = topic.messages.length;
    topic.messages.push({
      role: 'user',
      html: `<div class="material-msg"><span class="material-msg-ic"><svg class="ic"><use href="#i-file"/></svg></span><div><b>上传资料</b><small>${escapeHtml(file.name)} · ${formatBytes(file.size)}</small></div></div>`
    });
    const src = {
      id: intentUid('mat'),
      icon: '#i-file',
      tag: kind === 'image' ? '上传截图' : '上传文件',
      title: file.name,
      meta: `${formatBytes(file.size)} · ${file.type || '文件'} · 刚刚上传`,
      pinned: false,
      kind,
      fileUrl,
      fileName: file.name,
      mime: file.type,
      size: file.size,
      parseStatus: 'parsing',
      summary: '',
      bullets: [],
      messageIndex: msgIndex
    };
    topic.research.sources.unshift(src);
    renderExplore(true);
    M().toast(`正在解析「${file.name}」…`, { type: 'info', duration: 1600 });
    summarizeUploadedFile(file, kind, fileUrl).then((parsed) => {
      src.summary = parsed.summary;
      src.bullets = parsed.bullets || [];
      src.code = parsed.code || '';
      src.parseStatus = parsed.failed ? 'failed' : 'done';
      if (topic.messages[msgIndex]) {
        topic.messages[msgIndex].html = `<div class="material-msg"><span class="material-msg-ic"><svg class="ic"><use href="#i-file"/></svg></span><div><b>上传资料</b><small>${escapeHtml(file.name)} · ${formatBytes(file.size)} · ${src.parseStatus === 'failed' ? '解析失败' : '已生成摘要'}</small></div></div>`;
      }
      if (currentRoute === 'explore') renderExplore(true, true);
      M().toast(src.parseStatus === 'failed' ? '文件已保存，摘要解析失败' : '资料已解析并生成摘要', {
        type: src.parseStatus === 'failed' ? 'err' : 'ok', duration: 2200
      });
    }).catch(() => {
      src.parseStatus = 'failed';
      if (currentRoute === 'explore') renderExplore(true, true);
      M().toast('文件已保存，摘要解析失败', { type: 'err' });
    });
  }

  function renderCanvasIntent(topic) {
    const host = document.getElementById('cv-intent');
    if (!host) return;
    ensureIntentState(topic);
    const it = topic.intent;
    const pending = intentPendingCounts(topic);
    const statusMeta = it.status === 'confirmed'
      ? { label: '已确认', cls: 'ok' }
      : it.status === 'proposed'
        ? { label: '待确认', cls: 'warn' }
        : { label: '讨论中', cls: '' };
    const fields = [
      ['本次交付', it.scope],
      ['验收标准', it.acceptance],
      ['暂不做', it.outOfScope]
    ].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
    const initial = it.initial || it.goal || '';
    const finalBlock = it.real
      ? `<div class="intent-item intent-final ${it.status === 'confirmed' ? 'is-confirmed' : it.status === 'proposed' ? 'is-proposed' : 'is-pending'}">
          <div class="intent-item-head">
            <small>最终意图</small>
            <span class="pill ${statusMeta.cls}">${statusMeta.label}</span>
          </div>
          <p class="intent-final-text">${escapeHtml(it.real)}</p>
          ${fields ? `<dl class="intent-final-fields">${fields}</dl>` : ''}
          ${it.status === 'confirmed' ? `<div class="intent-confirmed-meta">已由你确认 · v${it.version}${it.confirmedAt ? ` · ${escapeHtml(it.confirmedAt)}` : ''}${canAdoptPlan(topic) ? ' · 正式规划已解锁' : ''}</div>${!topic.archive ? `<div class="intent-actions"><button type="button" class="btn btn-ghost sm" data-action="start-intent-revision">修订最终意图</button></div>` : ''}` : ''}
          ${it.status === 'proposed' ? `<div class="intent-actions">
            <button type="button" class="btn btn-primary sm" data-action="confirm-intent"><span class="btn-label"><svg class="ic"><use href="#i-check"/></svg>确认最终意图</span></button>
            <button type="button" class="btn btn-ghost sm" data-action="discuss-intent">再聊聊</button>
          </div>` : ''}
        </div>`
      : `<div class="intent-item is-pending intent-final">
          <div class="intent-item-head">
            <small>最终意图</small>
            <span class="pill ${statusMeta.cls}">${statusMeta.label}</span>
          </div>
          <p class="ph">还在讨论中。先聊聊你最终想用它做什么，AI 会发起意图确认；确认前不会写入。</p>
        </div>`;
    const pendingNote = pending.constraints || pending.memories
      ? `<p class="intent-hint">还有 ${pending.constraints} 条约束、${pending.memories} 条命中记忆待你确认；未确认前不参与正式规划。</p>`
      : '';
    host.innerHTML = `
      <div class="cv-section">
        <div class="intent-head">
          <h3>意图画像</h3>
          <div class="intent-meter"><i style="--w:${topic.clarity}%"></i></div>
          <small>清晰度 <b>${topic.clarity}%</b></small>
        </div>
        <div class="intent-item intent-initial">
          <small>初始诉求</small>
          <p>${escapeHtml(initial)}</p>
        </div>
        ${finalBlock}
        ${pendingNote}
      </div>
      ${intentListHtml(topic, 'constraints')}
      ${intentListHtml(topic, 'memories')}
      ${materialsPanelHtml(topic)}
    `;
  }

  function renderCanvasOptions(topic, useFlip = false) {
    const host = document.getElementById('cv-options');
    if (!host) return;
    const res = topic.research;
    const intentOk = isIntentConfirmed(topic);
    const gateHtml = !intentOk
      ? `<div class="cv-gate cv-gate-draft" data-intent-gate>
          <div><span class="tag warn">草案</span><p>最终意图还没确认，下面只是讨论草稿，<b>不能采纳或立项</b>。</p></div>
          <button type="button" class="btn btn-ghost sm" data-jump-canvas-tab="0">去确认最终意图</button>
        </div>`
      : (topic.planStale
        ? `<div class="cv-gate cv-gate-stale" data-intent-gate>
            <div><span class="tag err">旧方案</span><p>最终意图已经修订，下面方案基于旧意图，已标记为过期；请基于新意图重新生成方案后再采纳。</p></div>
            <div class="cv-gate-acts">
              <button type="button" class="btn btn-ghost sm" data-jump-canvas-tab="0">查看新意图</button>
              <button type="button" class="btn btn-ghost sm" data-action="regenerate-options">重新生成方案</button>
            </div>
          </div>`
        : '');
    if (res.options.length === 0) {
      host.innerHTML = `<div id="cv-options-gate">${gateHtml}</div><div class="archive-card" style="text-align:center;padding:28px"><p class="muted" style="font-size:13px">尚未生成候选方案。在左侧对话中选择方向，或直接让 AI「生成 3 个方案」。</p></div>`;
      return;
    }

    const pinnedCnt = res.sources.filter((s) => s.pinned).length;
    const scored = res.options.map((opt) => ({ opt, score: computeOptionScore(opt, res.weights, pinnedCnt) })).sort((a, b) => b.score - a.score);
    const bestKey = scored[0]?.opt.key;

    const wKey = res.weights.effort >= 5 ? 'fast' : res.weights.ux >= 5 ? 'ux' : res.weights.risk >= 5 ? 'safe' : 'balanced';

    const buildCardsHtml = () => scored.map(({ opt, score }) => {
      const isReco = opt.key === bestKey;
      return `
        <article class="option ${isReco ? 'is-reco' : ''}" data-option="${opt.key}" data-flip-id="cv-opt-${opt.key}" data-cursor-label="编辑详情" tabindex="0">
          <div class="opt-head">
            <span class="opt-key">${escapeHtml(opt.key)}</span>
            <span class="tag ${isReco ? 'reco' : ''}">${isReco ? '<svg class="ic"><use href="#i-sparkle"/></svg>当前首选' : escapeHtml(opt.tag)}</span>
          </div>
          <h4>${escapeHtml(opt.title)}</h4>
          <p>${escapeHtml(opt.desc)}</p>
          <dl class="opt-scores">
            <div><dt>投入</dt><dd><i style="--w:${opt.effort}%"></i></dd></div>
            <div><dt>体验</dt><dd><i style="--w:${opt.ux}%"></i></dd></div>
            <div><dt>风险</dt><dd><i style="--w:${opt.risk}%"></i></dd></div>
          </dl>
          <div class="opt-foot"><span>预计 ${opt.weeks} 周 · ${opt.steps.length} 步</span><b class="opt-score">${score.toFixed(1)}</b></div>
        </article>
      `;
    }).join('');

    if (useFlip && store.optView === 'cards' && host.querySelector('.cv-options')) {
      const gate = host.querySelector('#cv-options-gate');
      if (gate) gate.innerHTML = gateHtml;
      const box = host.querySelector('.cv-options');
      M().flip(box, () => { box.innerHTML = buildCardsHtml(); }, '.option[data-flip-id]');
      return;
    }

    host.innerHTML = `
      <div id="cv-options-gate">${gateHtml}</div>
      <div class="cv-bar">
        <div class="seg" data-seg="cv-weight">
          <span class="seg-ink"></span>
          <button class="${wKey === 'balanced' ? 'is-active' : ''}" data-val="balanced">均衡</button>
          <button class="${wKey === 'fast' ? 'is-active' : ''}" data-val="fast">省时</button>
          <button class="${wKey === 'ux' ? 'is-active' : ''}" data-val="ux">体验</button>
          <button class="${wKey === 'safe' ? 'is-active' : ''}" data-val="safe">低风险</button>
        </div>
        <div class="seg" data-seg="cv-view">
          <span class="seg-ink"></span>
          <button class="${store.optView === 'cards' ? 'is-active' : ''}" data-val="cards">卡片</button>
          <button class="${store.optView === 'matrix' ? 'is-active' : ''}" data-val="matrix">矩阵</button>
        </div>
      </div>

      <div class="cv-tip-bar" style="margin-bottom:10px">
        <svg class="ic"><use href="#i-sparkle"/></svg>
        <span>对方案有意见？直接在左侧对话框说「周期压到 5 周」或「融合 A+B」，右侧实时改！</span>
      </div>

      ${store.optView === 'cards'
        ? `<div class="cv-options" data-spotlight>${buildCardsHtml()}</div>`
        : `<div class="matrix-wrap"><table class="cmp-table">
            <thead><tr><th>维度</th>${scored.map(({ opt, score }) => `<th class="${opt.key === bestKey ? 'is-reco-col' : ''}">方案 ${escapeHtml(opt.key)} (${score.toFixed(1)})</th>`).join('')}</tr></thead>
            <tbody>
              <tr><td>方案</td>${scored.map(({ opt }) => `<td><b>${escapeHtml(opt.title)}</b></td>`).join('')}</tr>
              <tr><td>周期</td>${scored.map(({ opt }) => `<td>${opt.weeks} 周</td>`).join('')}</tr>
              <tr><td>投入/体验</td>${scored.map(({ opt }) => `<td>${opt.effort} / ${opt.ux}</td>`).join('')}</tr>
              <tr><td>风险</td>${scored.map(({ opt }) => `<td>${opt.risk}</td>`).join('')}</tr>
              <tr><td>详情</td>${scored.map(({ opt }) => `<td><button type="button" class="btn btn-ghost sm" data-open-opt="${opt.key}">编辑/立项</button></td>`).join('')}</tr>
            </tbody>
          </table></div>`
      }
    `;
    requestAnimationFrame(() => M().syncAllIndicators(host));
  }

  function renderCanvasArchive(topic) {
    const host = document.getElementById('cv-archive');
    if (!host) return;
    if (!topic.archive) {
      const intentReady = isIntentConfirmed(topic) && !topic.planStale;
      const archiveCta = !isIntentConfirmed(topic) ? '去确认最终意图' : (topic.planStale ? '去方案对比（需重新生成）' : '去「方案对比」选定并立项');
      host.innerHTML = `
        <div class="archive-card" style="text-align:center;padding:28px 18px">
          <span class="pill" style="margin:0 auto">尚未立项</span>
          <b style="font-size:15px">立项后，这里会自动沉淀为项目决策档案</b>
          <p class="muted" style="font-size:12px">${intentReady ? '包含原始截图、GitHub 资料、为何选择该方案的 Decision Log，以及随时续聊 v2 修订方案的入口。' : '先到「意图与资料」确认最终意图；确认后才允许选定方案并立项。'}</p>
          <button type="button" class="btn btn-primary sm" style="margin:6px auto 0" data-jump-canvas-tab="${intentReady ? 1 : 0}"><span class="btn-label">${archiveCta}</span></button>
        </div>
      `;
      return;
    }

    const arc = topic.archive;
    const sm = arc.studioId ? STUDIO_META[arc.studioId] : null;
    host.innerHTML = `
      <div class="cv-section">
        <div class="archive-card">
          <div style="display:flex;align-items:center;justify-content:space-between">
            <span class="tag reco">决策档案 · Decision Log</span>
            <small class="muted">立项于 ${escapeHtml(arc.adoptedAt)}</small>
          </div>
          <h4 style="font-family:var(--font-display);font-size:17px">已采纳方案 ${escapeHtml(arc.adoptedKey)}：${escapeHtml(arc.adoptedTitle)}</h4>
          <p style="font-size:12.5px;color:var(--ink-2);line-height:1.55">${escapeHtml(arc.rationale)}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost sm" data-open-goal="${arc.goalId}"><svg class="ic"><use href="#i-target"/></svg>查看 02 目标规划</button>
            <button type="button" class="btn btn-ghost sm" data-action="start-v2-iter"><svg class="ic"><use href="#i-refresh"/></svg>基于原资料续聊 v2 方案</button>
          </div>
        </div>

        ${sm ? `
          <div class="studio-bind-card" style="--hue:${sm.hue}">
            <div>
              <b>已挂载专业工坊：${escapeHtml(sm.name)}</b>
              <small>长流程多级子步骤与产出物都在此工坊推进，排期与进度自动回流主控台</small>
            </div>
            <button type="button" class="btn btn-primary sm" data-enter-space="${arc.studioId}" data-ripple><span class="btn-label">进入工坊 ↗</span></button>
          </div>
        ` : ''}

        <div class="cv-section-hd" style="margin-top:6px"><h4>归档原始资料（${topic.research.sources.length}）</h4></div>
        <div class="cv-sources">
          ${topic.research.sources.map((s) => `<div class="cv-source is-pinned" data-preview-src="${s.id}" data-cursor="link" tabindex="0"><span class="tag" style="--hue:var(--c-research)">${escapeHtml(s.tag)}</span><b>${escapeHtml(s.title)}</b><div class="cv-source-foot"><small>${escapeHtml(s.meta)}</small><span class="cv-preview-hint">点击预览 ↗</span></div></div>`).join('')}
        </div>
      </div>
    `;
  }

  const DIRECTION_REPLIES = {
    'gh-try': 'try', 'gh-dev': 'dev', 'gh-video': 'video',
    'ocr-dev': 'dev', 'ocr-video': 'video',
    'mvp': 'try', 'dev': 'dev', 'video': 'video'
  };

  function buildDirectionCandidate(topic, kind) {
    const name = topic.title || '这个想法';
    const sets = {
      github: {
        try: {
          real: '先下载并跑通 mcp-workbench-kit，验证它能否替代当前卡住的 MCP 注册模块',
          scope: '1 小时内跑通内置示例，输出一份评估结论',
          acceptance: '本地示例跑通，并给出是否引入 Loop 的明确结论',
          outOfScope: '暂不改造为插件，不挂载工坊', studioId: null, clarity: 84
        },
        dev: {
          real: '将 mcp-workbench-kit 改造成 Loop 工作台的 MCP 插件并开源，解决当前工具注册阻塞',
          scope: '先跑通原仓库，再封装成插件并接入现有 MCP 注册链路',
          acceptance: 'Loop 能注册并使用该插件，阻塞解除，插件可公开',
          outOfScope: '不重写原审批沙箱，不扩展成完整 MCP 平台', studioId: 'studio-dev', clarity: 88
        },
        video: {
          real: '拆解 mcp-workbench-kit 的核心机制，做成一期硬核科普视频',
          scope: '1 期 8–12 分钟视频，讲清审批沙箱与工具注册架构',
          acceptance: '成片发布，主流程可复现，完播率目标 ≥ 45%',
          outOfScope: '不把项目改造成插件，不做完整课程', studioId: 'studio-video', clarity: 84
        }
      },
      ocr: {
        try: {
          real: '先跑通截图里的记忆确认机制示例，验证它是否能用于当前工作台',
          scope: '用最小示例走通一次“AI 提议 → 用户确认 → 写入”',
          acceptance: '确认流能真实拦截一次未经确认的写入', outOfScope: '暂不改造成完整记忆模块，不做科普视频',
          studioId: null, clarity: 82
        },
        dev: {
          real: '把截图里的分层记忆与人工确认机制接入 Loop 06 记忆沉淀升级',
          scope: '先跑通确认流与混合检索，再接入现有记忆页面',
          acceptance: 'Loop 的记忆写入必须经用户确认，检索结果可回到原始对话',
          outOfScope: '不做新的模型训练，不替换现有存储后端', studioId: 'studio-dev', clarity: 86
        },
        video: {
          real: '把截图里的记忆架构做成一期硬核科普视频《AI 是怎么记住你的》',
          scope: '1 期 8–12 分钟视频，讲清情景记忆、语义记忆与人工确认',
          acceptance: '成片发布，示例能复现，完播率目标 ≥ 45%',
          outOfScope: '不把机制改造成工作台功能，不做完整系列课', studioId: 'studio-video', clarity: 84
        }
      },
      idea: {
        try: {
          real: `先对「${name}」做一个 1 小时以内的最小验证，确认它是否值得继续投入`,
          scope: '跑通最小示例或原型，记录验证结论',
          acceptance: '能完成一次真实体验并给出继续 / 放弃的判断',
          outOfScope: '暂不立项，不挂载工坊', studioId: null, clarity: 78
        },
        dev: {
          real: `把「${name}」做成为一个可接入现有工作流的开源模块`,
          scope: '先完成最小可用功能，再接入现有项目',
          acceptance: '现有项目能实际使用该模块，并留下可复用文档',
          outOfScope: '不扩展到完整平台，不做商业化', studioId: 'studio-dev', clarity: 82
        },
        video: {
          real: `把「${name}」拆解成一期硬核科普视频`,
          scope: '1 期 8–12 分钟视频，完成脚本、演示与成片',
          acceptance: '成片发布，核心机制可复现，达到目标完播率',
          outOfScope: '不把选题改造成产品，不做系列课程', studioId: 'studio-video', clarity: 80
        }
      }
    };
    const set = topic.demoKind === 'github' ? sets.github : topic.demoKind === 'ocr' ? sets.ocr : sets.idea;
    return set[kind] || sets.idea.try;
  }

  function candidateFromText(topic, text) {
    const it = topic.intent || {};
    return {
      real: text.trim(),
      scope: it.scope || '围绕新确认的最终意图，先交付一个可验收的最小版本',
      acceptance: it.acceptance || '能按新意图完成一次真实使用验证，并留下可复盘证据',
      outOfScope: it.outOfScope || '暂不扩展到与最终意图无关的功能',
      clarity: 82
    };
  }

  function sendExploreMessage(text, reply = '') {
    const topic = getActiveTopic();
    if (!topic || !text) return;
    ensureIntentState(topic);

    // 真实会话：走后端 SSE 流式主流程（界面/动效保持原样）
    if (topic.sessionId && window.LoopBridge && window.LoopBridge.isLive) {
      sendExploreMessageLive(topic, text);
      return;
    }
    // 待创建课题的推荐态：直接把输入作为第一轮想法创建会话
    if (String(topic.id).startsWith('tp-sug-')) {
      startExploreSession(text);
      return;
    }

    // Detect pasted GitHub URL!
    if (/github\.com\/[\w.-]+\/[\w.-]+/i.test(text)) {
      triggerMultimodalDemo('github');
      return;
    }

    topic.messages.push({ role: 'user', html: escapeHtml(text) });
    renderExplore();

    const scroll = document.getElementById('chat-scroll');
    const typing = document.createElement('div');
    typing.className = 'msg ai';
    typing.innerHTML = '<span class="ai-av"><svg class="ic"><use href="#i-sparkle"/></svg></span><div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>';
    scroll?.appendChild(typing);
    if (scroll) scroll.scrollTop = scroll.scrollHeight;

    setTimeout(() => {
      typing.remove();
      ensureIntentState(topic);

      // 明确的选项按钮：AI 把方向整理成「候选最终意图」，必须由用户再确认
      const direction = DIRECTION_REPLIES[reply];
      if (direction && !isIntentConfirmed(topic)) {
        proposeFinalIntent(topic, buildDirectionCandidate(topic, direction));
        return;
      }

      // 「再聊聊」之后的下一条消息，重新起草候选最终意图
      if (topic.intent.awaitingRevision) {
        proposeFinalIntent(topic, candidateFromText(topic, text));
        return;
      }

      // 用户直接说出最终目的
      if (!isIntentConfirmed(topic) && /最终意图|最终想|最终目的|真正想|目的就是|最终用于/.test(text)) {
        proposeFinalIntent(topic, candidateFromText(topic, text));
        return;
      }

      const wantsMerge = text.includes('融合') || text.includes('合并');
      const wantsCompress = text.includes('压缩') || text.includes('5 周') || text.includes('精简');

      if (wantsMerge || wantsCompress) {
        const nextKey = String.fromCharCode(65 + topic.research.options.length);
        topic.research.options.push({
          key: nextKey,
          tag: '对话实时生成',
          title: wantsCompress ? '5 周精简冲刺版' : '低风险闭环混合方案',
          weeks: wantsCompress ? 5 : 6,
          desc: `响应你在对话中的指令「${text.slice(0, 26)}」实时修订：压缩风险并保留核心可演示闭环。`,
          effort: wantsCompress ? 44 : 48, ux: wantsCompress ? 84 : 91, risk: 22,
          note: `对话指令生成：${text}`,
          steps: [
            { title: '锁定设计令牌与动效库基线', desc: '零返工直接复用。', time: 'W1' },
            { title: '交付核心主流程与工坊联动', desc: '聚焦最高频日常痛点。', time: 'W2–W4' },
            { title: '完成可演示版本与复盘', desc: '对外开源或录制演示。', time: wantsCompress ? 'W5' : 'W5–W6' }
          ],
          risks: [{ level: 'ok', label: '低风险', title: '每周可验收，完全贴合你的约束', desc: '—', accepted: true }],
          evidences: [{ hue: 'var(--c-research)', meta: '对话实时修订', title: '无需跳页，直接在对话流中完成方案迭代' }]
        });
        if (isIntentConfirmed(topic)) {
          topic.status = 'designing';
          topic.planStale = false;
        }
        topic.clarity = Math.min(98, topic.clarity + 6);
        store.activeCanvasTab = isIntentConfirmed(topic) ? 1 : 0;
        topic.messages.push({ role: 'ai', html: `<p>已按你的要求在右侧「<b>方案对比</b>」中实时生成 <b>方案 ${nextKey}</b> 并重新排序！${isIntentConfirmed(topic) ? '点击卡片可继续微调步骤或直接立项。' : '当前最终意图尚未确认，方案只作为草案，暂不可立项。'}</p>` });
      } else {
        const intentOpen = !isIntentConfirmed(topic);
        topic.clarity = Math.min(96, topic.clarity + 12);
        const isMemoryCandidate = /记住|记一下|以后都|偏好是|我不喜欢|我喜欢/.test(text)
          && !topic.intent.memories.some((m) => m.text.includes(text.slice(0, 20)));

        if (isMemoryCandidate) {
          addIntentItem(topic, 'memories', text.slice(0, 60), { source: 'AI 从对话提炼', isNew: true });
          topic.messages.push({
            role: 'ai',
            html: `<p>已把它记为一条 <b>新记忆候选</b>：「${escapeHtml(text.slice(0, 60))}」。请在右侧确认后，我才会写入长期记忆；未确认前不会使用。</p>`
          });
        } else {
          addIntentItem(topic, 'constraints', text.slice(0, 48), { source: '对话补充' });
          let createdDraft = false;
          if (topic.research.options.length === 0) {
            topic.research.options.push({
              key: 'A', tag: '最小验证', title: '最小闭环快速落地方案', weeks: 2,
              desc: `围绕「${text.slice(0, 22)}」先用 2 周验证核心价值。`, effort: 35, ux: 82, risk: 20, note: '',
              steps: [{ title: '跑通最小闭环原型', desc: '收集真实反馈。', time: 'W1' }, { title: '沉淀复用规范并验收', desc: '写入记忆与档案。', time: 'W2' }],
              risks: [{ level: 'ok', label: '低风险', title: '周期短，可控性强', desc: '—', accepted: true }],
              evidences: [{ hue: 'var(--c-explore)', meta: '即时生成', title: '符合先跑通最小流程原则' }]
            });
            createdDraft = true;
          }
          if (createdDraft) {
            if (isIntentConfirmed(topic)) topic.planStale = false;
            store.activeCanvasTab = isIntentConfirmed(topic) ? 1 : 0;
          }
          topic.messages.push({
            role: 'ai',
            html: `<p>已把这条补充记为 <b>待确认约束</b>：「${escapeHtml(text.slice(0, 48))}」，在右侧确认前不会进入规划。${intentOpen ? '最终意图还没确认；请告诉我你最终想把它用在哪里，我会发起意图确认。' : '若想调整方案，直接说「压缩周期」或「融合 A+B」即可！'}</p>`
          });
        }
      }
      renderExplore(true);
    }, Math.max(200, M().dur(580)));
  }

  /* ---------- 方案详情弹窗（支持编辑 + 立项挂载专业工坊） ---------- */
  function populateOptionDetail(optKey) {
    const topic = getActiveTopic();
    const opt = topic.research.options.find((o) => o.key === optKey);
    if (!opt) return;
    activeOptionKey = optKey;
    store.adoptStudioChoice = topic.studioId || 'none';

    const score = computeOptionScore(opt, topic.research.weights, topic.research.sources.filter((s) => s.pinned).length);
    document.getElementById('detail-key').textContent = opt.key;
    document.getElementById('detail-title').textContent = opt.title;
    document.getElementById('detail-sub').textContent = `${opt.tag} · 综合分 ${score.toFixed(1)} · 预计 ${opt.weeks} 周`;

    document.getElementById('detail-tabs').hidden = false;
    document.getElementById('adopt-preview').hidden = true;
    const planGateLabel = !isIntentConfirmed(topic)
      ? '先确认最终意图'
      : (topic.planStale ? '旧方案已过期' : '');
    document.getElementById('detail-foot').innerHTML = planGateLabel
      ? `<button class="btn btn-ghost" data-close-detail>再想想</button>
         <button class="btn btn-primary" type="button" disabled title="${planGateLabel}"><span class="btn-label">${planGateLabel}</span></button>`
      : `<button class="btn btn-ghost" data-close-detail>再想想</button>
         <button class="btn btn-primary" data-action="preview-adopt" data-ripple><span class="btn-label">预览立项并选择工坊</span></button>`;

    document.getElementById('dp-overview').innerHTML = `
      <ol class="steps">
        ${opt.steps.map((st, idx) => `
          <li class="step-edit-row">
            <div><b>${escapeHtml(st.title)}</b><small>${escapeHtml(st.desc)}</small></div>
            <em>${escapeHtml(st.time)}</em>
            <button type="button" class="btn-icon sm step-del-btn" data-del-step="${idx}" aria-label="删除步骤"><svg class="ic"><use href="#i-trash"/></svg></button>
          </li>
        `).join('')}
      </ol>
      <form class="step-add-form" id="step-add-form">
        <input class="input" id="new-step-title" placeholder="新增执行步骤…" autocomplete="off" />
        <input class="input" id="new-step-time" value="W${opt.steps.length + 1}" />
        <button class="btn btn-ghost sm" type="submit">+ 添加</button>
      </form>
      <div class="detail-note">
        <label for="opt-note">你的批注 / 决策理由（将沉淀到立项档案）</label>
        <textarea id="opt-note" class="input" rows="2" placeholder="为什么选这个方案？有哪些前提？">${escapeHtml(opt.note || '')}</textarea>
      </div>
    `;

    document.getElementById('dp-risk').innerHTML = opt.risks.map((r, idx) => `
      <div class="risk ${r.accepted ? 'is-accepted' : ''}">
        <span class="pill ${r.level}">${escapeHtml(r.label)}</span>
        <div style="flex:1"><b>${escapeHtml(r.title)}</b><small>${escapeHtml(r.desc)}</small></div>
        <div class="risk-acts"><button type="button" class="btn btn-ghost sm" data-toggle-risk="${idx}">${r.accepted ? '已接受 ✓' : '标为已接受'}</button></div>
      </div>
    `).join('');

    const evHost = document.getElementById('dp-evidence');
    evHost.innerHTML = `
      <div class="carousel" data-carousel>
        <div class="car-track">
          ${opt.evidences.map((ev) => `<div class="car-slide" style="--hue:${ev.hue}"><small>${escapeHtml(ev.meta)}</small><b>${escapeHtml(ev.title)}</b></div>`).join('')}
        </div>
        <div class="car-ctrl">
          <button type="button" class="btn-icon sm" data-car="prev" aria-label="上一张"><svg class="ic"><use href="#i-left"/></svg></button>
          <div class="car-dots"></div>
          <button class="morph-play is-playing" data-car="toggle"><i></i><i></i></button>
          <button type="button" class="btn-icon sm" data-car="next" aria-label="下一张"><svg class="ic"><use href="#i-right"/></svg></button>
        </div>
      </div>
    `;
    M().initCarousel(evHost.querySelector('[data-carousel]'));
    M().activateTab(document.getElementById('detail-tabs'), 0);
  }

  function showAdoptPreview() {
    const topic = getActiveTopic();
    const opt = topic.research.options.find((o) => o.key === activeOptionKey);
    if (!opt) return;
    if (!canAdoptPlan(topic)) {
      store.activeCanvasTab = 0;
      renderExplore();
      M().toast(!isIntentConfirmed(topic) ? '请先在「意图与资料」中确认最终意图，再立项' : '最终意图已修订，旧方案已过期，请重新生成方案', { type: 'info' });
      return;
    }
    document.getElementById('detail-tabs').hidden = true;
    const prev = document.getElementById('adopt-preview');
    prev.hidden = false;
    prev.innerHTML = `
      <div class="adopt-preview-box">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span class="tag reco"><svg class="ic"><use href="#i-sparkle"/></svg>立项预览 · 将写入 02 目标规划 &amp; 沉淀为决策档案</span>
        </div>
        <h4 style="font-family:var(--font-display);font-size:18px">${escapeHtml(topic.title)} · ${escapeHtml(opt.title)}</h4>
        <div>
          <small class="muted">是否挂载专业工坊（长流程多子步骤项目推荐挂载）：</small>
          <div class="studio-pick-row" id="studio-pick-row">
            <button type="button" class="studio-pick-btn ${store.adoptStudioChoice === 'none' ? 'is-picked' : ''}" data-pick-studio="none">轻量目标（不挂载工坊）</button>
            <button type="button" class="studio-pick-btn ${store.adoptStudioChoice === 'studio-dev' ? 'is-picked' : ''}" data-pick-studio="studio-dev">挂载【开发工坊】</button>
            <button type="button" class="studio-pick-btn ${store.adoptStudioChoice === 'studio-video' ? 'is-picked' : ''}" data-pick-studio="studio-video">挂载【视频工作室】</button>
          </div>
        </div>
        <ul class="adopt-ms-list">
          ${opt.steps.map((s, i) => `<li><span><b>0${i + 1}</b> ${escapeHtml(s.title)}</span><span class="pill">${escapeHtml(s.time)}</span></li>`).join('')}
        </ul>
      </div>
    `;
    document.getElementById('detail-foot').innerHTML = `
      <button class="btn btn-ghost" data-action="back-detail-tabs">返回修改步骤</button>
      <button class="btn btn-primary" data-action="confirm-adopt" data-ripple><span class="btn-label">确认立项并归档</span></button>
    `;
  }

  /* ---------- 资料直接预览弹窗（GitHub / OCR / 笔记摘录 + 一键引用提问） ---------- */
  let previewingSrcId = null;

  function buildSourcePreviewContent(src) {
    if (src.summary) {
      return { summary: src.summary, code: src.code || '', bullets: src.bullets || [] };
    }
    const isGh = /github/i.test(src.tag) || /github|mcp-workbench-kit/i.test(src.title);
    const isOcr = /ocr|截图/i.test(src.tag) || /截图/i.test(src.title);
    if (isGh) {
      return {
        summary: 'AI 已自动拉取仓库 README、目录结构与核心依赖，并结合你当前的「MCP 工具注册阻塞」与转岗目标完成摘要提炼。',
        code: `anthropics/mcp-workbench-kit  (★ 8.4k · TypeScript · MIT)\n├── src/registry.ts      # ToolRegistry（兼容 MCP SDK v1.4 Zod Schema）\n├── src/approval.ts      # Human-in-the-loop Proposal → Approval 沙箱\n├── src/stdio-bridge.ts  # 本地零配置 Stdio 传输桥接\n└── examples/local-hub/  # 5 分钟本地可运行最小示例`,
        bullets: [
          '核心亮点：内置 Zod v3/v4 Schema 兼容层，可直接解决你当前阻塞 2 天的工具注册报错。',
          '架构契合度：审批沙箱（Proposal → Approval）与你现有工作台 proposals / approvals 数据实体高度一致。',
          '建议试玩路径：先花 30 分钟跑通 examples/local-hub，确认手感后再决定是否封装为 Loop 插件。',
        ],
      };
    }
    if (isOcr) {
      return {
        summary: '系统通过 OCR 提取截图中的核心关键词与架构关系，并自动比对你的长期记忆库，筛选出最相关的落地切入点。',
        code: `[OCR 提取原文片段]\n- Episodic Memory（情景记忆）→ 会话原始片段\n- Semantic Store（语义记忆）→ 用户确认后的偏好 / 决策 / 经验\n- Hybrid Retrieval（FTS + 向量）→ 精准注入对话上下文\n- Human Approval Gate → 未经用户确认禁止静默写入`,
        bullets: [
          '命中记忆：你已确立「AI 提议 → 用户确认 → 写入」原则，且后端已存在 memories_fts 索引表。',
          '潜在延伸：既可用来升级 Loop 的 06 记忆沉淀，也可直接拆成硬核科普第 2 期脚本。',
        ],
      };
    }
    return {
      summary: `资料摘录自「${src.meta}」：${src.title}。系统已将其作为当前课题的参考上下文，钉选后将在方案重算中获得更高权重。`,
      code: '',
      bullets: [
        '关键结论：减少信息堆叠与无意义跳转，让「探索—研究—改方案」发生在同一连续空间内。',
        '落地约束：所有新增组件与动效严格复用 Design Tokens 与 LoopMotion 动效库，支持明暗主题与减动效降级。',
        '可行动建议：结合当前课题的真实意图，将该资料的边界条件写入候选方案的验收标准中。',
      ],
    };
  }

  function openSourcePreview(srcId) {
    const topic = getActiveTopic();
    const src = topic?.research.sources.find((s) => s.id === srcId);
    const layer = document.getElementById('src-preview-layer');
    if (!src || !layer) return;
    previewingSrcId = srcId;
    ensureMaterialState(topic, src);

    document.getElementById('sp-tag').textContent = src.tag;
    document.getElementById('sp-meta').textContent = src.meta;
    const pinBtn = document.getElementById('sp-pin-btn');
    if (pinBtn) {
      pinBtn.classList.toggle('is-on', !!src.pinned);
      pinBtn.querySelector('span').textContent = src.pinned ? '已钉选 ✓' : '钉选为证据';
    }

    const openBtn = document.getElementById('sp-open-src');
    if (openBtn) {
      const canOpen = !!(src.fileUrl || src.url);
      openBtn.hidden = !canOpen;
      const openLabel = openBtn.querySelector('span');
      if (openLabel) {
        openLabel.textContent = src.fileUrl
          ? (src.kind === 'image' ? '查看原图' : '打开原文件')
          : '打开原链接';
      }
    }
    const jumpBtn = document.getElementById('sp-jump-msg');
    if (jumpBtn) {
      const hasTarget = Number.isInteger(src.messageIndex) && !!topic.messages[src.messageIndex];
      jumpBtn.hidden = !hasTarget;
    }

    const content = buildSourcePreviewContent(src);
    const isImage = src.fileUrl && (src.kind === 'image' || /^image\//.test(src.mime || ''));
    const location = src.fileUrl ? (src.fileName || '本地文件') : (src.url || src.meta || '本次对话');
    document.getElementById('sp-body').innerHTML = `
      ${isImage ? `<img class="sp-image" src="${escapeHtml(src.fileUrl)}" alt="${escapeHtml(src.title)}" />` : ''}
      <h3 class="sp-title">${escapeHtml(src.title)}</h3>
      <div class="sp-summary">${escapeHtml(content.summary)}</div>
      ${content.code ? `<pre class="sp-code">${escapeHtml(content.code)}</pre>` : ''}
      <div>
        <small class="muted" style="display:block;margin-bottom:8px;font-weight:600">核心要点提炼</small>
        <ul class="sp-bullets">${(content.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
      </div>
      <div class="sp-source-loc">
        <small>原始位置</small>
        <b>${escapeHtml(location)}</b>
      </div>
    `;

    layer.hidden = false;
    requestAnimationFrame(() => layer.classList.add('is-open'));
  }

  function closeSourcePreview() {
    const layer = document.getElementById('src-preview-layer');
    if (!layer || layer.hidden) return;
    layer.classList.remove('is-open');
    previewingSrcId = null;
    setTimeout(() => { if (!layer.classList.contains('is-open')) layer.hidden = true; }, Math.max(40, M().dur(240)));
  }

  function openOptionDetail(cardEl, optKey) {
    activeOptionEl = cardEl;
    populateOptionDetail(optKey);
    M().sharedOpen(cardEl, detailEl, detailLayer, () => M().syncTabs(document.getElementById('detail-tabs')));
  }
  function closeOptionDetail() {
    if (!detailLayer || detailLayer.hidden) return;
    M().sharedClose(activeOptionEl, detailEl, detailLayer, () => { activeOptionEl = null; });
  }

  function bindExplore() {
    const chatInput = document.getElementById('chat-input');
    const chatSend = document.querySelector('[data-send="chat"]');
    const shell = document.getElementById('explore-shell');

    if (chatInput && chatSend) {
      const syncReady = () => chatSend.classList.toggle('is-ready', chatInput.value.trim().length > 0);
      chatInput.addEventListener('input', syncReady);
      chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && chatInput.value.trim()) { e.preventDefault(); const v = chatInput.value.trim(); chatInput.value = ''; syncReady(); sendExploreMessage(v); }
      });
      chatSend.addEventListener('click', () => { const v = chatInput.value.trim(); if (v) { chatInput.value = ''; syncReady(); sendExploreMessage(v); } else chatInput.focus(); });
    }

    document.querySelectorAll('[data-mm-demo]').forEach((btn) => {
      btn.addEventListener('click', () => triggerMultimodalDemo(btn.dataset.mmDemo));
    });
    document.getElementById('chat-file-input')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) triggerMultimodalDemo('ocr', f.name, f);
      e.target.value = '';
    });

    document.getElementById('topic-search')?.addEventListener('input', (e) => { store.topicSearch = e.target.value; renderExplore(); });
    document.getElementById('topic-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-topic]'); if (!btn) return;
      store.activeTopicId = btn.dataset.selectTopic;
      const t = getActiveTopic();
      store.activeCanvasTab = t.status === 'planned' ? 2 : t.status === 'designing' ? 1 : 0;
      renderExplore();
    });
    document.querySelectorAll('[data-action="toggle-rail"]').forEach((b) => b.addEventListener('click', () => shell?.classList.toggle('is-rail-collapsed')));
    document.querySelectorAll('[data-action="toggle-canvas"]').forEach((b) => b.addEventListener('click', () => {
      shell?.classList.toggle('is-canvas-collapsed');
      if (!shell?.classList.contains('is-canvas-collapsed')) {
        requestAnimationFrame(() => M().syncTabs(document.getElementById('canvas-tabs')));
      }
    }));
    document.querySelector('[data-action="new-topic"]')?.addEventListener('click', () => { createNewExploreTopic(''); chatInput?.focus(); });

    document.getElementById('chat-scroll')?.addEventListener('click', (e) => {
      const save = e.target.closest('[data-action="save-explore-material"]');
      if (save) {
        const t = getActiveTopic();
        if (t && t.sessionId) {
          LoopBridge.post('/api/v1/explore/topics/' + encodeURIComponent(LoopBridge.resolveId(t.id)) + '/materials/save', { title: save.dataset.title || '探索参考', content: '由探索对话中的工具检索结果保存' })
            .then((d) => { if (d && d.ok) M().toast('已保存到素材库', { type: 'ok' }); });
        }
        save.classList.add('is-picked');
        return;
      }
      const btn = e.target.closest('.choice[data-reply]'); if (!btn) return;
      const reply = btn.dataset.reply || '';
      const row = btn.closest('.choice-row'); if (row.classList.contains('is-done')) return;
      if (reply.startsWith('sug-')) {
        const i = Number(reply.slice(4));
        const s = (window.__LOOP_SUGGESTIONS__ || [])[i];
        btn.classList.add('is-picked'); row.classList.add('is-done');
        startExploreSession(s ? s.prompt : btn.textContent.trim());
        return;
      }
      btn.classList.add('is-picked'); row.classList.add('is-done');
      sendExploreMessage(btn.textContent.trim(), reply);
    });

    // 意图确认 / 约束与记忆确认：对话卡片与右侧画布共用一套动作
    shell?.addEventListener('click', (e) => {
      const topic = getActiveTopic();
      if (!topic) return;
      ensureIntentState(topic);
      if (e.target.closest('[data-action="confirm-intent"]')) {
        confirmIntent(topic);
        return;
      }
      if (e.target.closest('[data-action="discuss-intent"]')) {
        startIntentDiscussion(topic);
        return;
      }
      if (e.target.closest('[data-action="start-intent-revision"]')) {
        startIntentRevision(topic);
        return;
      }
      if (e.target.closest('[data-action="regenerate-options"]')) {
        regenerateOptionsForIntent(topic);
        if (topic.sessionId) {
          LoopBridge.post('/api/v1/explore/topics/' + encodeURIComponent(LoopBridge.resolveId(topic.id)) + '/options/generate', { requirements: topic.intent.real || '' })
            .then((g) => {
              if (!g) return;
              const fresh = normalizeBackendTopic(g);
              if (fresh) { const i = store.topics.findIndex((t) => t.id === topic.id); if (i >= 0) store.topics[i] = fresh; }
              renderExplore(true);
            });
        }
        return;
      }
      const confirmAll = e.target.closest('[data-confirm-all]');
      if (confirmAll) {
        confirmAllIntentItems(topic, confirmAll.dataset.confirmAll);
        return;
      }
      const confirmItem = e.target.closest('[data-confirm-item]');
      if (confirmItem) {
        setIntentItemStatus(topic, confirmItem.dataset.intentGroup, confirmItem.dataset.confirmItem, 'confirmed');
        return;
      }
      const rejectItem = e.target.closest('[data-reject-item]');
      if (rejectItem) {
        setIntentItemStatus(topic, rejectItem.dataset.intentGroup, rejectItem.dataset.rejectItem, 'rejected');
        return;
      }
    });

    // Right Canvas delegated interactions
    const canvas = document.getElementById('design-canvas');
    canvas?.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-canvas-tab]');
      if (tabBtn) { store.activeCanvasTab = Number(tabBtn.dataset.canvasTab); return; }

      const jumpTab = e.target.closest('[data-jump-canvas-tab]');
      if (jumpTab) { setCanvasTab(Number(jumpTab.dataset.jumpCanvasTab)); return; }

      if (e.target.closest('[data-action="cv-add-source"]')) {
        const f = document.getElementById('cv-source-form');
        if (f) { f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input')?.focus(); }
        return;
      }

      const pin = e.target.closest('[data-cv-pin]');
      if (pin) {
        const t = getActiveTopic();
        const s = t.research.sources.find((x) => x.id === pin.dataset.cvPin);
        if (s) { s.pinned = !s.pinned; renderExplore(true); }
        return;
      }
      const del = e.target.closest('[data-cv-del]');
      if (del) {
        const t = getActiveTopic();
        t.research.sources = t.research.sources.filter((x) => x.id !== del.dataset.cvDel);
        renderExplore(true);
        return;
      }

      const prevSrc = e.target.closest('[data-preview-src]');
      if (prevSrc) {
        openSourcePreview(prevSrc.dataset.previewSrc);
        return;
      }

      const card = e.target.closest('.option[data-option]');
      if (card) { openOptionDetail(card, card.dataset.option); return; }
      const matBtn = e.target.closest('[data-open-opt]');
      if (matBtn) { openOptionDetail(null, matBtn.dataset.openOpt); return; }

      const goalBtn = e.target.closest('[data-open-goal]');
      if (goalBtn) { store.activeGoalId = goalBtn.dataset.openGoal; store.activeMsId = null; navigate('plan'); return; }

      if (e.target.closest('[data-action="start-v2-iter"]')) {
        const t = getActiveTopic();
        t.messages.push({ role: 'ai', html: '<p>已调出全部历史调研资料与立项档案。说说执行中遇到了什么新变化，我们直接在此基础上迭代 <b>v2 修订方案</b>！</p>' });
        renderExplore();
        chatInput?.focus();
      }
    });

    canvas?.addEventListener('seg:change', (e) => {
      const t = getActiveTopic();
      if (e.detail.name === 'cv-weight') {
        const map = { balanced: { effort: 3, ux: 4, risk: 3 }, fast: { effort: 5, ux: 2, risk: 3 }, ux: { effort: 1, ux: 5, risk: 2 }, safe: { effort: 3, ux: 2, risk: 5 } };
        if (map[e.detail.value]) { t.research.weights = { ...map[e.detail.value] }; renderCanvasOptions(t, true); }
      } else if (e.detail.name === 'cv-view') {
        store.optView = e.detail.value;
        renderCanvasOptions(t, false);
      }
    });

    canvas?.addEventListener('change', (e) => {
      if (e.target.id === 'cv-material-file') {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        e.target.value = '';
        files.forEach((file) => addUploadedMaterial(file));
      }
    });

    canvas?.addEventListener('submit', (e) => {
      if (e.target.id === 'cv-source-form') {
        e.preventDefault();
        const title = document.getElementById('cv-src-title')?.value.trim();
        if (!title) return;
        const t = getActiveTopic();
        ensureIntentState(t);
        const isUrl = /^https?:\/\//i.test(title);
        const msgIndex = t.messages.length;
        t.messages.push({
          role: 'user',
          html: `<div class="material-msg"><span class="material-msg-ic"><svg class="ic"><use href="#${isUrl ? 'i-link' : 'i-edit'}"/></svg></span><div><b>${isUrl ? '投喂链接' : '投喂笔记'}</b><small>${escapeHtml(title.slice(0, 80))}</small></div></div>`
        });
        t.research.sources.unshift({
          id: intentUid('u'),
          icon: isUrl ? '#i-link' : '#i-edit',
          tag: isUrl ? '用户投喂 · 链接' : '用户投喂 · 笔记',
          title: title.slice(0, 80),
          meta: '刚刚投喂 · 已生成摘要',
          pinned: true,
          kind: isUrl ? 'link' : 'note',
          url: isUrl ? title : '',
          parseStatus: 'done',
          messageIndex: msgIndex,
          summary: isUrl
            ? `链接「${title.slice(0, 80)}」已加入当前课题资料库，可作为后续讨论与方案的依据。`
            : `笔记「${title.slice(0, 50)}」已加入当前课题资料库，可作为后续讨论与方案的依据。`,
          bullets: ['来自本次对话的用户投喂。', '可在预览中打开原链接，或回到它出现的对话位置。']
        });
        renderExplore(true);
        M().toast('已加入资料库并生成摘要', { type: 'ok', duration: 2200 });
      }
    });

    // Source preview modal interactions
    const spLayer = document.getElementById('src-preview-layer');
    spLayer?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-src-preview]')) { closeSourcePreview(); return; }
      if (e.target.closest('#sp-pin-btn')) {
        const t = getActiveTopic();
        const s = t?.research.sources.find((x) => x.id === previewingSrcId);
        if (s) {
          s.pinned = !s.pinned;
          openSourcePreview(s.id);
          renderExplore(true);
          M().toast(s.pinned ? '已钉选为核心证据' : '已取消钉选', { type: 'info', duration: 1800 });
        }
        return;
      }
      if (e.target.closest('#sp-cite-btn')) {
        const t = getActiveTopic();
        const s = t?.research.sources.find((x) => x.id === previewingSrcId);
        closeSourcePreview();
        if (s && chatInput) {
          chatInput.value = `结合资料《${s.title.slice(0, 22)}》，帮我进一步细化落地步骤：`;
          chatInput.dispatchEvent(new Event('input'));
          chatInput.focus();
        }
        return;
      }
      if (e.target.closest('#sp-open-src')) {
        const t = getActiveTopic();
        const s = t?.research.sources.find((x) => x.id === previewingSrcId);
        ensureMaterialState(t, s);
        const href = s?.fileUrl || s?.url;
        if (!href) {
          M().toast('这个资料没有可打开的原文件或原链接', { type: 'info' });
          return;
        }
        const a = document.createElement('a');
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener';
        a.click();
        return;
      }
      if (e.target.closest('#sp-jump-msg')) {
        const t = getActiveTopic();
        const s = t?.research.sources.find((x) => x.id === previewingSrcId);
        const msgIndex = s ? Number(s.messageIndex) : NaN;
        closeSourcePreview();
        setTimeout(() => {
          const msg = Number.isFinite(msgIndex)
            ? document.querySelector(`#chat-scroll .msg[data-msg-index="${msgIndex}"]`)
            : null;
          if (!msg) {
            M().toast('没有找到对应的对话消息', { type: 'info' });
            return;
          }
          msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
          msg.classList.add('is-target');
          setTimeout(() => msg.classList.remove('is-target'), 1600);
        }, 180);
        return;
      }
    });

    // Detail modal events
    detailLayer?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-detail]')) { closeOptionDetail(); return; }
      const topic = getActiveTopic();
      const opt = topic.research.options.find((o) => o.key === activeOptionKey);
      if (!opt) return;

      const delStep = e.target.closest('[data-del-step]');
      if (delStep) { opt.steps.splice(Number(delStep.dataset.delStep), 1); populateOptionDetail(opt.key); renderCanvasOptions(topic, false); return; }

      const tRisk = e.target.closest('[data-toggle-risk]');
      if (tRisk) { const r = opt.risks[Number(tRisk.dataset.toggleRisk)]; if (r) { r.accepted = !r.accepted; populateOptionDetail(opt.key); M().activateTab(document.getElementById('detail-tabs'), 1); } return; }

      const pickSt = e.target.closest('[data-pick-studio]');
      if (pickSt) {
        store.adoptStudioChoice = pickSt.dataset.pickStudio;
        document.querySelectorAll('[data-pick-studio]').forEach((b) => b.classList.toggle('is-picked', b === pickSt));
        return;
      }

      if (e.target.closest('[data-action="preview-adopt"]')) { showAdoptPreview(); return; }
      if (e.target.closest('[data-action="back-detail-tabs"]')) { populateOptionDetail(opt.key); return; }

      const confirmAdopt = e.target.closest('[data-action="confirm-adopt"]');
      if (confirmAdopt) {
        if (!canAdoptPlan(topic)) {
          closeOptionDetail();
          store.activeCanvasTab = 0;
          renderExplore();
          M().toast(!isIntentConfirmed(topic) ? '请先确认最终意图，再立项' : '旧方案已过期，请重新生成方案', { type: 'info' });
          return;
        }
        M().btnSuccess(confirmAdopt, {
          loadingMs: 280, holdMs: 620,
          onDone: () => {
            const newGoalId = 'g-' + Date.now();
            const newMsId = 'ms-' + Date.now();
            const boundStudio = store.adoptStudioChoice === 'none' ? null : store.adoptStudioChoice;
            const createdActions = opt.steps.map((s, i) => {
              const tId = `tk-ad-${Date.now()}-${i}`;
              const aId = `na-${Date.now()}-${i}`;
              const cType = i === opt.steps.length - 1 ? 'link' : 'file';
              store.tasks.unshift({
                id: tId, title: s.title, goal: `${topic.title} · M1`, goalId: newGoalId, msId: newMsId, topicId: topic.id, studioId: boundStudio,
                isToday: i === 0, aiRank: null, spentSecs: 0, closureType: cType, closureProof: null,
                status: 'todo', prio: i === 0 ? 'high' : 'mid', dur: '50m', progress: 0,
                hue: boundStudio ? STUDIO_META[boundStudio].hue : 'var(--c-explore)',
                tags: [topic.title.slice(0, 6)], due: `${opt.weeks}周内`, repeat: '', cron: '',
                ac: `验收：${s.desc}`, evidence: [],
              });
              LoopBridge.post('/api/v1/goals/' + encodeURIComponent(LoopBridge.resolveId(topic.goalId || '')) + '/actions', { title: s.title, ac: `验收：${s.desc}`, closureType: cType });
              return { id: aId, taskId: tId, text: s.title, ac: `验收：${s.desc}`, closureType: cType, done: false };
            });
            store.goals.unshift({
              id: newGoalId, code: `立项自 01 · 方案 ${opt.key}`, topicId: topic.id,
              title: `${topic.title} · ${opt.title}`, desc: opt.desc,
              hue: boundStudio ? STUDIO_META[boundStudio].hue : 'var(--c-explore)',
              deadline: `${opt.weeks} 周后`, statusText: '新立项', statusCls: 'ok',
              studioId: boundStudio, baseDone: 0, totalActions: createdActions.length,
              phases: [{
                id: 'ph-' + Date.now(), idx: 'P1', title: `执行主线 · ${opt.title}`, range: `预计 ${opt.weeks} 周`, state: '进行中', left: 32, width: 36, current: true,
                milestones: [{
                  id: newMsId, title: `M1 · ${opt.title}验收`, status: '进行中', statusCls: '', due: `${opt.weeks} 周内`,
                  actions: createdActions,
                }],
              }],
            });
            LoopBridge.post('/api/v1/explore/topics/' + encodeURIComponent(LoopBridge.resolveId(topic.id)) + '/adopt', { optionKey: opt.key, studioId: boundStudio, rationale: opt.note || '' });
            updateExecStats(); renderHomeToday();
            topic.status = 'planned';
            topic.studioId = boundStudio;
            topic.goalId = newGoalId;
            topic.archive = {
              adoptedKey: opt.key, adoptedTitle: opt.title, adoptedAt: '2026.12.16',
              rationale: opt.note || `经多模态资料调研与方案对比，采纳方案 ${opt.key}（预计 ${opt.weeks} 周）。`,
              goalId: newGoalId, studioId: boundStudio,
            };
            store.activeGoalId = newGoalId;
            store.activeMsId = newMsId;
            store.activeCanvasTab = 2;
            closeOptionDetail();
            renderExplore();
            M().toast(boundStudio ? `已立项并挂载至【${STUDIO_META[boundStudio].name}】` : '已立项写入 02 目标规划并沉淀为决策档案', {
              type: 'ok', actionLabel: '看 02 目标', onAction: () => navigate('plan'),
            });
          },
        });
      }
    });

    detailLayer?.addEventListener('submit', (e) => {
      if (e.target.id === 'step-add-form') {
        e.preventDefault();
        const t = document.getElementById('new-step-title')?.value.trim(); if (!t) return;
        const opt = getActiveTopic().research.options.find((o) => o.key === activeOptionKey);
        if (opt) { opt.steps.push({ title: t, desc: '用户补充步骤', time: document.getElementById('new-step-time')?.value.trim() || '待定' }); populateOptionDetail(opt.key); renderCanvasOptions(getActiveTopic(), false); }
      }
    });
    detailLayer?.addEventListener('input', (e) => {
      if (e.target.id === 'opt-note') {
        const opt = getActiveTopic().research.options.find((o) => o.key === activeOptionKey);
        if (opt) opt.note = e.target.value;
      }
    });
  }

  /* =========================================================
     4. 02 目标规划 PLAN（多目标 + 三视图 + 专业工坊一键穿越）
     ========================================================= */
  function calcGoalMetrics(goal) {
    let domTotal = 0; let domDone = 0; let msTotal = 0; let msDone = 0; let missingCount = 0;
    goal.phases.forEach((p) => p.milestones.forEach((m) => {
      msTotal++;
      if (m.actions.length && m.actions.every((a) => a.done)) msDone++;
      m.actions.forEach((a) => { domTotal++; if (a.done) domDone++; if (!a.ac || a.missingAc) missingCount++; });
    }));
    const total = Math.max(goal.totalActions || domTotal, domTotal);
    const done = Math.min(total, (goal.baseDone || 0) + domDone);
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0, msDone, msTotal, missingCount, phaseCount: goal.phases.length };
  }

  function findActiveMilestone(goal) {
    for (const p of goal.phases) for (const m of p.milestones) if (m.id === store.activeMsId) return { phase: p, ms: m };
    const fp = goal.phases.find((p) => p.current) || goal.phases[0];
    const fm = fp?.milestones[0];
    if (fm) store.activeMsId = fm.id;
    return { phase: fp, ms: fm };
  }

  function renderPlan() {
    const goal = getActiveGoal();
    if (!goal) return;
    const metrics = calcGoalMetrics(goal);

    const switcher = document.getElementById('goal-switcher');
    if (switcher) {
      M().enableDragScroll(switcher);
      const q = store.goalSearch.trim().toLowerCase();
      const filteredGoals = store.goals.filter((g) => {
        if (store.goalFilter === 'warn' && g.statusCls !== 'warn') return false;
        if (store.goalFilter === 'studio' && !g.studioId) return false;
        if (q && !(g.title.toLowerCase().includes(q) || g.code.toLowerCase().includes(q) || g.desc.toLowerCase().includes(q))) return false;
        return true;
      });
      switcher.innerHTML = filteredGoals.map((g) => {
        const m = calcGoalMetrics(g);
        return `
          <button type="button" class="goal-tab ${g.id === goal.id ? 'is-active' : ''}" data-select-goal="${g.id}" style="--hue:${g.hue}">
            <span class="ring" style="--p:${m.pct}"><b>${m.pct}</b></span>
            <span class="goal-tab-info">
              <b>${escapeHtml(g.title)}</b>
              <small><span class="pill ${g.statusCls}">${escapeHtml(g.statusText)}</span><span>截止 ${escapeHtml(g.deadline)}</span></small>
            </span>
          </button>
        `;
      }).join('') + `<button type="button" class="goal-tab goal-tab-add" data-action="new-goal"><svg class="ic"><use href="#i-plus"/></svg>从 01 探索立项</button>`;
    }

    const metaRow = document.querySelector('.goal-meta-row');
    if (metaRow) {
      const sm = goal.studioId ? STUDIO_META[goal.studioId] : null;
      metaRow.innerHTML = `
        <p class="eyebrow" id="goal-eyebrow" style="margin:0">${escapeHtml(goal.code)}</p>
        <button class="health-pill ${metrics.missingCount === 0 ? 'ok' : 'warn'}" id="goal-health-btn" data-action="toggle-health">
          <svg class="ic"><use href="#i-sparkle"/></svg><span>${metrics.missingCount === 0 ? 'AI 体检：全部通过 ✓' : `AI 体检：${metrics.missingCount} 项待补`}</span>
        </button>
        <button type="button" class="ent-link" style="--hue:var(--ink-2)" data-action="edit-goal"><svg class="ic"><use href="#i-sliders"/></svg>编辑目标</button>
        <button type="button" class="ent-link" style="--hue:var(--c-explore)" data-goal-to-topic="${goal.topicId || ''}"><svg class="ic"><use href="#i-chat"/></svg>回 01 继续讨论优化 ↗</button>
        ${sm ? `<button type="button" class="studio-jump-btn" style="--hue:${sm.hue}" data-enter-space="${goal.studioId}"><svg class="ic"><use href="#i-arrow-right"/></svg>进入【${escapeHtml(sm.name)}】制作 ↗</button>` : ''}
      `;
    }

    document.getElementById('goal-title').textContent = goal.title;
    document.getElementById('goal-desc').textContent = goal.desc;
    document.getElementById('goal-ring')?.style.setProperty('--p', metrics.pct);
    M().setOdo(document.getElementById('goal-pct'), metrics.pct);
    M().setOdo(document.getElementById('goal-actions'), metrics.done);
    document.getElementById('goal-actions-total').textContent = `/ ${metrics.total}`;
    document.getElementById('goal-kv-phase').textContent = `${goal.phases.filter((p) => p.state === '已完成').length} / ${metrics.phaseCount}`;
    document.getElementById('goal-kv-ms').textContent = `${metrics.msDone} / ${metrics.msTotal}`;

    const hPanel = document.getElementById('health-panel');
    if (hPanel) {
      hPanel.innerHTML = `
        <ul class="checks">
          <li class="ok"><svg class="ic"><use href="#i-check"/></svg>目标截止时间清晰</li>
          <li class="${metrics.missingCount === 0 ? 'ok' : 'bad'}"><svg class="ic"><use href="${metrics.missingCount === 0 ? '#i-check' : '#i-alert'}"/></svg>${metrics.missingCount === 0 ? '所有行动均有验收标准' : `当前有 ${metrics.missingCount} 条行动缺少验收标准`}</li>
        </ul>
        ${metrics.missingCount > 0 ? '<button class="btn btn-primary sm" data-action="fix-criteria" data-ripple><span class="btn-label">一键补全验收标准</span></button>' : ''}
      `;
    }

    const lf = document.getElementById('plan-list-filters');
    if (lf) { lf.hidden = store.planView !== 'list'; if (!lf.hidden) M().syncAllIndicators(lf); }

    const ws = document.getElementById('plan-workspace');
    if (!ws) return;

    if (store.planView === 'split') {
      const { phase, ms } = findActiveMilestone(goal);
      ws.innerHTML = `
        <div class="plan-split">
          <nav class="plan-nav">
            ${goal.phases.map((p) => `
              <div class="pnav-phase">
                <div class="pnav-phase-hd"><span class="phase-idx" style="${p.current ? 'background:var(--c-plan);color:#fff' : ''}">${escapeHtml(p.idx)}</span><b>${escapeHtml(p.title)}</b><small class="muted">${escapeHtml(p.state)}</small></div>
                ${p.milestones.map((m) => `<button type="button" class="pnav-ms ${ms && m.id === ms.id ? 'is-active' : ''}" data-select-ms="${m.id}"><svg class="ic"><use href="#i-flag"/></svg><span>${escapeHtml(m.title)}</span><em>${m.actions.filter((a) => a.done).length}/${m.actions.length}</em></button>`).join('')}
              </div>
            `).join('')}
          </nav>
          <div class="plan-detail">
            ${ms ? `
              <div class="pdet-head">
                <div><span class="eyebrow" style="margin-bottom:4px">${escapeHtml(phase.idx)} · ${escapeHtml(phase.title)}</span><h3>${escapeHtml(ms.title)}</h3><small>截止 ${escapeHtml(ms.due)} · ${ms.actions.length} 条行动</small></div>
                <span class="pill ${ms.statusCls}">${escapeHtml(ms.status)}</span>
              </div>
              <ul class="actions">${ms.actions.map((a) => renderActionRow(a, ms.title)).join('')}</ul>
              <form class="pdet-add" id="plan-add-action">
                <input class="input" id="pa-text" placeholder="新增行动项…" autocomplete="off" />
                <input class="input" id="pa-ac" placeholder="验收标准（可选）" autocomplete="off" />
                <select class="exec-sel" id="pa-closure" style="height:36px" aria-label="闭环方式">
                  <option value="check">直接勾选</option>
                  <option value="file">文件闭环</option>
                  <option value="link">链接闭环</option>
                  <option value="note">总结闭环</option>
                </select>
                <button class="btn btn-ghost sm" type="submit" data-ripple>+ 添加行动</button>
              </form>
            ` : ''}
          </div>
        </div>
      `;
    } else if (store.planView === 'timeline') {
      const months = ['10月', '11月', '12月', '01月', '02月', '03月', '04月', '05月'];
      ws.innerHTML = `
        <div class="plan-timeline">
          <div class="tl-grid-head"><span>阶段 / 跨度</span>${months.map((m) => `<span>${m}</span>`).join('')}</div>
          ${goal.phases.map((p) => {
            const all = p.milestones.flatMap((m) => m.actions);
            const pct = all.length ? Math.round((all.filter((a) => a.done).length / all.length) * 100) : 0;
            return `<div class="tl-row"><div class="tl-row-lbl"><b>${escapeHtml(p.idx)} · ${escapeHtml(p.title)}</b><small>${escapeHtml(p.range)}</small></div><div class="tl-track"><div class="tl-today-mark"></div><button type="button" class="tl-bar" data-jump-ms="${p.milestones[0]?.id || ''}" style="--left:${p.left}%;--width:${p.width}%;--hue:${goal.hue}"><span>${escapeHtml(p.milestones.map((m) => m.title.split('·')[0]).join(' / '))}</span><span>${pct}%</span></button></div></div>`;
          }).join('')}
        </div>
      `;
    } else {
      const all = [];
      goal.phases.forEach((p) => p.milestones.forEach((m) => m.actions.forEach((a) => all.push({ m, a }))));
      const filtered = all.filter(({ a }) => store.planListFilter === 'todo' ? !a.done : store.planListFilter === 'missing' ? (!a.ac || a.missingAc) : true);
      ws.innerHTML = `<div class="plan-flat"><ul class="actions">${filtered.length ? filtered.map(({ m, a }) => renderActionRow(a, m.title)).join('') : '<li class="muted" style="text-align:center;padding:24px">无匹配行动 ✓</li>'}</ul></div>`;
    }
  }

  function renderActionRow(a, msTitle) {
    const missing = !a.ac || a.missingAc;
    const cl = CLOSURE_META[a.closureType || 'check'] || CLOSURE_META.check;
    return `
      <li class="action ${a.done ? 'is-done' : ''}" style="flex-wrap:wrap">
        <label class="check" data-tip="${a.done ? '取消完成' : `闭环方式：${cl.label}`}">
          <input type="checkbox" data-plan-check="${a.id}" ${a.done ? 'checked' : ''} />
          <span class="check-box"><svg class="ic"><use href="#i-check"/></svg></span>
        </label>
        <span class="action-text">${escapeHtml(a.text)}</span>
        <span class="closure-badge ${a.done ? 'is-proved' : cl.cls}">${closureIconSvg(a.closureType || 'check')}${a.done ? '已闭环' : cl.label}</span>
        <em class="ac ${missing ? 'is-missing' : (a.fixedAc ? 'is-fixed' : '')}">${missing ? '验收标准缺失' : escapeHtml(a.ac)}</em>
        <span class="action-links">
          ${a.taskId ? `<button type="button" class="ent-link" style="--hue:var(--c-execute)" data-jump-task="${a.taskId}">去执行 ↗</button>` : ''}
          <button type="button" class="push-sched-btn" style="opacity:1" data-push-sched="${a.id}" data-ms-title="${escapeHtml(msTitle)}">推入排期</button>
        </span>
        ${a.done && a.closureProof ? `<div class="action-proof-line"><span>✓ 闭环证明：<b>${escapeHtml(a.closureProof.value)}</b></span>${a.closureProof.note ? `<span>· 备注：${escapeHtml(a.closureProof.note)}</span>` : ''}</div>` : ''}
      </li>
    `;
  }

  function findActionInGoal(goal, id) {
    for (const p of goal.phases) for (const m of p.milestones) { const a = m.actions.find((x) => x.id === id); if (a) return { p, m, a }; }
    return null;
  }

  function bindPlan() {
    const page = document.querySelector('.page[data-page="plan"]');
    if (!page) return;
    page.addEventListener('seg:change', (e) => {
      if (e.detail.name === 'plan-view') { store.planView = e.detail.value; renderPlan(); }
      else if (e.detail.name === 'plan-list-filter') { store.planListFilter = e.detail.value; renderPlan(); }
      else if (e.detail.name === 'goal-filter') { store.goalFilter = e.detail.value; renderPlan(); }
    });
    document.getElementById('goal-search')?.addEventListener('input', (e) => { store.goalSearch = e.target.value; renderPlan(); });
    page.addEventListener('click', (e) => {
      const scr = e.target.closest('[data-goal-scroll]');
      if (scr) { document.getElementById('goal-switcher')?.scrollBy({ left: Number(scr.dataset.goalScroll), behavior: 'smooth' }); return; }
      const gt = e.target.closest('[data-select-goal]'); if (gt) { store.activeGoalId = gt.dataset.selectGoal; store.activeMsId = null; renderPlan(); return; }
      if (e.target.closest('[data-action="edit-goal"]')) { openGoalEditor(); return; }
      const toTop = e.target.closest('[data-goal-to-topic]');
      if (toTop) {
        const g = getActiveGoal();
        if (toTop.dataset.goalToTopic) jumpToTopic(toTop.dataset.goalToTopic, `已从 02 目标规划回到「${g.title}」的探索会话。告诉我你想调整哪个阶段、补充约束还是重写方案？`);
        else { createNewExploreTopic(g.title); switchWorkspace('hub', 'explore'); }
        return;
      }
      if (e.target.closest('[data-action="new-goal"]')) { createNewExploreTopic(''); navigate('explore'); return; }
      if (e.target.closest('[data-action="toggle-health"]')) { const hp = document.getElementById('health-panel'); if (hp) hp.hidden = !hp.hidden; return; }
      const ms = e.target.closest('[data-select-ms]'); if (ms) { store.activeMsId = ms.dataset.selectMs; renderPlan(); return; }
      const jmp = e.target.closest('[data-jump-ms]');
      if (jmp && jmp.dataset.jumpMs) {
        store.activeMsId = jmp.dataset.jumpMs; store.planView = 'split';
        const seg = page.querySelector('[data-seg="plan-view"]');
        if (seg) { seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.val === 'split')); M().syncSeg(seg); }
        renderPlan(); return;
      }
      const push = e.target.closest('[data-push-sched]');
      if (push) {
        const g = getActiveGoal(); const found = findActionInGoal(g, push.dataset.pushSched); if (!found) return;
        const id = 'push-' + Date.now();
        let tId = found.a.taskId;
        if (!tId || !store.tasks.some((x) => x.id === tId)) {
          tId = 'tk-' + id;
          found.a.taskId = tId;
          store.tasks.unshift({
            id: tId, title: found.a.text, goal: found.m.title, goalId: g.id, msId: found.m.id, topicId: g.topicId || null, studioId: g.studioId,
            isToday: true, aiRank: null, spentSecs: 0, closureType: found.a.closureType || 'check', closureProof: null,
            status: 'todo', prio: 'mid', dur: '50m', progress: 0, hue: g.hue, tags: [], due: found.m.due, repeat: '', cron: '',
            ac: found.a.ac || '完成行动', evidence: [],
          });
          LoopBridge.post('/api/v1/goals/' + encodeURIComponent(LoopBridge.resolveId(g.id)) + '/actions', { title: found.a.text, ac: found.a.ac || '', closureType: found.a.closureType || 'check' }).then((r) => { if (r && r.task && r.task.id) LoopBridge.bindId(tId, r.task.id); });
        }
        store.backlog.unshift({ id, taskId: tId, title: found.a.text, mins: 50, meta: `50 分钟 · 来自 ${found.m.title.split('·')[0]}`, hue: g.hue, suggest: { day: 4, start: 16, dur: 0.9, reason: '周五下午空闲' } });
        updateScheduleBadge(); updateExecStats(); renderPlan();
        M().toast('已关联任务并推入 03 唯一时间安排与 04 执行跟踪', { type: 'ok', actionLabel: '去排期', onAction: () => navigate('schedule') });
        return;
      }
      const fix = e.target.closest('[data-action="fix-criteria"]');
      if (fix) {
        M().btnSuccess(fix, { loadingMs: 280, holdMs: 600, onDone: () => {
          getActiveGoal().phases.forEach((p) => p.milestones.forEach((m) => m.actions.forEach((a) => { if (!a.ac || a.missingAc) { a.ac = '验收：发布 6 期且单期完播率 ≥ 45%'; a.missingAc = false; a.fixedAc = true; } })));
          LoopBridge.post('/api/v1/goals/' + encodeURIComponent(LoopBridge.resolveId(getActiveGoal().id)) + '/fix-criteria', {});
          renderPlan(); M().toast('AI 已补全全部缺失的验收标准 ✓', { type: 'ok' });
        } });
      }
    });
    page.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-plan-check]'); if (!cb) return;
      const g = getActiveGoal();
      const found = findActionInGoal(g, cb.dataset.planCheck); if (!found) return;
      if (cb.checked) {
        if ((found.a.closureType || 'check') !== 'check') {
          cb.checked = false; // wait for proof submission!
        }
        requestClosure({
          taskId: found.a.taskId, goalId: g.id, actionId: found.a.id,
          title: found.a.text, ac: found.a.ac, closureType: found.a.closureType || 'check',
          triggerEl: cb.closest('.check'),
        });
      } else {
        syncClosureState({ taskId: found.a.taskId, goalId: g.id, actionId: found.a.id, done: false });
      }
    });
    page.addEventListener('submit', (e) => {
      if (e.target.id === 'plan-add-action') {
        e.preventDefault();
        const t = document.getElementById('pa-text')?.value.trim(); if (!t) return;
        const ac = document.getElementById('pa-ac')?.value.trim() || '';
        const closureType = document.getElementById('pa-closure')?.value || 'check';
        const g = getActiveGoal();
        const { ms } = findActiveMilestone(g);
        if (ms) {
          const tId = 'tk-act-' + Date.now();
          const aId = 'act-' + Date.now();
          ms.actions.push({ id: aId, taskId: tId, text: t, ac, missingAc: !ac, closureType, done: false });
          store.tasks.unshift({
            id: tId, title: t, goal: ms.title, goalId: g.id, msId: ms.id, topicId: g.topicId || null, studioId: g.studioId,
            isToday: false, aiRank: null, spentSecs: 0, closureType, closureProof: null,
            status: 'todo', prio: 'mid', dur: '50m', progress: 0, hue: g.hue, tags: [], due: ms.due, repeat: '', cron: '',
            ac: ac || '待补充验收标准', evidence: [],
          });
          LoopBridge.post('/api/v1/goals/' + encodeURIComponent(LoopBridge.resolveId(g.id)) + '/actions', { title: t, ac: ac || '', closureType }).then((r) => { if (r && r.task && r.task.id) LoopBridge.bindId(tId, r.task.id); });
          updateExecStats();
          renderPlan();
          M().toast('已新增行动项并自动创建关联执行任务', { type: 'ok', duration: 2400 });
        }
      }
    });
  }

  /* =========================================================
     5. 03 唯一时间安排 SCHEDULE & 04 执行跟踪 EXECUTE
     ========================================================= */
  const HOURS_START = 9; const HOURS_COUNT = 14; const HOUR_PX = 44;

  function updateScheduleBadge() {
    const count = store.backlog.length;
    const pill = document.getElementById('backlog-count'); if (pill) pill.textContent = count;
    const navBadge = document.querySelector('[data-route-link="schedule"] .nav-count');
    if (navBadge) { navBadge.textContent = count; navBadge.hidden = count === 0; }
  }

  function renderSchedule() {
    const head = document.getElementById('cal-head');
    const times = document.getElementById('cal-times');
    const grid = document.getElementById('cal-grid');
    const backlogList = document.getElementById('backlog');
    const emptyEl = document.getElementById('sched-empty');
    if (!head || !times || !grid || !backlogList) return;

    const baseMonday = new Date(2026, 11, 14 + store.weekOffset * 7);
    const weekNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    head.innerHTML = '<div></div>' + weekNames.map((n, i) => { const d = new Date(baseMonday); d.setDate(baseMonday.getDate() + i); return `<div class="cal-day-hd ${store.weekOffset === 0 && i === 2 ? 'is-today' : ''}"><small>${n}</small><b>${d.getDate()}</b></div>`; }).join('');
    times.innerHTML = Array.from({ length: HOURS_COUNT }, (_, i) => `<div class="cal-time">${String(HOURS_START + i).padStart(2, '0')}:00</div>`).join('');

    backlogList.innerHTML = store.backlog.map((item) => `
      <li class="bl-item ${store.selectedBacklogId === item.id ? 'is-selected' : ''}" data-flip-id="${item.id}" data-bl-id="${item.id}" style="--hue:${item.hue}">
        <b>${escapeHtml(item.title)}</b>
        <small><svg class="ic"><use href="#i-clock"/></svg>${escapeHtml(item.meta)}</small>
        <span class="bl-item-tip">推荐：${escapeHtml(item.suggest.reason)} · 点击排入</span>
      </li>
    `).join('');

    const isEmpty = store.backlog.length === 0;
    if (emptyEl) {
      emptyEl.hidden = !isEmpty;
      if (isEmpty && !emptyEl.querySelector('[data-action="reset-schedule"]')) emptyEl.insertAdjacentHTML('beforeend', '<button class="btn btn-ghost sm" data-action="reset-schedule">恢复待排演示</button>');
    }
    backlogList.hidden = isEmpty;
    updateScheduleBadge();

    grid.innerHTML = Array.from({ length: 7 }, (_, day) => {
      const isToday = store.weekOffset === 0 && day === 2;
      let colHtml = isToday ? `<div class="cal-now-line" style="top:${(20.7 - HOURS_START) * HOUR_PX}px"></div>` : '';
      store.calEvents.filter((ev) => ev.day === day).forEach((ev) => {
        const top = (ev.start - HOURS_START) * HOUR_PX + 2;
        const height = Math.max(28, ev.dur * HOUR_PX - 4);
        const compact = height < 38;
        colHtml += `<div class="cal-event ${ev.ai ? 'is-ai' : ''} ${compact ? 'is-compact' : ''}" data-ev-id="${ev.id}" style="top:${top}px;height:${height}px;--hue:${ev.hue}" data-tip="${ev.ai ? 'AI/工坊排期 · 点击可移出' : escapeHtml(ev.title + ' · ' + ev.sub)}"><b>${escapeHtml(ev.title)}</b><small>${compact ? formatHour(ev.start) : `${formatHour(ev.start)} – ${formatHour(ev.start + ev.dur)}`}</small></div>`;
      });
      if (store.selectedBacklogId) {
        const sel = store.backlog.find((b) => b.id === store.selectedBacklogId);
        if (sel && sel.suggest.day === day) {
          colHtml += `<button class="cal-slot" type="button" data-place-id="${sel.id}" style="top:${(sel.suggest.start - HOURS_START) * HOUR_PX + 2}px;height:${Math.max(34, sel.suggest.dur * HOUR_PX - 4)}px"><span>+ 放入此处</span><small>${formatHour(sel.suggest.start)} · 0 冲突</small></button>`;
        }
      }
      return `<div class="cal-col ${isToday ? 'is-today' : ''}">${colHtml}</div>`;
    }).join('');
  }

  function scheduleSingleItem(id, silent = false) {
    const idx = store.backlog.findIndex((b) => b.id === id); if (idx === -1) return;
    const item = store.backlog[idx];
    M().flip(document.getElementById('backlog'), () => {
      store.backlog.splice(idx, 1);
      LoopBridge.post('/api/v1/schedule/allocations', { taskId: item.taskId ? LoopBridge.resolveId(item.taskId) : null, day: item.suggest.day, startHour: item.suggest.start, durHours: item.suggest.dur, title: item.title });
      if (store.selectedBacklogId === id) store.selectedBacklogId = null;
      store.calEvents.push({ id: 'ai-' + item.id + '-' + Date.now(), taskId: item.taskId || null, sourceItem: item, day: item.suggest.day, start: item.suggest.start, dur: item.suggest.dur, title: item.title, sub: `AI 排期 · ${item.suggest.reason}`, hue: item.hue, ai: true });
      renderSchedule();
    });
    if (!silent) M().toast(`已将「${item.title}」排入 ${item.suggest.reason}（0 冲突）`, { type: 'ok' });
  }

  function runAutoSchedule() {
    if (store.backlog.length === 0) { M().toast('所有待排任务已排入日历，0 冲突 ✓', { type: 'info' }); return; }
    const cal = document.querySelector('.cal');
    cal?.classList.remove('is-scanning'); void cal?.offsetWidth; cal?.classList.add('is-scanning');
    setTimeout(() => cal?.classList.remove('is-scanning'), Math.max(300, M().dur(1150)));
    const ids = store.backlog.map((b) => b.id);
    ids.forEach((id, i) => setTimeout(() => scheduleSingleItem(id, true), Math.max(120, M().dur(260 + i * 240))));
    const btn = document.querySelector('[data-action="autoschedule"]');
    if (btn) M().btnSuccess(btn, { loadingMs: 450, holdMs: 900, onDone: () => M().toast(`已跨空间无冲突排入 ${ids.length} 项任务`, { type: 'ok', actionLabel: '撤销', onAction: resetScheduleDemo }) });
    LoopBridge.post('/api/v1/schedule/auto', { weekOffset: 0 });
  }

  function resetScheduleDemo() {
    const removed = store.calEvents.filter((e) => e.ai);
    store.calEvents = store.calEvents.filter((e) => !e.ai);
    LoopBridge.post('/api/v1/schedule/reset-unlocked', {});
    removed.forEach((ev) => { if (ev.sourceItem && !store.backlog.some((b) => b.id === ev.sourceItem.id)) store.backlog.push(ev.sourceItem); });
    renderSchedule();
  }

  /* ---------- 日程事件点击编辑弹窗（改时间/时长/冲突检测/跳转原任务/退回待排期） ---------- */
  function openCalEditor(evId) {
    const ev = store.calEvents.find((e) => e.id === evId);
    const layer = document.getElementById('cal-edit-layer');
    if (!ev || !layer) return;
    store.editingCalId = evId;
    document.getElementById('ce-title').value = ev.title;
    document.getElementById('ce-day').value = String(ev.day);
    const startSel = document.getElementById('ce-start');
    if (!Array.from(startSel.options).some((o) => Number(o.value) === ev.start)) {
      const opt = document.createElement('option'); opt.value = String(ev.start); opt.textContent = formatHour(ev.start); startSel.appendChild(opt);
    }
    startSel.value = String(ev.start);
    const durSel = document.getElementById('ce-dur');
    if (!Array.from(durSel.options).some((o) => Number(o.value) === ev.dur)) {
      const opt = document.createElement('option'); opt.value = String(ev.dur); opt.textContent = `${Math.round(ev.dur * 60)} 分钟`; durSel.appendChild(opt);
    }
    durSel.value = String(ev.dur);
    ['ce-day', 'ce-start', 'ce-dur'].forEach((id) => syncTimeField(id, false));
    document.getElementById('ce-source').textContent = ev.sub || '日历';

    const jumpBtn = document.getElementById('ce-jump-task');
    if (jumpBtn) {
      const hasTask = Boolean(ev.taskId && store.tasks.some((t) => t.id === ev.taskId));
      jumpBtn.hidden = !hasTask;
      jumpBtn.dataset.jumpTaskId = ev.taskId || '';
    }

    evaluateCalEditConflict();
    layer.hidden = false;
    requestAnimationFrame(() => layer.classList.add('is-open'));
  }

  function closeCalEditor() {
    const layer = document.getElementById('cal-edit-layer');
    if (!layer || layer.hidden) return;
    layer.classList.remove('is-open');
    store.editingCalId = null;
    setTimeout(() => { if (!layer.classList.contains('is-open')) layer.hidden = true; }, Math.max(40, M().dur(240)));
  }

  function evaluateCalEditConflict() {
    const box = document.getElementById('ce-conflict');
    if (!box) return;
    const day = Number(document.getElementById('ce-day')?.value || 0);
    const start = Number(document.getElementById('ce-start')?.value || 10);
    const dur = Number(document.getElementById('ce-dur')?.value || 1);
    const end = start + dur;
    const others = store.calEvents.filter((e) => e.id !== store.editingCalId && e.day === day);
    const hit = others.find((e) => start < e.start + e.dur && end > e.start);

    box.className = 'qc-conflict';
    if (!hit) {
      box.classList.add('is-ok');
      box.innerHTML = `<div class="qc-conflict-head"><svg class="ic"><use href="#i-check"/></svg>${formatHour(start)}–${formatHour(end)} 无冲突，可安心保存调整</div>`;
    } else {
      const free = [9, 11, 13, 15.5, 16, 17, 19, 21, 22].filter((st) => st + dur <= 23.25 && !others.some((e) => st < e.start + e.dur && st + dur > e.start)).slice(0, 3);
      box.classList.add('is-warn');
      box.innerHTML = `
        <div class="qc-conflict-head"><svg class="ic"><use href="#i-alert"/></svg>与「${escapeHtml(hit.title)} ${formatHour(hit.start)}–${formatHour(hit.start + hit.dur)}」时间冲突</div>
        <div class="qc-alt-slots">
          <small>一键改到空闲时段：</small>
          ${free.map((st) => `<button type="button" class="qc-alt-btn" data-ce-pick="${st}">${formatHour(st)}–${formatHour(st + dur)}</button>`).join('')}
        </div>
      `;
    }
  }

  function bindSchedule() {
    document.querySelector('.page[data-page="schedule"]')?.addEventListener('click', (e) => {
      const bl = e.target.closest('.bl-item[data-bl-id]'); if (bl) { store.selectedBacklogId = store.selectedBacklogId === bl.dataset.blId ? null : bl.dataset.blId; renderSchedule(); return; }
      const slot = e.target.closest('.cal-slot[data-place-id]'); if (slot) { scheduleSingleItem(slot.dataset.placeId); return; }
      const calEv = e.target.closest('.cal-event[data-ev-id]');
      if (calEv) { openCalEditor(calEv.dataset.evId); return; }
      if (e.target.closest('[data-action="autoschedule"]')) { runAutoSchedule(); return; }
      if (e.target.closest('[data-action="reset-schedule"]')) { resetScheduleDemo(); return; }
      if (e.target.closest('[data-tip="上一周"]')) { store.weekOffset--; renderSchedule(); }
      else if (e.target.closest('[data-tip="下一周"]')) { store.weekOffset++; renderSchedule(); }
      else if (e.target.closest('.btn-group .btn')) { store.weekOffset = 0; renderSchedule(); }
    });

    // Calendar Event Editor modal bindings
    const ceLayer = document.getElementById('cal-edit-layer');
    ceLayer?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-cal-edit]')) { closeCalEditor(); return; }
      const pick = e.target.closest('[data-ce-pick]');
      if (pick) {
        const sel = document.getElementById('ce-start');
        const val = pick.dataset.cePick;
        if (!Array.from(sel.options).some((o) => o.value === val)) {
          const opt = document.createElement('option'); opt.value = val; opt.textContent = formatHour(Number(val)); sel.appendChild(opt);
        }
        sel.value = val;
        syncTimeField('ce-start', true);
        evaluateCalEditConflict();
        return;
      }
      if (e.target.closest('#ce-jump-task')) {
        const taskId = document.getElementById('ce-jump-task')?.dataset.jumpTaskId;
        closeCalEditor();
        if (taskId) {
          store.execScope = 'all';
          store.taskFilter = 'all';
          navigate('execute');
          setTimeout(() => {
            const segScope = document.querySelector('[data-seg="exec-scope"]');
            if (segScope) { segScope.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.val === 'all')); M().syncSeg(segScope); }
            renderTasks(false);
            const card = document.querySelector(`.task-card[data-flip-id="${taskId}"]`);
            if (card) { card.classList.add('is-open'); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          }, 260);
        }
        return;
      }
      if (e.target.closest('#ce-unschedule')) {
        const idx = store.calEvents.findIndex((x) => x.id === store.editingCalId);
        if (idx !== -1) {
          const [ev] = store.calEvents.splice(idx, 1);
          LoopBridge.del('/api/v1/schedule/allocations/' + encodeURIComponent(LoopBridge.resolveId(ev.id)));
          store.backlog.unshift(ev.sourceItem || {
            id: 're-' + Date.now(), taskId: ev.taskId || null, title: ev.title,
            mins: Math.round(ev.dur * 60), meta: `${Math.round(ev.dur * 60)} 分钟 · 已退回重排`,
            hue: ev.hue, suggest: { day: 4, start: 16, dur: ev.dur, reason: '周五下午空闲' },
          });
          closeCalEditor();
          renderSchedule();
          M().toast(`已将「${ev.title}」退回待排期列表`, { type: 'info' });
        }
        return;
      }
      if (e.target.closest('#ce-delete')) {
        const idx = store.calEvents.findIndex((x) => x.id === store.editingCalId);
        if (idx !== -1) {
          const [ev] = store.calEvents.splice(idx, 1);
          LoopBridge.del('/api/v1/schedule/allocations/' + encodeURIComponent(LoopBridge.resolveId(ev.id)));
          closeCalEditor();
          renderSchedule();
          M().toast(`已删除日程「${ev.title}」`, { type: 'info', actionLabel: '撤销', onAction: () => { store.calEvents.splice(idx, 0, ev); renderSchedule(); } });
        }
      }
    });
    ['ce-day', 'ce-start', 'ce-dur'].forEach((id) => document.getElementById(id)?.addEventListener('change', evaluateCalEditConflict));
    document.getElementById('cal-edit-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const ev = store.calEvents.find((x) => x.id === store.editingCalId);
      if (!ev) return;
      ev.title = document.getElementById('ce-title')?.value.trim() || ev.title;
      ev.day = Number(document.getElementById('ce-day')?.value || ev.day);
      ev.start = Number(document.getElementById('ce-start')?.value || ev.start);
      ev.dur = Number(document.getElementById('ce-dur')?.value || ev.dur);
      closeCalEditor();
      renderSchedule();
      M().toast(`已保存日程调整：「${ev.title}」`, { type: 'ok' });
    });
  }

  function updateExecStats() {
    const todo = store.tasks.filter((t) => t.status === 'todo').length;
    const doing = store.tasks.filter((t) => t.status === 'doing').length;
    const blocked = store.tasks.filter((t) => t.status === 'blocked').length;
    const doneTotal = store.doneBaseCount + store.tasks.filter((t) => t.status === 'done').length;
    M().setOdo(document.getElementById('cnt-todo'), todo);
    M().setOdo(document.getElementById('cnt-doing'), doing);
    M().setOdo(document.getElementById('cnt-blocked'), blocked);
    M().setOdo(document.getElementById('cnt-done'), doneTotal);
    const navBadge = document.querySelector('[data-route-link="execute"] .nav-count');
    if (navBadge) { navBadge.textContent = blocked; navBadge.hidden = blocked === 0; }
    const banner = document.querySelector('.blocker');
    if (banner) {
      banner.classList.toggle('is-clear', blocked === 0);
      banner.querySelector('b').textContent = blocked === 0 ? '当前没有阻塞任务，节奏顺畅 ✓' : `${blocked} 个任务阻塞超过 24 小时`;
      const btn = banner.querySelector('[data-filter-go]'); if (btn) btn.hidden = blocked === 0;
    }
  }

  function renderTasks(useFlip = false) {
    const host = document.getElementById('task-list'); if (!host) return;
    const openIds = new Set(Array.from(host.querySelectorAll('.task-card.is-open')).map((el) => el.dataset.flipId));
    const q = store.execQuery.trim().toLowerCase();
    const mutate = () => {
      const list = store.tasks.filter((t) => {
        if (store.execScope === 'today' && !t.isToday) return false;
        if (store.execScope === 'cron' && !t.cron) return false;
        if (store.taskFilter !== 'all' && t.status !== store.taskFilter) return false;
        if (store.execPrio !== 'all' && t.prio !== store.execPrio) return false;
        if (store.execSpace === 'hub' && t.studioId) return false;
        if (store.execSpace !== 'all' && store.execSpace !== 'hub' && t.studioId !== store.execSpace) return false;
        if (q && !(t.title.toLowerCase().includes(q) || t.goal.toLowerCase().includes(q) || (t.ac || '').toLowerCase().includes(q) || (t.tags || []).some((tg) => tg.toLowerCase().includes(q)))) return false;
        return true;
      });
      host.innerHTML = list.map((t) => {
        const sm = STATUS_META[t.status] || STATUS_META.todo;
        const stMeta = t.studioId ? STUDIO_META[t.studioId] : null;
        const clMeta = CLOSURE_META[t.closureType || 'check'] || CLOSURE_META.check;
        const linkedEv = store.calEvents.find((ev) => ev.taskId === t.id);
        const isTiming = store.timer.taskId === t.id;
        return `
          <article class="task-card ${t.status === 'blocked' ? 'is-blocked' : ''} ${t.status === 'done' ? 'is-done' : ''} ${openIds.has(t.id) ? 'is-open' : ''}" data-acc data-flip-id="${t.id}" style="--hue:${t.hue}">
            <div class="task-head">
              <label class="check" data-tip="${t.status === 'done' ? '取消完成' : `闭环方式：${clMeta.label}`}">
                <input type="checkbox" data-task-check="${t.id}" ${t.status === 'done' ? 'checked' : ''} />
                <span class="check-box"><svg class="ic"><use href="#i-check"/></svg></span>
              </label>
              <div class="task-main" data-acc-trigger>
                <div class="task-title-row">
                  <span class="prio-dot ${t.prio}"></span>
                  <span class="task-title">${escapeHtml(t.title)}</span>
                  <span class="pill ${sm.cls}">${sm.label}</span>
                  <span class="closure-badge ${t.status === 'done' ? 'is-proved' : clMeta.cls}">${closureIconSvg(t.closureType || 'check')}${t.status === 'done' ? '已闭环' : clMeta.label}</span>
                  ${t.isToday ? '<span class="tag" style="--hue:var(--accent)">今日</span>' : ''}
                  ${t.repeat ? `<span class="tag" style="--hue:var(--c-schedule)" data-tip="${t.cron ? 'Cron: ' + escapeHtml(t.cron) : '重复任务'}"><svg class="ic"><use href="#i-refresh"/></svg>${escapeHtml(t.repeat)}${t.cron ? ` · <code>${escapeHtml(t.cron)}</code>` : ''}</span>` : ''}
                </div>
                <div class="task-meta">
                  ${t.goalId
                    ? `<button type="button" class="ent-link" style="--hue:var(--c-plan)" data-jump-goal="${t.goalId}" data-jump-ms="${t.msId || ''}"><svg class="ic"><use href="#i-target"/></svg>${escapeHtml(t.goal)} ↗</button>`
                    : `<button type="button" class="ent-link" style="--hue:var(--c-explore)" data-upgrade-ai="${t.id}"><svg class="ic"><use href="#i-sparkle"/></svg>临时任务 · 交给 AI 探索 ↗</button>`
                  }
                  ${t.topicId ? `<button type="button" class="ent-link" style="--hue:var(--c-explore)" data-jump-topic="${t.topicId}"><svg class="ic"><use href="#i-chat"/></svg>原会话 ↗</button>` : ''}
                  ${linkedEv ? `<button type="button" class="ent-link" style="--hue:var(--c-schedule)" data-jump-ev="${linkedEv.id}"><svg class="ic"><use href="#i-calendar"/></svg>日程 ${formatHour(linkedEv.start)} ↗</button>` : ''}
                  ${stMeta ? `<button type="button" class="studio-jump-btn" style="--hue:${stMeta.hue}" data-enter-space="${t.studioId}">${escapeHtml(stMeta.name)} ↗</button>` : ''}
                  <span><svg class="ic"><use href="#i-clock"/></svg>预计 ${escapeHtml(t.dur)}</span>
                  <span class="spent-badge">已用 ${formatSpent(t.spentSecs)}</span>
                </div>
              </div>
              <div class="task-right">
                ${t.status !== 'done' ? `<button type="button" class="timer-btn ${isTiming ? 'is-running' : ''}" data-timer-btn="${t.id}" data-ripple>${isTiming ? `⏸ 暂停 ${formatClock(getActiveElapsedSecs())}` : '▶ 开始做'}</button>` : ''}
                <div class="task-prog"><div class="task-prog-bar"><i style="--w:${t.progress}%"></i></div><b>${t.progress}%</b></div>
                <button type="button" class="btn-icon sm" data-acc-trigger aria-label="展开或收起"><svg class="ic acc-chev"><use href="#i-down"/></svg></button>
              </div>
            </div>
            <div class="acc-body"><div class="acc-inner">
              <div class="task-detail">
                <div class="task-ac">
                  <small>验收与闭环</small>
                  <span style="flex:1">${escapeHtml(t.ac)}（标准：<b>${closureIconSvg(t.closureType || 'check')}${clMeta.label}</b>）</span>
                  ${t.status !== 'done' ? `<button type="button" class="btn btn-primary sm" data-open-closure="${t.id}" data-ripple><span class="btn-label">提交闭环证明</span></button>` : ''}
                </div>
                ${t.closureProof ? `<div class="action-proof-line"><span>✓ 闭环证明：<b>${escapeHtml(t.closureProof.value)}</b></span>${t.closureProof.note ? `<span>· 备注：${escapeHtml(t.closureProof.note)}</span>` : ''}</div>` : ''}
                ${t.status === 'blocked' && t.blocker ? `<div class="task-blocker-box"><b><svg class="ic"><use href="#i-alert"/></svg>阻塞 ${t.blocker.days} 天</b><p>${escapeHtml(t.blocker.reason)}</p><div class="task-blocker-draft">AI 起草：${escapeHtml(t.blocker.draft)}</div><div class="task-blocker-actions"><button class="btn btn-primary sm" data-task-action="followup" data-id="${t.id}" data-ripple><span class="btn-label">发送跟进</span></button><button class="btn btn-ghost sm" data-task-action="unblock" data-id="${t.id}">解除阻塞</button></div></div>` : ''}
                <div class="ev-section">
                  <h4>进展与证据（${t.evidence.length}）</h4>
                  <div class="ev-list">${t.evidence.length ? t.evidence.map((ev) => `<div class="ev-item"><svg class="ic"><use href="#i-check"/></svg><span>${escapeHtml(ev.text)}</span><time>${escapeHtml(ev.time)}</time></div>`).join('') : '<div class="ev-item"><span class="muted">暂无记录</span></div>'}</div>
                  <form class="ev-form" data-ev-form="${t.id}"><input class="input" placeholder="补充进展或验收证据…" /><button class="btn btn-ghost sm" type="submit">添加</button></form>
                </div>
                <div class="task-foot">
                  <div class="task-foot-left">
                    <button class="btn btn-ghost sm" data-task-action="bump" data-id="${t.id}">推进 +25%</button>
                    <button class="btn btn-ghost sm" data-upgrade-ai="${t.id}"><svg class="ic"><use href="#i-sparkle"/></svg>${t.topicId ? '回 01 续聊优化' : '交给 AI 深度拆解'}</button>
                  </div>
                  <button type="button" class="btn-icon sm" data-task-action="delete" data-id="${t.id}" data-tip="删除" aria-label="删除任务"><svg class="ic"><use href="#i-trash"/></svg></button>
                </div>
              </div>
            </div></div>
          </article>
        `;
      }).join('') || '<div class="block" style="text-align:center;color:var(--ink-3);padding:32px">当前筛选条件下暂无任务</div>';
    };
    if (useFlip) M().flip(host, mutate, '.task-card[data-flip-id]'); else mutate();
  }

  function bindExecute() {
    const page = document.querySelector('.page[data-page="execute"]'); if (!page) return;
    page.addEventListener('seg:change', (e) => {
      if (e.detail.name === 'exec-scope') { store.execScope = e.detail.value; renderTasks(true); }
      else if (e.detail.name === 'filter') { store.taskFilter = e.detail.value; renderTasks(true); }
    });
    document.getElementById('exec-prio-sel')?.addEventListener('change', (e) => { store.execPrio = e.target.value; renderTasks(true); });
    document.getElementById('exec-space-sel')?.addEventListener('change', (e) => { store.execSpace = e.target.value; renderTasks(true); });
    document.getElementById('exec-search')?.addEventListener('input', (e) => { store.execQuery = e.target.value; renderTasks(false); });

    page.querySelector('[data-filter-go="blocked"]')?.addEventListener('click', () => {
      page.querySelector('[data-seg="exec-scope"] button[data-val="all"]')?.click();
      page.querySelector('[data-seg="filter"] button[data-val="blocked"]')?.click();
    });
    page.querySelector('[data-action="reload-tasks"]')?.addEventListener('click', () => {
      const h = document.getElementById('task-list');
      h.innerHTML = Array.from({ length: 3 }, () => '<div class="task-card task-skel"><span class="skeleton s-line w60"></span><span class="skeleton s-line w90"></span></div>').join('');
      setTimeout(() => renderTasks(false), Math.max(180, M().dur(500)));
    });
    page.querySelector('[data-action="sync"]')?.addEventListener('click', () => M().toast('已同步所有工坊进展与日历状态', { type: 'ok' }));

    const host = document.getElementById('task-list');
    host?.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-task-check]'); if (!cb) return;
      const t = store.tasks.find((x) => x.id === cb.dataset.taskCheck); if (!t) return;
      if (cb.checked) {
        if ((t.closureType || 'check') !== 'check') cb.checked = false;
        requestClosure({ taskId: t.id, goalId: t.goalId, title: t.title, ac: t.ac, closureType: t.closureType || 'check', triggerEl: cb.closest('.check') });
      } else {
        syncClosureState({ taskId: t.id, goalId: t.goalId, done: false });
      }
    });
    host?.addEventListener('submit', (e) => {
      const f = e.target.closest('[data-ev-form]'); if (!f) return; e.preventDefault();
      const val = f.querySelector('input').value.trim(); if (!val) return;
      const t = store.tasks.find((x) => x.id === f.dataset.evForm);
      if (t) { t.evidence.unshift({ text: val, time: '刚刚' }); t.progress = Math.min(100, t.progress + 10); renderTasks(false); }
    });
    host?.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-task-action]'); if (!b) return;
      const t = store.tasks.find((x) => x.id === b.dataset.id); if (!t) return;
      if (b.dataset.taskAction === 'bump') { t.progress = Math.min(100, t.progress + 25); if (t.progress === 100) t.status = 'done'; renderTasks(false); updateExecStats(); }
      else if (b.dataset.taskAction === 'followup') { M().btnSuccess(b, { keepText: '已发送', onDone: () => { t.evidence.unshift({ text: '已发送 AI 跟进消息', time: '刚刚' }); renderTasks(false); } }); }
      else if (b.dataset.taskAction === 'unblock') { t.status = 'doing'; renderTasks(true); updateExecStats(); }
      else if (b.dataset.taskAction === 'delete') {
        if (await M().confirmModal({ title: '删除任务？', body: `移除「${t.title}」`, okText: '删除', danger: true })) {
          store.tasks = store.tasks.filter((x) => x.id !== t.id); renderTasks(true); updateExecStats();
          LoopBridge.del('/api/v1/tasks/' + encodeURIComponent(LoopBridge.resolveId(t.id)));
        }
      }
    });
  }

  /* =========================================================
     6. 05 复盘评估 REVIEW（含 16 周专注热点图） & 06 记忆沉淀 MEMORY
     ========================================================= */
  function renderHeatmap() {
    const host = document.getElementById('review-heatmap');
    const summary = document.getElementById('hm-summary');
    if (!host) return;

    const totalWeeks = 16;
    const totalDays = totalWeeks * 7;
    const endDate = new Date(2026, 11, 16); // 2026-12-16
    const todayExtraHrs = +(store.tasks.reduce((s, t) => s + (t.spentSecs || 0), 0) / 3600).toFixed(1);

    const cells = [];
    let totalHours = 0;
    const months = [];

    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(endDate);
      d.setDate(endDate.getDate() - i);
      const col = Math.floor((totalDays - 1 - i) / 7);
      const row = (totalDays - 1 - i) % 7;
      if (row === 0) {
        months.push(d.getDate() <= 7 ? `${d.getMonth() + 1}月` : '');
      }
      // Deterministic realistic pattern + 12-day active streak ending today
      const seed = (d.getDate() * 17 + (d.getMonth() + 1) * 31 + i * 7) % 100;
      let hrs = 0;
      if (i < 12) {
        hrs = +(2.0 + (seed % 32) / 10).toFixed(1);
      } else if (seed > 24) {
        hrs = +(0.6 + (seed % 42) / 10).toFixed(1);
      }
      if (i === 0) hrs = +(Math.max(hrs, 2.4) + todayExtraHrs * 0.25).toFixed(1);
      totalHours += hrs;

      const lv = hrs === 0 ? 0 : hrs < 1.5 ? 1 : hrs < 2.8 ? 2 : hrs < 4.0 ? 3 : 4;
      const tasksDone = lv === 0 ? 0 : Math.max(1, Math.round(hrs * 0.9));
      const dateLbl = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
      cells.push(`<i class="hm-cell hm-lv${lv}" style="--hi:${col * 2 + row}" data-tip="${dateLbl} · 专注 ${hrs}h · 完成 ${tasksDone} 项任务"></i>`);
    }

    if (summary) {
      summary.textContent = `近 16 周 · 连续打卡 12 天 · 累计深度专注 ${totalHours.toFixed(1)}h`;
    }

    host.innerHTML = `
      <div class="hm-layout">
        <div class="hm-days"><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div>
        <div>
          <div class="hm-months">${months.map((m) => `<span>${m}</span>`).join('')}</div>
          <div class="hm-grid">${cells.join('')}</div>
        </div>
      </div>
    `;
  }

  function renderReview() {
    const data = store.reviewData[store.reviewPeriod] || store.reviewData.w;
    const page = document.querySelector('.page[data-page="review"]'); if (!page) return;
    page.querySelector('.page-head .eyebrow').textContent = data.eyebrow;
    page.querySelector('.page-head .hl').textContent = data.pct;
    const maxV = Math.max(...data.bars.flatMap((b) => [b.plan, b.real]), 1);
    document.getElementById('chart').innerHTML = data.bars.map((b, i) => `
      <div class="ch-group"><div class="ch-bars"><div class="ch-bar plan" style="--h:${Math.round((b.plan / maxV) * 92)}%;--bi:${i}" data-tip="${b.label} 计划 ${b.plan}h"></div><div class="ch-bar real" style="--h:${Math.round((b.real / maxV) * 92)}%;--bi:${i + 0.5}" data-tip="${b.label} 实际 ${b.real}h"></div></div><span class="ch-lbl">${b.label}</span></div>
    `).join('');
    document.getElementById('goal-bars').innerHTML = data.goals.map((g) => `
      <li><div class="gb-top"><b>${escapeHtml(g.name)}</b><span>${g.real}% / ${g.exp}%</span></div><div class="gb"><i class="gb-exp" style="--w:${g.exp}%"></i><i class="gb-real" style="--w:${g.real}%;--hue:${g.hue}"></i></div></li>
    `).join('');
  }

  function bindReview() {
    const page = document.querySelector('.page[data-page="review"]'); if (!page) return;
    page.addEventListener('seg:change', (e) => { if (e.detail.name === 'period') { store.reviewPeriod = e.detail.value; renderReview(); } });
    page.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action="adopt-sug"]'); if (!b) return;
      const sug = b.closest('.sug'); if (store.adoptedSugs.has(sug.dataset.sug)) return;
      M().btnSuccess(b, { loadingMs: 280, holdMs: 650, keepText: '已采纳', onDone: () => { store.adoptedSugs.add(sug.dataset.sug); sug.classList.add('is-adopted'); } });
      LoopBridge.post('/api/v1/review/suggestions/' + encodeURIComponent(sug.dataset.sug) + '/adopt');
    });
  }

  function updateMemoryCount() {
    M().setOdo(document.getElementById('mem-count'), store.memories.length);
    const inbox = document.getElementById('inbox');
    const pending = inbox ? inbox.querySelectorAll('.inbox-item').length : 0;
    const badge = document.querySelector('[data-route-link="memory"] .nav-count');
    if (badge) { badge.textContent = pending; badge.hidden = pending === 0; }
    if (inbox && pending === 0 && !inbox.querySelector('.inbox-empty')) inbox.innerHTML = '<li class="inbox-empty">待确认列表已清空 · 你的长期记忆完全由你掌控 ✓</li>';
  }

  function renderMemories(useFlip = false) {
    const grid = document.getElementById('mem-grid'); if (!grid) return;
    const q = store.memSearch.trim().toLowerCase();
    grid.classList.toggle('is-list', store.memView === 'list');
    const mutate = () => {
      const list = store.memories
        .filter((m) => store.memFilter === 'all' || m.kind === store.memFilter)
        .filter((m) => !q || m.text.toLowerCase().includes(q) || m.source.toLowerCase().includes(q))
        .slice()
        .sort((a, b) => {
          if (store.memSort === 'oldest') return (a.ts || a.date).localeCompare(b.ts || b.date);
          if (store.memSort === 'conf') return (b.conf || 0) - (a.conf || 0);
          return (b.ts || b.date).localeCompare(a.ts || a.date);
        });

      if (list.length === 0) {
        grid.innerHTML = '<div class="block" style="grid-column:1/-1;text-align:center;color:var(--ink-3);padding:32px">当前筛选下没有记忆</div>';
        return;
      }

      if (store.memView === 'list') {
        grid.innerHTML = list.map((m) => `
          <article class="mem-row" data-flip-id="${m.id}">
            <span class="kind ${m.kind}">${KIND_LABELS[m.kind] || m.kind}</span>
            <p>${escapeHtml(m.text)}</p>
            <span class="mem-row-src">${escapeHtml(m.source)} · ${m.conf}%</span>
            <span class="mem-row-ts">${escapeHtml(m.ts || m.date)}</span>
            <button class="mem-revoke" type="button" data-revoke-mem="${m.id}">撤回</button>
          </article>
        `).join('');
      } else {
        grid.innerHTML = list.map((m) => `
          <article class="mem-card" data-flip-id="${m.id}" tabindex="0">
            <div class="mem-card-top"><span class="kind ${m.kind}">${KIND_LABELS[m.kind] || m.kind}</span><span class="mem-card-date">${escapeHtml(m.ts || m.date)}</span></div>
            <p>${escapeHtml(m.text)}</p>
            <div class="mem-card-reveal"><span>来源：${escapeHtml(m.source)} · ${m.conf}%</span><button class="mem-revoke" type="button" data-revoke-mem="${m.id}">撤回</button></div>
          </article>
        `).join('');
      }
    };
    if (useFlip) M().flip(grid, mutate, '[data-flip-id]'); else mutate();
  }

  function bindMemory() {
    const page = document.querySelector('.page[data-page="memory"]'); if (!page) return;
    page.addEventListener('seg:change', (e) => {
      if (e.detail.name === 'mem') { store.memFilter = e.detail.value; renderMemories(true); }
      else if (e.detail.name === 'mem-view') { store.memView = e.detail.value; renderMemories(false); }
    });
    document.getElementById('mem-sort')?.addEventListener('change', (e) => { store.memSort = e.target.value; renderMemories(true); });
    document.getElementById('mem-search')?.addEventListener('input', (e) => { store.memSearch = e.target.value; renderMemories(false); });
    page.querySelector('[data-action="confirm-all-mem"]')?.addEventListener('click', () => {
      const items = Array.from(document.querySelectorAll('#inbox .inbox-item'));
      if (items.length === 0) return;
      items.forEach((item, idx) => {
        const newMemId = 'm-' + Date.now() + '-' + idx;
        const memText = item.dataset.text || item.querySelector('p').textContent;
        const memKind = item.dataset.kind || 'pref';
        store.memories.unshift({
          id: newMemId,
          kind: memKind,
          text: memText,
          source: '本周对话批量确认',
          date: '2026-12-17',
          ts: `2026-12-17 00:${String(25 - idx).padStart(2, '0')}`,
          conf: 96,
        });
        LoopBridge.post('/api/v1/memories/direct', { kind: memKind, text: memText, source: '本周对话批量确认' }).then((r) => { if (r && r.id) LoopBridge.bindId(newMemId, r.id); });
        item.remove();
      });
      renderMemories(true); updateMemoryCount();
      M().toast(`已批量确认 ${items.length} 条记忆并按最新时间置顶`, { type: 'ok' });
    });
    document.getElementById('inbox')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mem]'); if (!btn) return;
      const item = btn.closest('.inbox-item'); if (!item || item.classList.contains('is-leaving')) return;
      item.classList.add('is-leaving');
      if (btn.dataset.mem === 'confirm') {
        M().burstAt(btn, 'var(--c-memory)');
        setTimeout(() => {
          const newMemId = 'm-' + Date.now();
          const memText = item.dataset.text || item.querySelector('p').textContent;
          const memKind = item.dataset.kind || 'pref';
          store.memories.unshift({ id: newMemId, kind: memKind, text: memText, source: '本周对话确认', date: '2026-12-17', ts: '2026-12-17 00:26', conf: 96 });
          LoopBridge.post('/api/v1/memories/direct', { kind: memKind, text: memText, source: '本周对话确认' }).then((r) => { if (r && r.id) LoopBridge.bindId(newMemId, r.id); });
          item.remove(); renderMemories(true); updateMemoryCount(); M().toast('已确认写入长期记忆', { type: 'ok' });
        }, Math.max(80, M().dur(240)));
      } else {
        setTimeout(() => { item.remove(); updateMemoryCount(); }, Math.max(80, M().dur(240)));
      }
    });
    document.getElementById('mem-grid')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-revoke-mem]'); if (!btn) return;
      const idx = store.memories.findIndex((m) => m.id === btn.dataset.revokeMem); if (idx === -1) return;
      if (await M().confirmModal({ title: '撤回长期记忆？', body: store.memories[idx].text, okText: '撤回', danger: true })) {
        store.memories.splice(idx, 1); renderMemories(true); updateMemoryCount();
        LoopBridge.del('/api/v1/memories/' + encodeURIComponent(LoopBridge.resolveId(btn.dataset.revokeMem)));
      }
    });
  }

  /* =========================================================
     7. 全局随身 AI 副驾驶（支持 Hub 6 模块 + 专业工坊）
     ========================================================= */
  function updateCopilotBadge() {
    const pending = store.proposals.filter((p) => p.status === 'pending').length;
    const b = document.getElementById('cp-badge');
    if (b) { b.textContent = pending; b.hidden = pending === 0; }
  }

  function syncCopilotContext() {
    let hue = 'var(--accent)';
    let ctx = '<b>今日概览</b> · Hub 总控台';
    let quick = [
      { label: '新建周期复盘任务', prompt: '创建一个每周一二三 21:00 的复盘任务' },
      { label: '一键无冲突排期', prompt: '帮我把待排期任务无冲突排入唯一日历' },
    ];

    if (store.activeSpace !== 'hub') {
      const st = store.studios[store.activeSpace];
      hue = st.hue;
      ctx = `<b>${escapeHtml(st.name)}</b> · ${escapeHtml(st.stages[st.activeStageIdx].name)}`;
      quick = [
        { label: '将当前子步骤排入唯一日历', prompt: '帮我把本工坊待办子步骤排入主控台唯一日历' },
        { label: '生成本阶段产出草稿', prompt: '帮我为当前工坊阶段起草一份产出物提纲' },
      ];
    } else if (currentRoute === 'explore') {
      const t = getActiveTopic();
      hue = 'var(--c-explore)';
      ctx = `<b>01 探索与设计</b> · ${escapeHtml(t.title)}（${t.clarity}%）`;
      quick = [
        { label: '模拟分析 GitHub 截图', prompt: '帮我拉取并分析一个 GitHub 开源仓库截图' },
        { label: '融合 A+B 生成方案 D', prompt: '融合当前方案 A 和 B 生成混合方案' },
      ];
    } else if (currentRoute === 'plan') {
      hue = 'var(--c-plan)';
      ctx = `<b>02 目标规划</b> · ${escapeHtml(getActiveGoal().title.slice(0, 16))}`;
      quick = [
        { label: '补全缺失验收标准', prompt: '补全当前目标里缺失的验收标准' },
        { label: '拆解一条新行动', prompt: '为当前里程碑拆解一条可量化行动' },
      ];
    } else if (currentRoute === 'schedule') {
      hue = 'var(--c-schedule)';
      ctx = `<b>03 唯一时间安排</b> · ${store.backlog.length} 项待排`;
      quick = [{ label: '一键无冲突排期', prompt: '帮我把所有待排任务无冲突排入日历' }];
    } else if (currentRoute === 'execute') {
      hue = 'var(--c-execute)';
      ctx = `<b>04 执行跟踪</b> · ${store.tasks.filter((t) => t.status === 'blocked').length} 项阻塞`;
      quick = [{ label: '处理超时阻塞', prompt: '处理阻塞任务并推荐并行任务' }];
    }

    const ctxEl = document.getElementById('cp-ctx');
    const qEl = document.getElementById('cp-quick');
    if (ctxEl) { ctxEl.style.setProperty('--cp-hue', hue); ctxEl.innerHTML = `<span class="cp-ctx-dot"></span><span class="cp-ctx-text">上下文：${ctx}</span>`; }
    if (qEl) qEl.innerHTML = quick.map((q) => `<button type="button" data-cp-quick="${escapeHtml(q.prompt)}">${escapeHtml(q.label)}</button>`).join('');
    updateCopilotBadge();
  }

  function renderCopilotFeed() {
    const feed = document.getElementById('cp-feed'); if (!feed) return;
    let html = store.cpMessages.length === 0 ? '<div class="cp-msg ai"><div class="cp-bubble">我是随身 <b>AI 副驾驶</b>，跨「个人主控台」与「专业工坊」实时跟随上下文。所有变更均通过 <b>提议 → 批准执行</b> 卡片确认。</div></div>' : '';
    store.proposals.forEach((p) => {
      html += `
        <div class="cp-proposal ${p.status === 'approved' ? 'is-approved' : p.status === 'ignored' ? 'is-ignored' : ''}" style="--hue:${p.hue}">
          <div class="cp-prop-top"><span class="tag" style="--hue:${p.hue}">${escapeHtml(p.module)} · AI 提议</span><span class="pill ${p.status === 'approved' ? 'ok' : ''}">${p.status === 'approved' ? '已批准执行 ✓' : p.status === 'ignored' ? '已忽略' : '待审批'}</span></div>
          <div class="cp-prop-title">${escapeHtml(p.title)}</div>
          <div class="cp-prop-desc">${escapeHtml(p.desc)}</div>
          ${p.status === 'pending' ? `<div class="cp-prop-acts"><button type="button" class="btn btn-primary sm" data-approve-prop="${p.id}" data-ripple><span class="btn-label">批准执行</span></button><button type="button" class="btn btn-ghost sm" data-ignore-prop="${p.id}">忽略</button></div>` : ''}
        </div>
      `;
    });
    store.cpMessages.forEach((m) => { html += `<div class="cp-msg ${m.role}"><div class="cp-bubble">${m.html}</div></div>`; });
    feed.innerHTML = html; feed.scrollTop = feed.scrollHeight;
    updateCopilotBadge();
  }

  function executeProposal(prop) {
    if (!prop || prop.status !== 'pending') return;
    prop.status = 'approved';
    if (prop.execType === 'move-reading') {
      document.querySelectorAll('.timeline .tl-item').forEach((li) => { if (li.textContent.includes('阅读 DDIA')) { li.querySelector('time').textContent = '13:00'; li.querySelector('small').textContent = '已调至午饭后 30 分钟'; li.classList.add('done'); } });
      M().toast('已批准：阅读已移至午饭后 13:00', { type: 'ok' });
    } else if (prop.execType === 'unblock-parallel') {
      const tk = store.tasks.find((t) => t.id === 'tk-1'); if (tk) tk.evidence.unshift({ text: '副驾驶已发送跟进并启用并行任务', time: '刚刚' });
      if (currentRoute === 'execute') renderTasks(true); M().toast('已批准：跟进消息已记入证据', { type: 'ok' });
    } else if (prop.execType === 'fix-plan-ac') {
      store.goals.forEach((g) => g.phases.forEach((p) => p.milestones.forEach((m) => m.actions.forEach((a) => { if (!a.ac || a.missingAc) { a.ac = '验收：发布 6 期且单期完播率 ≥ 45%'; a.missingAc = false; a.fixedAc = true; } }))));
      if (currentRoute === 'plan') renderPlan(); M().toast('已批准：已补全验收标准', { type: 'ok' });
    } else if (prop.execType === 'create-cron-task') {
      store.tasks.unshift({ id: 'tk-cp-' + Date.now(), title: prop.payload.title, goal: '副驾驶周期任务', studioId: null, status: 'todo', prio: 'mid', dur: '30m', progress: 0, hue: 'var(--c-schedule)', tags: ['周期'], due: '周期', repeat: prop.payload.short, cron: prop.payload.cron, ac: `Cron: ${prop.payload.cron}`, evidence: [] });
      LoopBridge.post('/api/v1/copilot/proposals/' + encodeURIComponent(LoopBridge.resolveId(prop.id)) + '/decide', { action: 'approve' });
      if (currentRoute === 'execute') renderTasks(true); updateExecStats();
      M().toast(`已创建周期任务（${prop.payload.cron}）`, { type: 'ok' });
    } else if (prop.execType === 'run-autoschedule') {
      switchWorkspace('hub', 'schedule'); setTimeout(runAutoSchedule, 300);
    } else if (prop.execType === 'studio-draft') {
      const st = store.studios[store.activeSpace];
      if (st) { st.stages[st.activeStageIdx].artifacts.unshift({ icon: '#i-sparkle', title: 'AI 副驾驶起草的产出物大纲.md', meta: '刚刚生成 · 已回流主控台' }); renderStudio(); }
      M().toast('产出物草稿已写入当前工坊阶段', { type: 'ok' });
    }
    renderCopilotFeed(); syncCopilotContext();
  }

  function handleCopilotPrompt(text) {
    if (!text) return;
    store.cpMessages.push({ role: 'user', html: escapeHtml(text) });
    LoopBridge.post('/api/v1/copilot/chat', { text, route: currentRoute, space: store.activeSpace });
    renderCopilotFeed();
    setTimeout(() => {
      if (text.includes('GitHub') || text.includes('截图')) {
        M().closeCopilot(); switchWorkspace('hub', 'explore'); triggerMultimodalDemo('github');
      } else if (text.includes('周一') || text.includes('周期') || text.includes('Cron')) {
        const cron = text.includes('一二三') ? '0 21 * * 1,2,3' : '0 21 * * 1-5';
        const info = describeCron(cron);
        store.proposals.push({ id: 'prop-' + Date.now(), module: '快收集 · Cron', hue: 'var(--c-schedule)', title: '新建晚间复盘周期任务', desc: `已解析周期规则：${info.text}（Cron: ${cron}），批准后写入执行跟踪。`, status: 'pending', execType: 'create-cron-task', payload: { title: '晚间 30 分钟复盘与记忆整理', cron, short: info.short } });
        store.cpMessages.push({ role: 'ai', html: `已生成 Cron 周期任务提议（<code>${cron}</code>），请点击上方「批准执行」。` });
      } else if (text.includes('排期') || text.includes('日历')) {
        store.proposals.push({ id: 'prop-' + Date.now(), module: '唯一日历', hue: 'var(--c-schedule)', title: '一键执行跨空间无冲突排期', desc: `将主控台与各专业工坊共 ${store.backlog.length} 项待排任务无冲突落位。`, status: 'pending', execType: 'run-autoschedule' });
      } else if (text.includes('产出') || text.includes('大纲')) {
        store.proposals.push({ id: 'prop-' + Date.now(), module: '专业工坊', hue: 'var(--c-research)', title: '为当前工坊阶段起草产出物大纲', desc: '基于 01 课题档案与历史脚本生成结构化提纲并登记为产出物。', status: 'pending', execType: 'studio-draft' });
      } else if (text.includes('融合')) {
        switchWorkspace('hub', 'explore'); sendExploreMessage('融合方案 A 和 B 生成混合方案');
      } else {
        store.cpMessages.push({ role: 'ai', html: `已收到指令「${escapeHtml(text)}」。你可以让我建 Cron 周期任务、执行跨空间无冲突排期、融合研究方案或起草工坊产出物。` });
      }
      renderCopilotFeed();
    }, Math.max(180, M().dur(400)));
  }

  function bindCopilot() {
    const panel = document.getElementById('copilot-panel'); if (!panel) return;
    panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-cp]')) { M().closeCopilot(); return; }
      const q = e.target.closest('[data-cp-quick]'); if (q) { handleCopilotPrompt(q.dataset.cpQuick); return; }
      const app = e.target.closest('[data-approve-prop]');
      if (app) { const p = store.proposals.find((x) => x.id === app.dataset.approveProp); if (p) M().btnSuccess(app, { loadingMs: 220, holdMs: 380, onDone: () => executeProposal(p) }); return; }
      if (app) { LoopBridge.post('/api/v1/copilot/proposals/' + encodeURIComponent(LoopBridge.resolveId(p.dataset.approveProp || p.id)) + '/decide', { action: 'approve' }); }
      const ign = e.target.closest('[data-ignore-prop]');
      if (ign) { const p = store.proposals.find((x) => x.id === ign.dataset.ignoreProp); if (p) { p.status = 'ignored'; renderCopilotFeed(); } }
    });
    document.getElementById('cp-form')?.addEventListener('submit', (e) => {
      e.preventDefault(); const inp = document.getElementById('cp-input'); const v = inp.value.trim(); if (!v) return; inp.value = ''; handleCopilotPrompt(v);
    });
  }

  /* =========================================================
     8. HOME / MOTION LAB / COMMAND PALETTE / GLOBAL
     ========================================================= */
  function bindHome() {
    const inp = document.getElementById('home-input');
    const send = document.querySelector('[data-send="home"]');
    if (inp && send) {
      const sync = () => send.classList.toggle('is-ready', inp.value.trim().length > 0);
      inp.addEventListener('input', sync);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); const t = inp.value.trim(); inp.value = ''; sync(); createNewExploreTopic(t); navigate('explore'); } });
      send.addEventListener('click', () => { const t = inp.value.trim(); if (t) { inp.value = ''; sync(); createNewExploreTopic(t); navigate('explore'); } else inp.focus(); });
    }

    // 首页 AI 建议已改为上下抽屉卡片，逻辑在 js/ai-deck.js 中（支持多条、无限循环）

    // Home Today task filter + checkbox + timer triggers
    const homePage = document.querySelector('.page[data-page="home"]');
    homePage?.addEventListener('seg:change', (e) => {
      if (e.detail.name === 'home-today-filter') {
        store.homeTodayFilter = e.detail.value;
        renderHomeToday();
      }
    });

    homePage?.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-home-check]');
      if (!cb) return;
      const task = store.tasks.find((t) => t.id === cb.dataset.homeCheck);
      if (!task) return;
      if (cb.checked) {
        if ((task.closureType || 'check') !== 'check') cb.checked = false;
        if (store.timer.taskId === task.id) pauseTaskTimer(false, true);
        requestClosure({ taskId: task.id, goalId: task.goalId, title: task.title, ac: task.ac, closureType: task.closureType || 'check', triggerEl: cb.closest('.check') });
      } else {
        syncClosureState({ taskId: task.id, goalId: task.goalId, done: false });
      }
    });

    // Global timer & bidirectional entity jump delegation
    document.addEventListener('click', (e) => {
      const tBtn = e.target.closest('[data-timer-btn]');
      if (tBtn) { startTaskTimer(tBtn.dataset.timerBtn); return; }
      if (e.target.closest('[data-timer-pause]')) { pauseTaskTimer(false); return; }
      if (e.target.closest('[data-timer-done]')) { pauseTaskTimer(true); return; }
      if (e.target.closest('[data-go-today-exec]')) { store.execScope = 'today'; store.taskFilter = 'all'; return; }

      const jGoal = e.target.closest('[data-jump-goal]');
      if (jGoal) { e.stopPropagation(); jumpToGoal(jGoal.dataset.jumpGoal, jGoal.dataset.jumpMs || null); return; }
      const jTopic = e.target.closest('[data-jump-topic]');
      if (jTopic) { e.stopPropagation(); jumpToTopic(jTopic.dataset.jumpTopic); return; }
      const jTask = e.target.closest('[data-jump-task]');
      if (jTask) { e.stopPropagation(); jumpToTask(jTask.dataset.jumpTask); return; }
      const jEv = e.target.closest('[data-jump-ev]');
      if (jEv) { e.stopPropagation(); jumpToEvent(jEv.dataset.jumpEv); return; }
      const upAi = e.target.closest('[data-upgrade-ai]');
      if (upAi) { e.stopPropagation(); upgradeTempTaskToAI(upAi.dataset.upgradeAi); return; }
      const openCl = e.target.closest('[data-open-closure]');
      if (openCl) {
        e.stopPropagation();
        const t = store.tasks.find((x) => x.id === openCl.dataset.openClosure);
        if (t) requestClosure({ taskId: t.id, goalId: t.goalId, title: t.title, ac: t.ac, closureType: t.closureType || 'note' });
      }
    });
  }

  function bindMotionLab() {
    const page = document.querySelector('.page[data-page="motion"]'); if (!page) return;
    page.querySelector('[data-action="play-tokens"]')?.addEventListener('click', () => { const c = page.querySelector('.tokens-card'); c.classList.remove('is-playing'); void c.offsetWidth; c.classList.add('is-playing'); });
    const shareStage = document.getElementById('share-stage');
    shareStage?.addEventListener('click', (e) => {
      const th = e.target.closest('.share-thumb'); if (!th || shareStage.querySelector('.share-expanded')) return;
      const first = th.getBoundingClientRect();
      const exp = document.createElement('div'); exp.className = 'share-expanded'; exp.style.setProperty('--hue', th.style.getPropertyValue('--hue'));
      exp.innerHTML = `<div class="share-expanded-head"><b>方案 ${escapeHtml(th.textContent)} · FLIP</b><button class="btn-icon sm" type="button" aria-label="关闭"><svg class="ic"><use href="#i-x"/></svg></button></div><p>点击任意处收回原位。</p>`;
      th.classList.add('is-hidden-src'); shareStage.appendChild(exp);
      const last = exp.getBoundingClientRect();
      if (M().mult() > 0) exp.animate([{ transform: `translate3d(${first.left - last.left}px,${first.top - last.top}px,0) scale(${first.width / last.width},${first.height / last.height})` }, { transform: 'none' }], { duration: Math.max(180, M().dur(440)), easing: 'cubic-bezier(.22,1,.36,1)' });
      exp.addEventListener('click', () => { exp.remove(); th.classList.remove('is-hidden-src'); });
    });
    page.querySelector('[data-action="demo-success"]')?.addEventListener('click', (e) => M().btnSuccess(e.currentTarget));
    page.querySelector('[data-action="odo-up"]')?.addEventListener('click', () => M().setOdo(document.getElementById('lab-odo'), Math.floor(100 + Math.random() * 899)));
    page.querySelectorAll('[data-toast]').forEach((b) => b.addEventListener('click', () => M().toast(b.dataset.toast === 'ok' ? '操作成功 ✓' : b.dataset.toast === 'err' ? '网络错误，请重试' : 'AI 提示：明天有空闲时段', { type: b.dataset.toast })));
    const fl = document.getElementById('flip-list'); let fc = 4;
    page.querySelector('[data-action="flip-shuffle"]')?.addEventListener('click', () => M().flip(fl, () => Array.from(fl.children).sort(() => Math.random() - 0.5).forEach((el) => fl.appendChild(el))));
    page.querySelector('[data-action="flip-add"]')?.addEventListener('click', () => M().flip(fl, () => { if (fl.children.length >= 5) fl.lastElementChild.remove(); const li = document.createElement('li'); li.setAttribute('data-flip-id', String(fc++)); li.textContent = '新任务 #' + fc; fl.prepend(li); }));
    const sk = page.querySelector('#skel-stage .skel-demo');
    page.querySelector('[data-action="skel-toggle"]')?.addEventListener('click', () => { sk.classList.add('is-loading'); setTimeout(() => sk.classList.remove('is-loading'), 700); });
    if (sk) setTimeout(() => sk.classList.remove('is-loading'), 1200);
    page.querySelector('[data-action="demo-modal"]')?.addEventListener('click', () => M().confirmModal({ title: '从点击位置展开的弹窗', body: '仅用于不可逆确认操作。', okText: '明白了' }));
    page.querySelector('[data-action="demo-error"]')?.addEventListener('click', () => { const f = document.getElementById('err-field'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.querySelector('input').value)) M().fieldError(f, '邮箱格式不对，例如 feq@loop.ai'); else M().toast('校验通过 ✓', { type: 'ok' }); });

    // Tag Add / Remove Motion Lab demo
    const labTagList = document.getElementById('lab-tag-list');
    const labTagHues = ['var(--c-explore)', 'var(--c-research)', 'var(--c-schedule)', 'var(--accent)', 'var(--c-plan)', 'var(--c-memory)'];
    let labTagIdx = 0;
    labTagList?.addEventListener('click', (e) => {
      const del = e.target.closest('[data-tag-del]');
      if (del) M().removeTagChip(del.closest('.tag-chip'));
    });
    document.getElementById('lab-tag-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('lab-tag-input');
      const val = inp?.value.trim().replace(/^#/, '');
      if (!val) return;
      M().addTagChip(labTagList, { label: val, hue: labTagHues[labTagIdx++ % labTagHues.length] });
      inp.value = '';
    });

    // New motion: time strip grow
    document.querySelector('[data-action="replay-lab-time-strip"]')?.addEventListener('click', renderLabTimeStrip);
    renderLabTimeStrip();
  }

  let cmdLayer = null; let cmdSelIdx = 0; let cmdResults = [];
  function openCmdPalette() {
    if (!cmdLayer) {
      cmdLayer = document.createElement('div'); cmdLayer.className = 'cmd-layer'; cmdLayer.hidden = true;
      cmdLayer.innerHTML = `<div class="cmd-scrim" data-close-cmd></div><div class="cmd"><div class="cmd-head"><svg class="ic"><use href="#i-search"/></svg><input id="cmd-input" placeholder="搜索页面、专业工坊、快速建任务，或直接输入问题…" /><kbd>ESC</kbd></div><div class="cmd-body" id="cmd-body"></div><div class="cmd-foot"><span><kbd>N</kbd> 快收集 · <kbd>Ctrl+J</kbd> 副驾驶</span><span>Loop Hub &amp; Spoke</span></div></div>`;
      document.body.appendChild(cmdLayer);
      cmdLayer.addEventListener('click', (e) => { if (e.target.closest('[data-close-cmd]')) closeCmdPalette(); const it = e.target.closest('.cmd-item'); if (it) { closeCmdPalette(); cmdResults[Number(it.dataset.idx)]?.run(); } });
      cmdLayer.querySelector('#cmd-input').addEventListener('input', (e) => renderCmd(e.target.value));
      cmdLayer.querySelector('#cmd-input').addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); cmdSelIdx = Math.min(cmdResults.length - 1, cmdSelIdx + 1); highlightCmd(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); cmdSelIdx = Math.max(0, cmdSelIdx - 1); highlightCmd(); }
        else if (e.key === 'Enter') { e.preventDefault(); closeCmdPalette(); cmdResults[cmdSelIdx]?.run(); }
        else if (e.key === 'Escape') closeCmdPalette();
      });
    }
    cmdLayer.hidden = false; cmdLayer.querySelector('#cmd-input').value = ''; renderCmd('');
    requestAnimationFrame(() => { cmdLayer.classList.add('is-open'); cmdLayer.querySelector('#cmd-input').focus(); });
  }
  function closeCmdPalette() { if (!cmdLayer || cmdLayer.hidden) return; cmdLayer.classList.remove('is-open'); setTimeout(() => { if (!cmdLayer.classList.contains('is-open')) cmdLayer.hidden = true; }, 220); }
  function renderCmd(qRaw) {
    const q = qRaw.trim().toLowerCase();
    const all = [
      { g: '快捷操作', title: '快速记录闪念 / 临时任务（含 Cron 与冲突检测）', sub: '快捷键 N', hue: 'var(--c-execute)', run: () => openQuickCaptureModal('flash') },
      { g: '快捷操作', title: '打开任务执行时间记录', sub: '今日 / 本周 / 全部时间事实', hue: 'var(--c-schedule)', run: () => openTimeRecords() },
      { g: '快捷操作', title: '模拟发 GitHub 截图（OCR + 自动拉取仓库研究）', sub: '进入 01 探索与设计', hue: 'var(--c-explore)', run: () => { switchWorkspace('hub', 'explore'); triggerMultimodalDemo('github'); } },
      { g: '专业工坊', title: '进入【视频工作室】', sub: '6 步科普视频流水线（与主控台双向同步）', hue: 'var(--c-research)', run: () => switchWorkspace('studio-video') },
      { g: '专业工坊', title: '进入【开发工坊】', sub: 'Loop v0.2 开源架构与 PR 流水线', hue: 'var(--c-schedule)', run: () => switchWorkspace('studio-dev') },
      { g: '主控台模块', title: '01 探索与设计', sub: '多模态研究、方案对比与立项档案', hue: 'var(--c-explore)', run: () => switchWorkspace('hub', 'explore') },
      { g: '主控台模块', title: '02 目标规划', sub: '多目标三视图与工坊挂载', hue: 'var(--c-plan)', run: () => switchWorkspace('hub', 'plan') },
      { g: '主控台模块', title: '03 唯一时间安排', sub: '全空间 0 冲突日历', hue: 'var(--c-schedule)', run: () => switchWorkspace('hub', 'schedule') },
      { g: '主控台模块', title: '04 执行跟踪', sub: '任务推进、阻塞处理与工坊穿越', hue: 'var(--c-execute)', run: () => switchWorkspace('hub', 'execute') },
    ].filter((x) => !q || x.title.toLowerCase().includes(q) || x.sub.toLowerCase().includes(q));
    if (q) all.unshift({ g: '新建课题', title: `去 01 探索：「${qRaw.trim()}」`, sub: '结合记忆澄清意图并生成方案', hue: 'var(--c-explore)', run: () => { createNewExploreTopic(qRaw.trim()); switchWorkspace('hub', 'explore'); } });
    cmdResults = all; cmdSelIdx = 0;
    cmdLayer.querySelector('#cmd-body').innerHTML = all.map((it, i) => `<button class="cmd-item ${i === 0 ? 'is-sel' : ''}" data-idx="${i}" type="button"><span class="cmd-dot" style="--hue:${it.hue}"></span><span class="cmd-main"><b>${escapeHtml(it.title)}</b><small>${escapeHtml(it.sub)}</small></span></button>`).join('');
  }
  function highlightCmd() { cmdLayer?.querySelectorAll('.cmd-item').forEach((el, i) => el.classList.toggle('is-sel', i === cmdSelIdx)); }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('loop-theme', next); } catch (_) {}
    M().refreshThemeCache();
    M().toast(next === 'dark' ? '已切换至夜间工作室主题' : '已切换至纸感浅色主题', { type: 'info', duration: 2000 });
  }

  function bindTimeRecords() {
    const layer = document.getElementById('time-records-layer');
    if (!layer) return;
    layer.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-time-records]')) { closeTimeRecords(); return; }
      if (e.target.closest('[data-action="replay-time-records"]')) { renderTimeRecords(); return; }
      if (e.target.closest('[data-action="tr-go-execute"]')) {
        closeTimeRecords();
        switchWorkspace('hub', 'execute');
      }
    });
    layer.querySelector('[data-seg="time-range"]')?.addEventListener('seg:change', (e) => {
      store.timeFilter = e.detail.value;
      renderTimeRecords();
    });
    updateTimeTrigger();
  }

  function bindGlobal() {
    try { const s = localStorage.getItem('loop-theme'); if (s === 'dark' || s === 'light') { document.documentElement.dataset.theme = s; M().refreshThemeCache(); } } catch (_) {}

    document.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]'); if (go) { e.preventDefault(); navigate(go.dataset.go); return; }
      const rl = e.target.closest('[data-route-link]'); if (rl) { e.preventDefault(); navigate(rl.dataset.routeLink); return; }
      const hl = e.target.closest('a[href^="#"]'); if (hl) { const r = hl.getAttribute('href').slice(1); if (ROUTES.includes(r) || r === 'research') { e.preventDefault(); navigate(r); return; } }
      if (e.target.closest('[data-action="theme"]')) { toggleTheme(); return; }
      if (e.target.closest('[data-action="search"]')) { openCmdPalette(); return; }
      if (e.target.closest('[data-action="quick-capture"]')) { openQuickCaptureModal('flash'); return; }
      if (e.target.closest('[data-action="open-time-records"]')) { openTimeRecords(); return; }
      if (e.target.closest('[data-action="copilot"]')) { M().toggleCopilot(); syncCopilotContext(); renderCopilotFeed(); return; }
      if (e.target.closest('[data-action="demo-drawer"]')) { M().openDrawer(); return; }
    });

    // Real Workspace Switching from top-left .ws-switch!
    document.getElementById('ws-dd')?.addEventListener('dd:select', async (e) => {
      const wsId = e.detail.item?.dataset.wsId;
      if (!wsId) return;
      if (wsId === 'new') {
        const ok = await M().confirmModal({ title: '新建专业工坊', body: '可按领域创建专属流水线（如「公众号写作工坊」「独立游戏工坊」），自动与主控台唯一日历同步。', okText: '创建示例' });
        if (ok) M().toast('已预留新工坊模板，现可先体验【视频工作室】与【开发工坊】', { type: 'ok' });
        return;
      }
      switchWorkspace(wsId);
    });

    let gUntil = 0;
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdPalette(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); M().toggleCopilot(); syncCopilotContext(); renderCopilotFeed(); return; }
      if (e.key === 'Escape') { closeOptionDetail(); closeCmdPalette(); closeCalEditor(); closeSourcePreview(); closeClosureModal(); closeGoalEditor(); closeTimeRecords(); return; }
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (k === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openQuickCaptureModal('flash'); return; }
      if (k === 'g') { gUntil = performance.now() + 900; return; }
      if (performance.now() < gUntil) {
        gUntil = 0;
        const map = { h: 'home', 1: 'explore', 2: 'plan', 3: 'schedule', 4: 'execute', 5: 'review', 6: 'memory', m: 'motion' };
        if (map[k]) { e.preventDefault(); switchWorkspace('hub', map[k]); }
      }
    });

    window.addEventListener('hashchange', () => { const r = location.hash.replace('#', ''); if (ROUTES.includes(r) || r === 'research') navigate(r, false); });
    window.addEventListener('resize', syncNavInk);
  }

  function boot() {
    bindGlobal();
    bindTimeFields();
    bindClosureAndGoalModals();
    bindQuickCaptureAndDanmaku();
    bindTimeRecords();
    bindStudio();
    bindCopilot();
    bindHome();
    bindExplore();
    bindPlan();
    bindSchedule();
    bindExecute();
    bindReview();
    bindMemory();
    bindMotionLab();

    updateScheduleBadge();
    updateExecStats();
    updateMemoryCount();
    renderDanmaku();
    updateTimeTrigger();
    syncHomeRings();
    renderHomeToday();
    renderHeatmap();
    syncCopilotContext();
    renderCopilotFeed();

    const init = location.hash.replace('#', '');
    navigate(ROUTES.includes(init) || init === 'research' ? init : 'home', false);
  }

  async function startWithBackend() {
    // 优先等待真实后端数据；失败/超时静默回退内置 mock。界面与动效代码不变。
    try {
      const bridge = window.LoopDataBridge;
      if (bridge && bridge.ready) {
        const data = await bridge.ready;
        if (data) applyBackendData(data);
      }
    } catch (_) { /* 回退 mock */ }
    boot();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startWithBackend);
  else startWithBackend();
})();
