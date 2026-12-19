# Loop · AI 个人工作台设计风格与动效库复用规范

> **文档用途**：沉淀 Loop 已确立的视觉风格、多空间信息架构、组件体系与动效库规范。后续所有新空间、新模块与生产代码开发，必须以此文档为唯一设计与动效准绳。Phase 2 起实现入口迁入 `apps/web/src/design-system/`；仓库原静态 demo 已删除，最新基线参考为设计仓 `_compare/new-demo/新工作台demo/demo`（2026-12-18 版，动效扩至 32 项）。下文目录保留为设计/动效规格；当前实现情况见文末「Phase 2 实现说明」。
>
> **核心铁律**：
> 1. **风格一致**：所有视觉属性必须取自设计令牌（[tokens.css](../apps/web/src/design-system/tokens.css)），禁止在页面内私自硬编码色值、圆角、阴影与动效参数。
> 2. **动效库优先复用**：凡需交互动效，**必须优先复用已有动效库**（[motion.ts](../apps/web/src/design-system/motion.ts) + [motion.css](../apps/web/src/design-system/motion.css) + [components.css](../apps/web/src/design-system/components.css)）；**若动效库中尚无所需动效，必须先按本规范实现并沉淀进动效库，再由业务页面从动效库中统一引用**，严禁在业务代码中散写一次性动画。

---

## 一、设计哲学与视觉气质

### 1.1 核心定位
- **现代、克制、有呼吸感**：拒绝传统后台工具的信息堆叠，用大留白、清晰排版层级与柔和纸感建立「每天愿意打开」的专注氛围。
- **双主题材质**：
  - **浅色 · 纸感（`data-theme="light"`）**：暖灰纸面（`#F3F1EC`）托底，纯白卡片（`#FFFFFF`）作为信息承载层，深炭墨色（`#141418`）建立高对比阅读体验，炽橙（`#FF5A1F`）作为唯一主行动焦点。
  - **深色 · 夜间工作室（`data-theme="dark"`）**：极深暖黑（`#0B0B0E`）托底，多级炭灰表面（`#151519` → `#1B1B20` → `#232329`）区分层次，柔白文字（`#F2F1ED`）避免纯白刺眼，暖橙（`#FF6A33`）点亮关键操作。
- **克制用色原则**：中性灰黑白占界面 90% 以上面积；主行动按钮默认使用 `--ink` 反色（hover 转 `--accent`），强调色用于焦点/当前态/高亮/进度与 hover；各模块识别色（Mode Hues）**只允许小面积使用**（如 3px 左侧竖条、序号、顶部装饰线、徽章、进度条）。

### 1.2 动效三问原则
**动效不是装饰，是界面在回应用户。** 任何新引入的动效必须同时回答以下三个问题，否则不得加入：
1. **它回应了什么操作？**（明确因果反馈，如点击涟漪、磁吸靠近、错误摇晃）
2. **它说明了什么关系？**（建立空间连续性，如共享元素展开、FLIP 列表重排、标签指示条滑动）
3. **去掉它用户会失去什么？**（若去掉后没有任何理解成本或手感损失，则属于冗余装饰）

---

## 二、设计令牌规范（Design Tokens）

> 唯一来源：[apps/web/src/design-system/tokens.css](../apps/web/src/design-system/tokens.css)。Phase 2 对关键文本/语义色做了 WCAG AA 调整，详见文末「Phase 2 实现说明」。

### 2.1 主题色板

