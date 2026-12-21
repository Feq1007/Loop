# 验证隔离与Harness加载
## 0 元信息
REQ-20261221-07 · 已完成 · P0 · 2026-12-21 · 用户评审收口 · verify-isolation
## 1 需求背景
验证隔离与Harness加载影响主流程可信度。
## 2 场景
导入 CLI 后运行三项安全测试，预期正常执行且子进程不继承生产凭据。
## 3 约束
隔离库与 Vault，保持现有安全断言，不推送。
## 4 方案
固定 CLI 为 LF，门禁使用临时路径并移除敏感环境变量。
## 5 测试用例
自动化运行 `npm run verify`。导入 CLI 后运行三项安全测试，预期正常执行且子进程不继承生产凭据。
## 6 验收标准
上述输入符合预期且全量门禁通过。
## 7 实施记录与验证
refactor/v3.5-unified

phase0-security-and-boot.test.ts 12/12；CLI 换行归一且未改执行逻辑。根目录 npm run verify 全绿（Tests  63 passed，Tests  112 passed，Ran 36 tests）。提交号由 git log -1 --format=%h --grep=REQ-20261221-07 查询。
## 8 风险与未决
仅覆盖本切片，浏览器全链路另验。
