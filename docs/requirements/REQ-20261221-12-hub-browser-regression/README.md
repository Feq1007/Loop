# 主流程浏览器回归

## 0 元信息
REQ-20261221-12 · 已完成 · P0 · 2026-12-21 · 用户评审收口 · hub-browser-regression

## 1 需求背景
单接口测试无法发现异步解析、对话与立项间的时序问题，也不能验证刷新后的页面。

## 2 场景
临时环境上传文本并解析，建立目标和任务，排期改期、记录工时、闭环、复盘并确认记忆，刷新后读取真实状态。

## 3 约束
隔离库与 Vault，保持现有安全断言，不推送。

## 4 方案
启动临时 Core 和 Worker，使用 Chromium 浏览器经正式接口和页面操作验证，明确隔离 LLM 测试模式。

## 5 测试用例
自动化运行 `npm run verify`。临时环境上传文本并解析，建立目标和任务，排期改期、记录工时、闭环、复盘并确认记忆，刷新后读取真实状态。

## 6 验收标准
上述输入符合预期且全量门禁通过。

## 7 实施记录与验证
refactor/v3.5-unified

Chromium 159.0.8154.6 PASS，真实计时 1 秒，刷新七页，未捕获页面异常。浏览器回归为单独运行。根目录 `npm run verify` 全绿（Web 63 项，Core 117 项，Worker 36 项）。验收通过，实施提交 `f9211c4`。

## 8 风险与未决
页面与同源 API 混合验证，使用真实文本解析与隔离模型，验证范围见下文。

### 复现与证据
在仓库根目录先执行 `npm run verify` 生成构建产物。浏览器回归为附加验证，使用独立目录安装 Playwright，不修改应用依赖。以下命令适用于 Linux，已有 Chromium 可改用 CHROMIUM_PATH 指定可执行文件。

```bash
browser_deps=$(mktemp -d)
npm install --prefix "$browser_deps" playwright-core@1.66.1
node "$browser_deps/node_modules/playwright-core/cli.js" install chromium
NODE_PATH="$browser_deps/node_modules" node scripts/hub-browser-regression.mjs
```

| 关联切片 | 本地提交 | 回归断言 |
|---|---|---|
| REQ-20261221-07 | fa39425 | 独立 SQLite、Vault、检查点与临时内部密钥 |
| REQ-20261221-08 | bf22716 | 页面点击下一周、无冲突排期、提交，接口改期后刷新执行页，核对任务时间 |
| REQ-20261221-09 | 6cf8282 | 今日页点击开始专注和暂停并记录时长，再补录 1800 秒，汇总与两条记录一致 |
| REQ-20261221-10 | d69bc32 | 浏览器提交备注证明，目标进度 100%，刷新后 verified |
| REQ-20261221-11 | 52f93ce | 页面提交候选，刷新仍待确认，生成复盘并确认复盘记忆，记忆页可见 |

真实 Worker 解析临时文本，浏览器通过同源 API 上传、对话、合成、确认立项、改期和补录。隔离测试显式设置 LLM_MODE=mock。未验证外部媒体、真实模型输出或所有按钮路径。脚本仅使用随机端口，退出时关闭服务并清理临时目录。