| 语义用途 | CSS 变量 | 浅色 · 纸感 (`light`) | 深色 · 夜间工作室 (`dark`) | 使用约定 |
| :--- | :--- | :--- | :--- | :--- |
| 应用主背景 | `--bg` | `#F3F1EC` | `#0B0B0E` | 全局画布底色 |
| 次级背景 | `--bg-2` | `#EAE7E0` | `#111115` | 辅助底区 |
| 主卡片表面 | `--surface` | `#FFFFFF` | `#151519` | `.block`、抽屉、弹窗、侧栏高亮 |
| 次级表面 | `--surface-2` | `#F9F8F5` | `#1B1B20` | 嵌套卡片、输入框、表格表头 |
| 三级填充 | `--surface-3` | `#F1EFEA` | `#232329` | 胶囊底槽、进度条轨道、悬停底 |
| 主文字 | `--ink` | `#141418` | `#F2F1ED` | 标题、正文、主按钮背景 |
| 次文字 | `--ink-2` | `#4A4A55` | `#B3B2BA` | 副文案、导航未选中项 |
| 弱文字 | `--ink-3` | `#5F5F6A` | `#92919C` | 辅助说明、时间戳、图标默认色 |
| 占位/极弱 | `--ink-4` | `#666670` | `#8A8994` | placeholder、快捷键提示、禁用态（Phase 2 提升至 AA） |
| 一级边线 | `--line` | `rgba(20,20,24,.07)` | `rgba(255,255,255,.07)` | 卡片与区块默认描边 |
| 二级边线 | `--line-2` | `rgba(20,20,24,.13)` | `rgba(255,255,255,.13)` | 悬停描边、输入框、虚线分割 |
| 主强调色 | `--accent` | `#B93B0B` | `#FF6A33` | 焦点、当前态、高亮、进度与按钮 hover |
| 强调前景 | `--accent-ink` | `#FFFFFF` | `#141418` | 主按钮前景；保证与 `--accent` 对比度 ≥ 4.5:1 |
| 浅强调底 | `--accent-soft` | `rgba(185,59,11,.10)` | `rgba(255,106,51,.14)` | 聚焦光晕、聚光灯漫射、提示底 |
| 成功 / 正常 | `--ok` / `--ok-soft` | `#0A7354` / 12% | `#2BD19E` / 14% | 勾选完成、达标、正向趋势 |
| 警告 / 阻塞 | `--warn` / `--warn-soft` | `#8F5C00` / 12% | `#FFB547` / 14% | 阻塞提醒、落后进度、待补项 |
| 错误 / 危险 | `--err` / `--err-soft` | `#C22B31` / 10% | `#FF5C61` / 14% | 校验报错、删除/撤回确认 |
| 毛玻璃 / 遮罩 | `--glass` / `--scrim` | `rgba(255,255,255,.72)` / `.28` | `rgba(21,21,25,.72)` / `.55` | 下拉菜单、抽屉与弹窗背景遮罩 |
| 背景点阵 RGB | `--dot` | `20, 20, 24` | `255, 255, 255` | `#fx-bg` Canvas 指针响应背景 |

### 2.2 模块识别色（Mode Hues）
各工作模块通过局部变量 `--hue` 注入，新空间拓展新模块时可从以下色板中分配或按同等饱和度扩展：

| 序号 | 能力模块 | CSS 变量 | 色值 |
| :--- | :--- | :--- | :--- |
| 01 | 对话探索 | `--c-explore` | `#3D7BFF` |
| 02 | 研究与设计 | `--c-research` | `#8B5CF6` |
| 03 | 目标规划 | `--c-plan` | `#F5A524` |
| 04 | 时间安排 | `--c-schedule` | `#12B886` |
| 05 | 执行跟踪 | `--c-execute` | `#FF5A1F` |
| 06 | 复盘评估 | `--c-review` | `#E64980` |
| 07 | 记忆沉淀 | `--c-memory` | `#15AABF` |

