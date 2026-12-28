import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { idempotencyCache } from '../db/schema.js';
import { nowIso } from '../config.js';
import {
  createIdeaTask,
  promoteIdeaTask,
  updateTaskProgress,
  updateTaskFields,
  registerArtifact,
  addAcceptanceEvidence,
  completeTaskClosure,
  getTaskDetail,
  listTasks,
} from '../domain/task-service.js';
import { createPendingApproval } from '../domain/approval-service.js';
import { searchMemories, proposeCandidateMemory, confirmMemory } from '../domain/memory-service.js';
import { submitJob, reportJobProgress, getJob } from '../domain/job-service.js';
import { patchPluginRecord, getPluginRecord } from '../domain/plugin-record-service.js';
import { appendSessionMessage } from '../domain/session-service.js';
import { searchKnowledge, indexKnowledgeSource } from '../domain/knowledge-service.js';
import {
  listRuntimeSkills,
  listRuntimeAgents,
  listRuntimeTeams,
  listAllRuntimeTools,
} from '../domain/runtime-registry-service.js';
import { listAssets, archiveArtifactToAssets } from '../domain/asset-service.js';
import { listPlugins } from '../plugins/plugin-host.js';
import { listGoals, createGoal, linkTaskToGoal, addTaskDependency } from '../domain/goal-service.js';
import {
  proposeDeterministicSchedule,
  commitPlanVersion,
  getCalendarWindow,
} from '../domain/scheduler-service.js';
import { runSentinelSweep } from '../domain/sentinel-service.js';
import { buildUserLiveBrief } from '../domain/user-brief-service.js';
import {
  checkScheduleFeasibility,
  crystallizeGoalFromExplore,
  ensureGoalWorkspace,
  getGoalWorkspaceInfo,
  listExploreWorkspaces,
} from '../domain/workspace-launcher-service.js';
import {
  archiveFileToHubAssets,
  browseHubAssets,
  createWorkspaceByRule,
  listHubSkills,
  listHubTools,
} from '../domain/resource-hub-service.js';
import { aggregateActionReview } from '../domain/review-service.js';
import {
  prepareDevSandbox,
  runDevSandboxTestsAndSubmitMergeGate,
  executeApprovedDevMerge,
} from '../domain/dev-sandbox-service.js';

export type RiskLevel = 'R0' | 'R1' | 'R2' | 'R3';

interface McpToolDef {
  name: string;
  description: string;
  riskLevel: RiskLevel;
  requiresIdempotency?: boolean;
  schema: z.ZodTypeAny;
  handler: (input: any) => Promise<unknown> | unknown;
}

