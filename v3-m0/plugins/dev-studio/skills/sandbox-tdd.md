# Skill: 隔离 Git Worktree 沙箱开发与 TDD 闭环规范

## 安全红线
1. **严禁直接修改主干分支**：所有编码与实验必须在 `sandbox_worktree` 独立分支上运行。
2. **双审批闸门**：
   - 编码前必须通过 `dev.approve_spec`（R2）确认技术方案与验收标准；
   - 测试通过后必须通过 `git.merge_main`（R3）人工最终拍板才允许合并主干。