### 2.3 排版、间距、圆角与阴影
- **字体栈**：
  - 展示/标题 (`--font-display`)：`"Bricolage Grotesque", "Noto Serif SC", "Songti SC", serif`（数字与英文带几何设计感，中文带编辑出版质感）
  - 正文 (`--font-sans`)：`"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
  - 等宽 (`--font-mono`)：`"JetBrains Mono", ui-monospace, Consolas, monospace`（用于 eyebrow 标签、时间、编号、快捷键、百分比统计）
- **字号阶梯**：`--t-xs` (11px) / `--t-sm` (12.5px) / `--t-md` (14px) / `--t-lg` (16px) / `--t-xl` (20px) / `--t-2xl` (28px) / `--t-3xl` (40px) / `--t-4xl` (56px)
- **间距体系（4px 基准）**：`--s-1` (4px) · `--s-2` (8px) · `--s-3` (12px) · `--s-4` (16px) · `--s-5` (20px) · `--s-6` (24px) · `--s-7` (32px) · `--s-8` (40px) · `--s-9` (48px) · `--s-10` (64px)
- **圆角阶梯**：`--r-xs` (6px) · `--r-sm` (10px) · `--r-md` (14px) · `--r-lg` (20px) · `--r-xl` (28px) · `--r-pill` (999px)
- **阴影三层**：`--shadow-1`（卡片静态微浮）、`--shadow-2`（卡片悬停与浮起控件）、`--shadow-3`（抽屉、弹窗、下拉菜单、命令面板）

---

## 三、应用框架与多空间切换规范

### 3.1 全局外壳结构
- **左侧栏（`.sidebar`）**：宽 `248px`（`<=1100px` 自动收起为 `76px` 图标栏），半透明磨砂底 + 右侧 `1px` 分割线。自上而下固定为：
  1. 品牌标识 `.brand`（点击回到当前空间首页）
  2. **空间切换器 `.ws-switch`（核心多空间入口）**
  3. 空间内导航 `.nav`（带共享滑块 `.nav-ink`）
  4. 空间状态摘要卡（如个人空间的「本周闭环」进度卡）
- **顶栏（`.topbar`）**：高 `64px`，自左向右固定为：模块面包屑（含标题与页面副标题，带色彩方块）→ 居中全局搜索/命令面板触发栏（`Ctrl+K`）→ 右侧动作区（快速记录、时间记录、副驾驶、动效设置、明暗主题、提醒、头像菜单）。
- **主视口（`#view`）**：独立纵向滚动，内部 `.page` 最大宽度 `1440px` 居中，确保超宽屏下阅读行宽舒适。

### 3.2 多空间独立切换架构规范（Hub & Spoke · 后续开发必遵）
左上角 `.ws-switch` 是「**个人主控台（Hub）× 专业工坊（Spoke）**」双层架构的切换入口（当前已落地：`个人主控台`、`视频工作室`、`开发工坊`，后续可扩展公众号/写作工坊、游戏工坊等）：

1. **职责边界清晰**：
   - **个人主控台（Hub）**：统筹 6 大跨领域能力闭环（`01 探索与设计` → `02 目标规划` → `03 唯一时间安排` → `04 执行跟踪` → `05 复盘评估` → `06 记忆沉淀`），保管全局唯一日历与个人长期记忆。
   - **专业工坊（Spoke）**：承载长流程、多级子步骤与专业产出物（如视频工作室的 6 步制作流水线、开发工坊的 4 步研发流水线）。
2. **三条双向同步管道**：
   - **立项挂载**：在 `01 探索与设计` 立项确认时选择「轻量目标（不挂载）」或「挂载对应专业工坊」。
   - **一键穿越**：主控台的首页聚焦卡片、01 立项档案、02 目标规划、04 执行跟踪均提供 `进入工坊 ↗` 直达入口；工坊侧栏一键返回主控台或唯一日历。
   - **进度与时间双向回流**：工坊内勾选子步骤、登记产出物或点击「推入主控台日历」，自动同步至主控台唯一日历、执行队列与目标进度环，确保「人只有一份时间、进度绝不两张皮」。

---

## 四、基础组件规范

> 唯一来源：[components.css](../apps/web/src/design-system/components.css)（最新 demo 的组件类在仓库内统一使用 `loop-*` 命名）