const TOOLS: McpToolDef[] = [
  {
    name: 'workbench.profile.get_brief',
    description: '获取个人全貌画像（已确认习惯/爱好/雷区、活跃目标健康度、今日 Top-3 与主动风险预警）',
    riskLevel: 'R0',
    schema: z.object({}),
    handler: () => buildUserLiveBrief(),
  },
  {
    name: 'workbench.explore.list_ideas',
    description: '列出收集箱中待探索的闪念及其临时探索目录状态',
    riskLevel: 'R0',
    schema: z.object({}),
    handler: () => listExploreWorkspaces(),
  },
  {
    name: 'workbench.schedule.check',
    description: '检查个人可支配时间、每日已排分钟数与候选时间段是否冲突',
    riskLevel: 'R0',
    schema: z.object({
      windowStart: z.string().optional(),
      windowEnd: z.string().optional(),
      candidateSlots: z
        .array(
          z.object({
            startAt: z.string(),
            endAt: z.string(),
            title: z.string().optional(),
          })
        )
        .optional(),
    }),
    handler: (i) => checkScheduleFeasibility(i),
  },
  {
    name: 'workbench.goals.get_workspace',
    description: '获取目标详情、专属目录路径及目录内文件清单',
    riskLevel: 'R0',
    schema: z.object({
      goalId: z.string().min(1),
    }),
    handler: (i) => {
      const info = getGoalWorkspaceInfo(i.goalId);
      if (!info) throw new Error(`GOAL_NOT_FOUND: ${i.goalId}`);
      return info;
    },
  },
  {
    name: 'workbench.goals.crystallize_from_explore',
    description: '探索完成后创建正式目标、阶段与任务，自动创建目标专属目录并迁移探索资料',
    riskLevel: 'R2',
    requiresIdempotency: true,
    schema: z.object({
      ideaTaskId: z.string().optional(),
      exploreDir: z.string().optional(),
      title: z.string().min(1),
      description: z.string().optional(),
      priority: z.number().int().min(1).max(5).optional(),
      startDate: z.string().optional(),
      targetDate: z.string().optional(),
      stages: z
        .array(
          z.object({
            title: z.string().min(1),
            outcome: z.string().min(1),
            targetDate: z.string().optional(),
            milestones: z
              .array(z.object({ title: z.string().min(1), targetDate: z.string().optional() }))
              .optional(),
          })
        )
        .optional(),
      tasks: z
        .array(
          z.object({
            title: z.string().min(1),
            categoryDir: z.string().optional(),
            stageIndex: z.number().int().nonnegative().optional(),
            priority: z.number().int().min(1).max(5).optional(),
            estimatedMinutes: z.number().int().positive().optional(),
            energyCost: z.number().int().min(1).max(5).optional(),
            dueAt: z.string().optional(),
            closureType: z.enum(['check', 'file', 'link', 'note']).optional(),
            goalNote: z.string().optional(),
            tags: z.array(z.string()).optional(),
            dependsOnIndices: z.array(z.number().int().nonnegative()).optional(),
          })
        )
        .optional(),
      autoSchedule: z.boolean().optional(),
      lockSchedule: z.boolean().optional(),
      memoriesToPropose: z
        .array(
          z.object({
            scope: z.string().optional(),
            type: z.enum(['episodic', 'semantic', 'procedural']).optional(),
            content: z.string().min(3),
          })
        )
        .optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => crystallizeGoalFromExplore(i),
  },
  {
    name: 'workbench.tasks.list',
    description: '列出指定分类或状态的任务列表',
    riskLevel: 'R0',
    schema: z.object({
      categoryDir: z.string().optional(),
      status: z.string().optional(),
    }),
    handler: (i) => listTasks(i),
  },
  {
    name: 'workbench.tasks.create_idea',
    description: '在 01_idea记录 创建一条灵感任务',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      title: z.string().min(1),
      goalNote: z.string().optional(),
      tags: z.array(z.string()).optional(),
      references: z
        .array(z.object({ title: z.string().optional(), url: z.string(), note: z.string().optional() }))
        .optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => createIdeaTask({ ...i, actorType: 'agent' }),
  },
  {
    name: 'workbench.tasks.promote',
    description: '将 Idea 任务转化为指定分类的正式任务并触发领域事件',
    riskLevel: 'R2',
    requiresIdempotency: true,
    schema: z.object({
      ideaTaskId: z.string(),
      targetCategoryDir: z.string(),
      title: z.string().optional(),
      expectedVersion: z.number().int().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => promoteIdeaTask({ ...i, actorType: 'agent' }),
  },
  {
    name: 'workbench.tasks.update_progress',
    description: '更新任务进展与关键结论',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string(),
      progress: z.string().optional(),
      addConclusions: z.array(z.string()).optional(),
      expectedVersion: z.number().int().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => updateTaskProgress({ ...i, actorType: 'agent' }),
  },
  {
    name: 'workbench.tasks.update_fields',
    description: '更新任务的待办清单(todos)、状态、预估工时、精力消耗、截止日期、标签或参考链接',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string(),
      title: z.string().optional(),
      goalNote: z.string().optional(),
      progress: z.string().optional(),
      status: z.enum(['inbox', 'todo', 'doing', 'canceled']).optional(),
      priority: z.number().int().optional(),
      energyCost: z.number().int().optional(),
      estimatedMinutes: z.number().int().optional(),
      dueAt: z.string().nullable().optional(),
      tags: z.array(z.string()).optional(),
      todos: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })).optional(),
      references: z
        .array(z.object({ title: z.string().optional(), url: z.string(), note: z.string().optional() }))
        .optional(),
      expectedVersion: z.number().int().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => updateTaskFields({ ...i, actorType: 'agent' }),
  },
  {
    name: 'workbench.tasks.add_evidence',
    description: '为任务闭环标准登记验收证据',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string(),
      criteriaId: z.string().optional(),
      evidenceType: z.string(),
      evidenceRef: z.string().optional(),
      summary: z.string(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => addAcceptanceEvidence({ ...i, source: 'agent' }),
  },
  {
    name: 'workbench.tasks.complete_closure',
    description: '校验闭环证据并完成任务闭环',
    riskLevel: 'R2',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string(),
      closureSummary: z.string().min(2),
      expectedVersion: z.number().int().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => completeTaskClosure({ ...i, actorType: 'agent' }),
  },
  {
    name: 'workbench.artifacts.register',
    description: '登记任务产物文件路径（强制校验位于 VAULT_ROOT 内）',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string(),
      artifactType: z.string(),
      title: z.string(),
      vaultPath: z.string(),
      mimeType: z.string().optional(),
      meta: z.record(z.unknown()).optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => registerArtifact({ ...i, createdBy: 'agent' }),
  },
  {
    name: 'workbench.approvals.submit_proposal',
    description: '提交需要用户在 Web/App 拍板的决策卡片，并触发移动端推送',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      sessionId: z.string().optional(),
      workerThreadId: z.string(),
      capability: z.string(),
      riskLevel: z.enum(['R0', 'R1', 'R2', 'R3']).default('R2'),
      targetType: z.string(),
      targetId: z.string(),
      expectedVersion: z.number().int().optional(),
      title: z.string(),
      cardSchema: z.record(z.unknown()),
      paramsSnapshot: z.record(z.unknown()),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => createPendingApproval(i),
  },
  {
    name: 'workbench.memory.search',
    description: '按作用域与关键词检索个人记忆库（默认仅返回已确认记忆）',
    riskLevel: 'R0',
    schema: z.object({
      query: z.string().optional(),
      scope: z.string().optional(),
      confirmedOnly: z.boolean().optional().default(true),
      limit: z.number().int().optional().default(10),
    }),
    handler: (i) => searchMemories(i),
  },
  {
    name: 'workbench.memory.propose_candidate',
    description: '提交一条 inferred 候选经验记忆，等待用户在闭环页确认入库',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      scope: z.string(),
      type: z.enum(['episodic', 'semantic', 'procedural']),
      content: z.string().min(3),
      sourceType: z.string(),
      sourceId: z.string().optional(),
      confidence: z.number().min(0).max(1).optional(),
      supersedesMemoryId: z.string().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => proposeCandidateMemory(i),
  },
  {
    name: 'workbench.memory.confirm',
    description: '确认或驳回候选记忆',
    riskLevel: 'R2',
    requiresIdempotency: true,
    schema: z.object({
      memoryId: z.string(),
      action: z.enum(['confirm', 'reject']),
      editedContent: z.string().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => confirmMemory(i),
  },
  {
    name: 'workbench.jobs.submit',
    description: '提交异步后台重算力任务（如下载拉片/ASR），完成后通过 onCompleteEvent 回调唤醒',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string().optional(),
      sessionId: z.string().optional(),
      jobType: z.string(),
      params: z.record(z.unknown()),
      onCompleteEvent: z.string().optional(),
      onFailedEvent: z.string().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => submitJob(i),
  },
  {
    name: 'workbench.jobs.report_progress',
    description: '更新异步 Job 进度与最终结果（完成时自动派发 onCompleteEvent）',
    riskLevel: 'R1',
    schema: z.object({
      jobId: z.string(),
      status: z.enum(['running', 'completed', 'failed', 'canceled']),
      progress: z.number().min(0).max(100),
      message: z.string().optional(),
      result: z.record(z.unknown()).optional(),
      errorMessage: z.string().optional(),
    }),
    handler: (i) => reportJobProgress(i),
  },
  {
    name: 'workbench.plugins.state_patch',
    description: '增量更新插件专属扩展状态',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      pluginId: z.string(),
      taskId: z.string(),
      recordType: z.string(),
      patchJson: z.record(z.unknown()),
      expectedVersion: z.number().int().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => patchPluginRecord(i),
  },
  {
    name: 'workbench.sessions.append_message',
    description: '向指定 AI 会话追加助手调研回复',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      sessionId: z.string(),
      role: z.enum(['assistant', 'tool', 'system']).default('assistant'),
      content: z.string().min(1),
      meta: z.record(z.unknown()).optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => appendSessionMessage(i),
  },
  {
    name: 'workbench.knowledge.search',
    description: '基于 SQLite FTS5 检索书库与学习笔记切片，返回带原文 locator 的引用证据',
    riskLevel: 'R0',
    schema: z.object({
      query: z.string(),
      sourceType: z.string().optional(),
      limit: z.number().int().optional().default(8),
    }),
    handler: (i) => searchKnowledge(i),
  },
  {
    name: 'workbench.knowledge.index_source',
    description: '将抓取或下载的网页/文档切片写入 SQLite FTS5 知识库以支持后续检索与引用',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      sourceType: z.string().default('webpage'),
      title: z.string().min(1),
      author: z.string().optional(),
      url: z.string().optional(),
      vaultPath: z.string().optional(),
      linkedTaskId: z.string().optional(),
      chunks: z.array(z.object({ locator: z.string().optional(), content: z.string().min(1) })).min(1),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => indexKnowledgeSource(i),
  },
  {
    name: 'workbench.assets.search',
    description: '检索 11_素材中心 已入库资产',
    riskLevel: 'R0',
    schema: z.object({
      assetCategory: z.string().optional(),
      query: z.string().optional(),
      limit: z.number().int().optional().default(20),
    }),
    handler: (i) => listAssets(i),
  },
  {
    name: 'workbench.assets.archive',
    description: '将已验收的任务产物原子归档至 11_素材中心',
    riskLevel: 'R2',
    requiresIdempotency: true,
    schema: z.object({
      artifactId: z.string(),
      assetCategory: z.string().default('templates'),
      title: z.string().optional(),
      tags: z.array(z.string()).optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => archiveArtifactToAssets(i),
  },
  // --- M2 新增：目标规划、确定性排期、哨兵预警、SQL 复盘与开发沙箱 ---
  {
    name: 'workbench.goals.create_plan_draft',
    description: '创建长期目标及阶段里程碑草案',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      priority: z.number().int().optional(),
      targetDate: z.string().optional(),
      stages: z
        .array(
          z.object({
            title: z.string(),
            outcome: z.string(),
            targetDate: z.string().optional(),
            milestones: z.array(z.object({ title: z.string(), targetDate: z.string().optional() })).optional(),
          })
        )
        .optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => {
      const created = createGoal(i);
      try {
        ensureGoalWorkspace(created.goal.id);
      } catch {
        // Non-fatal if directory cannot be scaffolded.
      }
      return getGoalWorkspaceInfo(created.goal.id) ?? created;
    },
  },
  {
    name: 'workbench.goals.link_task',
    description: '将业务分类任务关联至长期目标',
    riskLevel: 'R1',
    schema: z.object({
      goalId: z.string(),
      taskId: z.string(),
      stageId: z.string().optional(),
      weight: z.number().optional(),
    }),
    handler: (i) => linkTaskToGoal(i),
  },
  {
    name: 'workbench.tasks.add_dependency',
    description: '建立任务前置依赖（自动执行 DAG 无环校验）',
    riskLevel: 'R1',
    schema: z.object({
      taskId: z.string(),
      dependsOnTaskId: z.string(),
      depType: z.enum(['finish_to_start', 'start_to_start', 'finish_to_finish']).optional(),
    }),
    handler: (i) => addTaskDependency(i),
  },
  {
    name: 'workbench.schedule.propose',
    description: '运行确定性排期优化器（校验依赖 DAG、每日精力预算与锁定时间块）',
    riskLevel: 'R0',
    schema: z.object({
      goalId: z.string().optional(),
      planTitle: z.string().optional(),
      taskIds: z.array(z.string()).optional(),
      windowStart: z.string().optional(),
      windowEnd: z.string().optional(),
      dailyEnergyBudget: z.number().int().optional(),
      dailyFocusMinutes: z.number().int().optional(),
    }),
    handler: (i) => proposeDeterministicSchedule(i),
  },
  {
    name: 'workbench.schedule.commit_plan',
    description: '确认排期草案版本并落盘 schedule_allocations',
    riskLevel: 'R2',
    requiresIdempotency: true,
    schema: z.object({
      planVersionId: z.string(),
      lockAllocations: z.boolean().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => commitPlanVersion(i),
  },
  {
    name: 'workbench.metrics.aggregate_review',
    description: '零幻觉 SQL 汇总指定周期内的完成率、工时偏差、延期热点与闭环证据',
    riskLevel: 'R0',
    schema: z.object({
      startDate: z
        .string()
        .nullish()
        .transform((v) => v ?? undefined),
      endDate: z
        .string()
        .nullish()
        .transform((v) => v ?? undefined),
      categories: z.array(z.string()).optional(),
    }),
    handler: (i) => aggregateActionReview(i),
  },
  {
    name: 'workbench.notify.send_alert',
    description: '触发主动阻塞与排期风险哨兵扫描并发送告警',
    riskLevel: 'R1',
    schema: z.object({
      notifyMobile: z.boolean().optional(),
      force: z.boolean().optional(),
    }),
    handler: (i) => runSentinelSweep(i),
  },
  {
    name: 'workbench.dev.prepare_sandbox',
    description: '为 05_开发计划 任务创建独立隔离的 Git Worktree 沙箱',
    riskLevel: 'R1',
    schema: z.object({
      taskId: z.string(),
      baseBranch: z.string().optional(),
    }),
    handler: (i) => prepareDevSandbox(i),
  },
  {
    name: 'workbench.dev.run_tests',
    description: '在隔离沙箱内执行自动化测试、提取 Diff 登记证据并提交 R3 合并主干审批闸门',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      taskId: z.string(),
      workerThreadId: z.string().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => runDevSandboxTestsAndSubmitMergeGate(i),
  },
  {
    name: 'workbench.dev.merge_main',
    description: '执行已通过 R3 审批的沙箱分支合并主干操作（强校验 approval.status===approved）',
    riskLevel: 'R3',
    requiresIdempotency: true,
    schema: z.object({
      approvalId: z.string(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => executeApprovedDevMerge(i),
  },
  {
    name: 'workbench.workspaces.create_by_rule',
    description: '按 9 分类标准规则创建工作目录（自动递增编号、创建标准子目录、写入 README/CONTEXT/.mcp.json 并建立任务与可选目标）',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      categoryDir: z.string().min(1),
      title: z.string().min(1),
      parentDir: z.string().optional(),
      goalNote: z.string().optional(),
      tags: z.array(z.string()).optional(),
      referenceUrl: z.string().optional(),
      ideaTaskId: z.string().optional(),
      createGoal: z.boolean().optional(),
      autoLaunch: z.boolean().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => createWorkspaceByRule({ ...i, autoLaunch: i.autoLaunch ?? false }),
  },
  {
    name: 'workbench.resources.list_tools',
    description: '列出 10_工具目录 及本机软件清单中的可用工具与 MCP 配置',
    riskLevel: 'R0',
    schema: z.object({}),
    handler: () => listHubTools(),
  },
  {
    name: 'workbench.resources.list_skills',
    description: '列出 12_技能中心 统一 Skill 库索引与场景分布',
    riskLevel: 'R0',
    schema: z.object({}),
    handler: () => listHubSkills(),
  },
  {
    name: 'workbench.resources.browse_assets',
    description: '浏览或搜索 11_素材中心 的本地素材文件与目录（支持树形/平铺与媒体类型筛选）',
    riskLevel: 'R0',
    schema: z.object({
      path: z.string().optional(),
      mode: z.enum(['tree', 'flat']).optional(),
      type: z.string().optional(),
      q: z.string().optional(),
      favoriteOnly: z.boolean().optional(),
      limit: z.number().int().positive().max(1000).optional(),
    }),
    handler: (i) => browseHubAssets(i),
  },
  {
    name: 'workbench.resources.archive_file',
    description: '将工作区或任务目录内的可复用产出文件归档至 11_素材中心 指定分类，并写入元数据与检索索引',
    riskLevel: 'R1',
    requiresIdempotency: true,
    schema: z.object({
      sourcePath: z.string().min(1),
      assetCategoryDir: z.string().min(1),
      title: z.string().optional(),
      tags: z.array(z.string()).optional(),
      note: z.string().optional(),
      sourceTaskId: z.string().optional(),
      idempotencyKey: z.string().min(1),
    }),
    handler: (i) => archiveFileToHubAssets(i),
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

function zodTypeToJsonSchema(schema: any): Record<string, unknown> {
  if (!schema || !schema._def) return { type: 'object', properties: {} };
  const def = schema._def;
  const typeName = def.typeName;
  if (typeName === 'ZodOptional' || typeName === 'ZodDefault' || typeName === 'ZodNullable') {
    return zodTypeToJsonSchema(def.innerType);
  }
  if (typeName === 'ZodEffects') {
    return zodTypeToJsonSchema(def.schema);
  }
  if (typeName === 'ZodString') return { type: 'string' };
  if (typeName === 'ZodNumber') return { type: 'number' };
  if (typeName === 'ZodBoolean') return { type: 'boolean' };
  if (typeName === 'ZodEnum') return { type: 'string', enum: def.values };
  if (typeName === 'ZodArray') return { type: 'array', items: zodTypeToJsonSchema(def.type) };
  if (typeName === 'ZodRecord') return { type: 'object', additionalProperties: true };
  if (typeName === 'ZodObject') {
    const shape = typeof def.shape === 'function' ? def.shape() : def.shape || {};
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [k, v] of Object.entries<any>(shape)) {
      if (k === 'idempotencyKey') continue;
      properties[k] = zodTypeToJsonSchema(v);
      const tName = v?._def?.typeName;
      if (tName !== 'ZodOptional' && tName !== 'ZodDefault' && tName !== 'ZodNullable') {
        required.push(k);
      }
    }
    return required.length > 0
      ? { type: 'object', properties, required }
      : { type: 'object', properties };
  }
  return { type: 'string' };
}

export function listMcpResources() {
  return [
    {
      uri: 'workbench://user/brief',
      name: 'User Live Brief',
      description: '个人全貌画像（已确认偏好/爱好/习惯、活跃目标、今日置顶与风险预警）',
      mimeType: 'application/json',
    },
    {
      uri: 'workbench://goals/active',
      name: 'Active Goals',
      description: '当前活跃目标列表与推进进度',
      mimeType: 'application/json',
    },
    {
      uri: 'workbench://tasks/active-summary',
      name: 'Active Tasks Summary',
      description: '进行中/待办/高频改期任务汇总',
      mimeType: 'application/json',
    },
    {
      uri: 'workbench://memories/confirmed',
      name: 'Confirmed Memories',
      description: '用户已确认的长期偏好、习惯与经验记忆',
      mimeType: 'application/json',
    },
    {
      uri: 'workbench://plugins/registry',
      name: 'Plugins Registry',
      description: '已注册专业工坊插件清单',
      mimeType: 'application/json',
    },
    {
      uri: 'workbench://calendar/window',
      name: 'Calendar Window',
      description: '近期日程时间块安排',
      mimeType: 'application/json',
    },
    {
      uri: 'workbench://assets/summary',
      name: 'Assets Summary',
      description: '近期素材与资料索引',
      mimeType: 'application/json',
    },
  ];
}

export function listMcpTools() {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    riskLevel: t.riskLevel,
    requiresIdempotency: Boolean(t.requiresIdempotency),
    inputSchema: zodTypeToJsonSchema(t.schema),
  }));
}

export function readMcpResource(uri: string) {
  const taskMatch = uri.match(/^workbench:\/\/tasks\/([^/]+)\/context$/);
  if (taskMatch) {
    const detail = getTaskDetail(taskMatch[1]);
    if (!detail) throw new Error(`Resource not found: ${uri}`);
    const studioState = getPluginRecord('video-studio', 'studio_state', taskMatch[1]);
    const devSandboxState = getPluginRecord('dev-studio', 'sandbox_state', taskMatch[1]);
    return {
      ...detail,
      studioState: studioState?.dataJson || null,
      devSandboxState: devSandboxState?.dataJson || null,
    };
  }

  const jobMatch = uri.match(/^workbench:\/\/jobs\/([^/]+)$/);
  if (jobMatch) {
    const job = getJob(jobMatch[1]);
    if (!job) throw new Error(`Job not found: ${uri}`);
    return job;
  }

  if (uri.startsWith('workbench://memories/confirmed')) {
    const u = new URL(uri.replace('workbench://', 'http://local/'));
    const scope = u.searchParams.get('scope') || undefined;
    return searchMemories({ scope, confirmedOnly: true, limit: 20 });
  }

  if (uri === 'workbench://user/brief') {
    return buildUserLiveBrief();
  }

  if (uri === 'workbench://plugins/registry') {
    return listPlugins();
  }

  if (uri === 'workbench://runtime/registry') {
    return {
      skills: listRuntimeSkills(),
      agents: listRuntimeAgents(),
      teams: listRuntimeTeams(),
      tools: listAllRuntimeTools(listMcpTools()),
    };
  }

  if (uri === 'workbench://assets/summary') {
    return listAssets({ limit: 50 });
  }

  if (uri === 'workbench://goals/active') {
    return listGoals();
  }

  if (uri === 'workbench://tasks/active-summary') {
    const all = listTasks();
    return {
      doing: all.filter((t) => t.status === 'doing'),
      todo: all.filter((t) => t.status === 'todo'),
      chronicRescheduled: all.filter((t) => t.rescheduleCount >= 2),
    };
  }

  if (uri.startsWith('workbench://calendar/window')) {
    const u = new URL(uri.replace('workbench://', 'http://local/'));
    return getCalendarWindow(
      u.searchParams.get('start') || undefined,
      u.searchParams.get('end') || undefined
    );
  }

  throw new Error(`Unknown MCP resource URI: ${uri}`);
}

export async function invokeMcpTool(name: string, rawArgs: unknown) {
  const def = TOOL_MAP.get(name);
  if (!def) throw new Error(`MCP tool not found: ${name}`);

  const parsed = def.schema.parse(rawArgs);

  if (def.requiresIdempotency && parsed.idempotencyKey) {
    const scopeKey = `${name}::${parsed.idempotencyKey}`;
    const cached = db
      .select()
      .from(idempotencyCache)
      .where(eq(idempotencyCache.scopeKey, scopeKey))
      .get();
    if (cached) {
      return { ok: true, idempotentReplay: true, data: cached.responseJson };
    }

    const result = await def.handler(parsed);
    db.insert(idempotencyCache)
      .values({ scopeKey, responseJson: result, createdAt: nowIso() })
      .onConflictDoNothing()
      .run();
    return { ok: true, idempotentReplay: false, data: result };
  }

  const result = await def.handler(parsed);
  return { ok: true, idempotentReplay: false, data: result };
}
