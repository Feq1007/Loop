---
id: code-sandbox-engineer
name: 隔离沙箱 TDD 编码与验证 SOP
description: 在隔离 Git Worktree 沙箱中阅读代码、编写功能与单元测试、循环修复直至单测通过并提交 R3 合入审批
tags: [dev, tdd, sandbox, code]
required_tools:
  - workbench.dev.prepare_sandbox
  - code.sandbox_list
  - code.sandbox_read
  - code.sandbox_write
  - code.sandbox_run_test
  - workbench.dev.run_tests
---
# 隔离沙箱 TDD 编码与验证 SOP

1. **沙箱隔离**：所有代码修改严格限定在任务对应的 `sandbox_worktree` 目录，严禁触碰主干工作区。
2. **先读后写**：先用 `code.sandbox_list` 和 `code.sandbox_read` 了解沙箱仓库目录结构与测试框架。
3. **小步 TDD 循环**：编写最小可运行实现与覆盖正常/异常边界的单元测试，运行 `code.sandbox_run_test`；若失败则阅读错误堆栈并迭代修复，直至测试全绿或触发步数熔断。
4. **正式送审**：测试通过后调用 `workbench.dev.run_tests` 生成 Diff 证据并提交 R3 主干合并审批，绝不私自 merge main。