| 组件 | 核心类名 / 结构 | 规范要求 |
| :--- | :--- | :--- |
| **按钮** | `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-icon`, `.btn-group` | 胶囊圆角 `--r-pill`；最新基线主按钮默认 `--ink` 背景、hover 转 `--accent`，图标按钮 36px 圆角方形；主行动按钮配 `data-magnetic` + `data-ripple`；内部文本必须包在 `<span class="btn-label">` 中以支持加载→勾选成功态 |
| **状态标识** | `.tag`, `.pill` (`.ok`/`.warn`/`.err`), `.chip` | `.tag` 用于分类/来源，支持 `--hue` 混色；`.pill` 用于状态结果；`.chip` 用于筛选/快捷建议与记忆约束 |
| **内容块** | `.block`, `.block-head` | 统一 `--surface` 背景、`1px solid var(--line)`、`--r-lg` 圆角、`--s-5` 内边距 |
| **分段/标签** | `[data-seg]` + `.seg-ink`；`[data-tabs]` + `.tab-ink` | 严禁使用生硬切色，必须配合滑动指示器（胶囊底或下划线） |
| **表单与校验** | `.field`, `.input`, `.field-err` | 校验失败统一调用 `LoopMotion.fieldError(fieldEl, msg)`，禁止 `alert()` |
| **浮层体系** | 居中快收集 `#qc-layer` / 闭环证明 `#closure-layer` / 目标编辑 `#goal-edit-layer` / 副驾驶 `#copilot-panel` / 抽屉 `#drawer` / 弹窗 `#modal` / 详情 `#detail-layer` / 命令面板 `.cmd-layer` | **快收集/闪念、分级闭环证明、目标编辑均用居中轻弹层**；**全局 AI 副驾驶用非阻断右侧浮板**（`Ctrl+J`）；**复杂编辑用抽屉**；**不可逆高风险操作才用弹窗**；**下拉菜单必须走顶层 `dd-portal`（`position: fixed; z-index: 8800`）免疫一切遮挡** |

---

## 五、动效系统与动效库复用铁律

### 5.1 动效节奏令牌（必须全站统一）

| 令牌 | 基准值（`full`） | 缓动约定 | 适用场景 |
| :--- | :--- | :--- | :--- |
| `--d-1` | `120ms` | `--ease-out` (`cubic-bezier(.22,1,.36,1)`) | 悬停、按压、边色微变 |
| `--d-2` | `200ms` | `--ease-out` | 提示气泡、下拉淡入、开关 |
| `--d-3` | `340ms` | `--ease-out` / `--ease-io` | 抽屉滑入、弹窗、折叠展开、标签切换 |
| `--d-4` | `520ms` | `--ease-out` / `--ease-spring` | 页面转场、共享元素 FLIP、滑块指示器 |
| `--d-5` | `900ms` | `--ease-out` | 数字滚动、进度环与图表绘制 |
| `--stagger` | `45ms` | 递增 `--ri` / `--di` | 区块入场、菜单项错峰 |

- **三档强度倍率**：`data-motion="full"` (`--m: 1`) / `reduced` (`--m: .55`) / `off` (`--m: .001`)。
- **无障碍兜底**：系统开启 `prefers-reduced-motion: reduce` 时，默认进入 `off` 档位，所有装饰性连续动画与自定义光标自动停用。

### 5.2 动效库优先复用与扩展工作流（强制执行）

```mermaid
flowchart LR
    A["业务需要交互动效"] --> B{"已有动效库是否满足?<br/>(最新基线 32 项)"}
    B -- "是（优先路径）" --> C["直接复用<br/>声明 data-* 属性 或 调用 LoopMotion.*"]
    B -- "否（需新增）" --> D["通过动效三问评审<br/>回应 / 关系 / 必要性"]
    D -- "不通过" --> E["取消该动效<br/>保持界面克制"]
    D -- "通过" --> F["按规范实现并入库<br/>motion.js + components.css<br/>接入 --d-* / --m / reduced 降级"]
    F --> G["同步登记到<br/>动效图谱 (#motion) 与本文档"]
    G --> C
```

**开发强制细则**：
1. **优先查库再编码**：编写任何交互前，先对照下方 5.3 节《动效库全目录》，能用 `data-*` 或 `LoopMotion.*` 组合解决的，绝不重写一套。
2. **禁止页面内私有动画**：页面级 CSS（如 `pages.css` 或新空间的专属样式文件）仅负责布局与状态视觉；凡通用微交互动画、物理跟手、过渡引擎必须归口到动效库。
3. **新增动效准入标准**：
   - 必须使用 `--d-1`~`--d-5` 与 `--ease-*` 令牌，严禁写死毫秒数（如 `300ms`）。
   - JS 驱动动画必须通过 `LoopMotion.dur(ms)` 与 `LoopMotion.mult()` 响应三档动效强度。
   - 必须优先使用 GPU 合成属性（`transform`、`opacity`、`clip-path`），避免触发布局重排。
   - 必须提供清晰的声明式调用入口（`data-*`）或干净的 `LoopMotion.<method>()` API，并在 `Motion Lab`（`#motion`）增加可交互演示卡片。

---

### 5.3 已有动效库目录（28 项基础目录；最新设计基线 32 项）

> 实现入口：[motion.ts](../apps/web/src/design-system/motion.ts) · 样式支撑：[motion.css](../apps/web/src/design-system/motion.css) · [components.css](../apps/web/src/design-system/components.css) · [home.css](../apps/web/src/design-system/home.css)。Phase 2 已完成令牌层、三档降级与通用交互组件；最新 demo 已把目录扩至 32 项（新增首页氛围、时间记录、时间字段等实际落点）。本表保留 28 项基础目录；新增项以最新 demo 与 `home.css` / `motion.css` 中的已落地能力为准。完整 32 项动效图谱已由 REQ-20261219-09 落地：`#/hub/motion`（侧栏「设计系统 → 动效图谱」直达），唯一清单为 `apps/web/src/design-system/motion-catalog.ts`；组件只能选择图谱中的动效，新增动效必须先在 `MotionAtlasPage` 增加演示并写入目录（`tests/motion-catalog.test.ts` 会校验 `@keyframes` 全部归属图谱）。REQ-20261219-10 已按最新 demo 对齐交互细节（自定义光标恢复为可开关的 demo 同款，新增 `CustomCursor.tsx` 与全局 `TooltipLayer.tsx`；修复拖尾 resize、聚光灯一拖二、共享元素 FLIP、轮播进度条与拖拽）。REQ-20261219-11 已把这些更新同步到生产组件：首页弹幕改 `.danmaku-layer/.dm-comet`（多标签 + 分批 + 悬停暂停 + 收起/撤销）、时间记录改 `.time-strip/.time-strip-seg`、Explore 画布 Tab 用 `.tab-ink` 滑动、Skeleton 改 `.skeleton`、生产短提示改 `data-tip`；旧 `loop-dm-*` / `loop-time-strip*` / `loop-skeleton` 样式与 keyframes 已删除。REQ-20261219-12 已把记忆的「纠正」与「删除」接入本图谱的 #24 弹窗：使用设计系统 `Dialog`（`loop-fade-in` + `loop-pop-in`），不再内联编辑或使用 `window.confirm`。REQ-20261220-01 新增第 33 项「分段切换」（`SegmentedControl.tsx`，`.seg-ink` 宽度/translateX `--d-4` 滑动）；全站 11 处 `.seg`/`.loop-seg` 已统一使用该组件，删除 `.loop-seg` CSS 与 `.seg button.is-active` 的静态背景。

#### 01 鼠标一碰（靠近即有回应）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 01 | **悬停反馈** | `.btn`, `.block`, `.ulink` | `--d-1`, 底色 + `1px` 位移 / 下划线生长 | 全局按钮、卡片、正文链接 |
| 02 | **下拉菜单（Portal 引擎）** | `.dd[data-dd]` + `[data-dd-trigger]` + `.dd-menu`（选择框加 `.select` & `[data-dd-option]`） | 顶层 `.dd-portal` (`fixed`, `z-index: 8800`) + 自动上下翻转避边 + `--di` 25ms 错峰 | 空间切换、动效设置、提醒、课题切换、表单选择器 |
| 03 | **磁吸按钮** | `[data-magnetic]` + 内部 `[data-magnetic-inner]` | 吸力 `0.35`（reduced `0.18`），离场弹性复位 | **仅用于页面主行动**（新建任务、AI 排期、发送） |
| 04 | **跟随鼠标转动** | `#orbit` + `.core-needle` / `.eye > .pupil` | `--rx`/`--ry` ±8°，瞳孔 `--px`/`--py` 追踪 | 首页闭环核心、AI 注视反馈 |

#### 02 指针（光标是用户在界面里的身体）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 05 | **自定义光标** | 全局 `CustomCursor`（`.cursor` 点 + 环 + 标签）；按目标加 `.is-link` / `.is-text` / `.is-label`；外观菜单「自定义光标」可关 | 点立即跟手、环 0.18 缓动滞后；环/点形变 `--d-1`/`--d-2`；`off` 档与触摸设备恢复系统光标 | 桌面精细指针全局；输入框为光标条，带 `[data-cursor-label]` 的区域显示动作标签 |
| 06 | **指针响应背景** | 全局 `#fx-bg` Canvas；局部容器加 `[data-pointer-glow]` | 点阵半径 `175px` 放大着色；支持开关 | 全局画布背景、特色展示区 |
| 07 | **光标拖尾** | 全局 `#fx-trail` Canvas（开关 `[data-setting="trail"]`） | 速度越快拖尾越长；`reduced` 减弱、`off` 关闭 | 桌面端「完整」动效档位 |

#### 03 卖点卡片（信息分层，按需出现）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 08 | **倾斜卡片** | `[data-tilt]` + 内部 `<i class="glare"></i>` | `perspective(900px)` ±8° + 随动高光 | 首页聚焦卡片、重点作品/空间卡片 |
| 09 | **悬停显现** | `.reveal-card` / `.mem-card` + `.reveal-more` / `.mem-card-reveal` | `--d-2`/`--d-3` 渐现上浮，同时兼容 `:focus-within` | 记忆卡片（默认看结论，悬停看来源与撤回） |
| 10 | **提示气泡** | 任意元素添加 `data-tip="说明文案"` | 首次 `400ms` 延迟；650ms 内连续悬停热态即时切换；自动避边翻转 | 图标按钮、状态点、图表柱条、日历事件 |

#### 04 挑版本（比较时让注意力跟着光走）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 11 | **光标聚光灯** | 父容器 `[data-spotlight]` + 子卡片 `.option` | 跨相邻卡片同步计算 `--mx`/`--my` 点亮描边与漫射底 | 研究方案对比、多版本/多套餐选择 |
| 12 | **共享元素转场** | `LoopMotion.sharedOpen(srcEl, targetEl, layerEl, cb)` & `sharedClose(...)` | FLIP 矩阵缩放 + `.is-morphing` 内容平滑淡入 | 方案卡片 → 详情弹窗、缩略图 → 大卡片 |

#### 05 看详情（同一空间切换视角）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 13 | **轮播** | `.carousel[data-carousel]` + `LoopMotion.initCarousel(el)` | 支持拖拽滑动、4s 自动进度条、悬停暂停、播放/暂停形变 | 方案证据、多图素材预览 |
| 14 | **标签切换** | `[data-tabs]`（下划线 `.tab-ink` + 方向感知 `.tab-panel`）或 `[data-seg]`（胶囊滑块 `.seg-ink`，监听 `seg:change`） | `--d-4` 指示器滑动；`LoopMotion.syncAllIndicators(root)` | 方案详情页签、任务/记忆/周期筛选 |
| 15 | **图标形变** | `[data-morph]`（`.morph-play` / `.morph-menu` / `.morph-add`）；`.theme-ic`（日↔月）；`.send-btn.is-ready`（麦↔发送） | `clip-path` / `path d` / `transform` 无缝变形 | 播放控制、主题切换、输入框发送态 |

#### 06 添加任务（从意图到落地，每步都有确认）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 16 | **点击涟漪** | 任意可点击元素添加 `data-ripple` | `--d-5` 从点击坐标扩散淡出 | 主按钮、重要确认与提交操作 |
| 17 | **成功反馈** | `LoopMotion.btnSuccess(btn, opts)`；`LoopMotion.burstAt(el, color)`；`.check.pop`；`.success-mark` | 加载旋转 → 绿底勾选描边 → 粒子爆发 | 表单提交、采纳建议、勾选任务、清空队列 |
| 18 | **数字滚动** | `<span class="odo" data-odo="72">0</span>` + `LoopMotion.setOdo(el, val)` / `initOdos(root)` | `--d-5` 逐位滚动 + 60ms 位间错峰，支持小数 | 顶部统计指标、进度环数字、记忆计数 |
| 19 | **轻提示** | `LoopMotion.toast(msg, { type: 'ok'\|'info'\|'err', actionLabel, onAction, duration })` | 底部最多堆叠 4 条；悬停同步暂停进度条与定时器；支持「撤销」 | 所有异步完成、状态变更、可撤销操作 |
| 20 | **抽屉 / 居中快收集 / 随身副驾驶** | 抽屉：`LoopMotion.openDrawer()`；快收集：`LoopMotion.openQuickCapture()`；AI 副驾驶：`LoopMotion.toggleCopilot()` | 抽屉右侧滑入；快收集居中弹性浮入；副驾驶非阻断右侧滑入（均支持 `Esc` 关闭） | 新建任务抽屉、全局快收集、全流程 AI 副驾驶 |
| 21 | **布局过渡** | `LoopMotion.flip(container, mutateFn, '[data-flip-id]')` | WAAPI 380ms 平滑补位 + 新项渐入 | 任务筛选/新增/删除、待排期变化、记忆入库/排序 |
| 28 | **标签增删动效** | `LoopMotion.addTagChip(container, { label, hue, beforeEl })` & `LoopMotion.removeTagChip(chipEl, onRemoved)`（配套 `.tag-chip.is-entering` / `.is-leaving`） | `--d-3` `--ease-spring` 弹性入场 + `--d-2` 缩放淡出 + 邻项自动 FLIP 补位 | 动效图谱演示、快建自定义标签、任务/记忆标签维护 |

> **横向惯性拖拽滚动辅助**：超宽横向轨道（如 `02 目标规划` 多目标条 `#goal-switcher`）统一调用 `LoopMotion.enableDragScroll(el)`，自动区分拖拽滚动与点击切换，同时支持鼠标滚轮横向滚动。

#### 07 查看任务（等待、出错、深入都不迷路）
| # | 动效名 | 复用方式（HTML / CSS / JS） | 节奏与参数 | 推荐落点 |
| :-: | :--- | :--- | :--- | :--- |
| 22 | **折叠展开** | `[data-acc]` + `[data-acc-trigger]` + `.acc-body > .acc-inner` + `.acc-chev` | `grid-template-rows: 0fr → 1fr` + 箭头旋转 180° | 目标规划阶段、任务详情与证据流 |
| 23 | **骨架屏** | `.skeleton` + `.s-line` / `.sq`（参考 `.source.is-skel` / `.task-skel`） | 1.4s 柔和流光；保持真实卡片几何占位不抖动（耗时 >300ms 时启用） | 资料检索、任务列表重载、异步数据面板 |
| 24 | **弹窗** | `await LoopMotion.confirmModal({ title, body, okText, danger })` | 自动从用户最后一次点击坐标 `transform-origin` 弹出 | **仅用于需确认的不可逆操作**（删除任务、撤回记忆、新建空间） |
| 25 | **错误反馈** | `LoopMotion.fieldError(fieldEl, msg)` / `clearFieldError(fieldEl)` | 红框 + 轻摇 `420ms` + 就地说明 + 自动聚焦，重新输入自动清除 | 表单必填与格式校验 |
| 26 | **页面转场** | `.page` + `[data-reveal]` + `.nav-ink` + `.crumb.is-swap` | 旧页上浮淡出模糊 → 新页 `[data-reveal]` 错峰入场 → 侧栏滑块同步 | 所有一级路由与空间切换 |
| 27 | **顶层流星弹幕** | `#danmaku-layer` + `.dm-comet`（开关 `[data-setting="danmaku"]`） | 单泳道顶部循环滑过 + 发光尾迹（`::before`/`::after`）；悬停即停并展开 CTA；`off` 档自动隐藏 | 首页闪念收集箱（不挤占主屏空间） |

---

## 六、后续开发与验收清单（Checklist）

在向项目中合入任何新空间或新功能页面前，请逐项自查：

- [ ] **令牌合规**：无硬编码颜色/阴影/圆角/字体；在 `data-theme="light"` 与 `data-theme="dark"` 下对比度与视觉层次均清晰。
- [ ] **空间隔离**：新空间已注册独立导航、空间标识色与数据上下文，通过左上角 `.ws-switch` 可独立切换且不污染其他空间状态。
- [ ] **动效库复用**：所有交互动效均通过 `data-*` 或 `LoopMotion.*` 调用；若新增了库外动效，已按规范沉淀进动效库并补充至 `#motion` 动效图谱与本文档。
- [ ] **降级与无障碍**：切换到动效强度「克制」与「关闭」时，所有核心业务流程（路由、抽屉、弹窗、表单提交、筛选）均正常工作且无卡死。
- [ ] **布局与响应式**：在桌面宽屏（1440px）、常见笔记本（1200px）及窄屏（≤780px）下无横向溢出、文字截断重叠或操作遮挡。

---

## 七、Phase 2 实现说明与最新基线纠偏（2026-12-19）

- **实现入口**：`apps/web/src/design-system/`（`tokens.css`、`base.css`、`motion.css`、`components.css`、`home.css`、`motion.ts` 与受控 React 组件）；仓库原静态 demo 已删除。`scripts/guardrails.mjs` 仅允许 `tokens.css` 出现十六进制色值。
- **对比度修复**：浅色主题的 `--ink-3` / `--ink-4` / `--accent` / `--ok` / `--warn` / `--err` 已压暗；深色主题的弱文字已提亮；`--accent-ink` 在深色主题改用深墨色，保证橙底按钮对比度。`tests/tokens.test.ts` 对明暗主题 × 全部文本令牌 × 全部表面自动验证 ≥ 4.5:1。
- **表面与反色**：普通卡片只使用 `--surface*` / `--glass` 令牌；最新设计的 AI 建议 Deck 使用 `ink` / `bg` 反色票券表达（明暗主题下会互换深浅），这是设计内的信息反色，不是写死白色表面。
- **最新基线配置**：外壳按 12 月 18 日最新 demo 还原：248px 侧栏 + 64px 顶栏、页面 40px 留白、最大 1440px；Home Hero 440px、轨道 400px、Deck 158px、Today 网格 782px 起始位置已与 demo 实测对齐。
- **按钮与交互**：主按钮默认 ink 反色、hover 转 accent；图标按钮 36px 圆角方形；最新基线下的顶栏包含快速记录、时间记录、副驾驶、动效设置、主题、提醒与头像菜单。
- **动效降级**：`data-motion` 提供 full / reduced / off 三档；`@media (prefers-reduced-motion: reduce)` 强制停止装饰动画，JS 侧同样进入 off。移除了隐藏系统光标的 `cursor: none !important`。静止 2 秒后，AppShell 给根节点加 `loop-idle`，暂停 pulse / blink / twinkle 类高开销装饰动画；指针、键盘、滚轮或触摸活动后恢复。
- **字体**：Bricolage Grotesque 与 JetBrains Mono 以本地 woff2 随包发布；中文基于本机 Noto Serif/Sans SC、Songti/PingFang 回退，不加载运行时字体 CDN。
- **已落地通用组件**：Portal 顶层下拉、包含自定义内容的设置弹出层、居中 Dialog、QuickCaptureDialog、ClosureProofDialog、非阻断 CopilotPanel、Toast 撤销、Skeleton、FlipList、时间记录只读弹层与 Today 页首屏组件。
- **最新 32 项基线**：最新 demo 已扩至 32 项；本轮纠偏落地了首页轨道、待决策 Deck、闪念流星弹幕、时间记录条等首页相关动效，并保留既有设计系统组件与三档降级。`home.css` 与 `motion.css` 只使用令牌，页面没有自造私有颜色。完整 32 项图谱页已落地在 `#/hub/motion`（REQ-20261219-09，侧栏「设计系统 → 动效图谱」直达）；`motion-catalog.ts` 是唯一动效清单，`tests/motion-catalog.test.ts` 校验全部 `@keyframes` 均归属图谱中的动效。
- **Canvas 与静止性能**：`app/PointerField.tsx` 与 `app/PointerTrail.tsx` 只在指针移动时绘制、粒子衰减后停帧；`PointerTrail` 的 rAF 在空闲时计数为 0。指针响应背景、拖尾和弹幕都受动效设置开关控制。
- **验证证据**：最新基线的排查与交付见 [`REQ-20261219-05`](requirements/REQ-20261219-05-loop-latest-design-fidelity/README.md) 与 `artifacts/fidelity-*`；Phase 2 底座历史证据见 [`REQ-20261219-04`](requirements/REQ-20261219-04-phase2-react-shell/README.md)。
