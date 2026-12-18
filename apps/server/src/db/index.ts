import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { config } from '../config.js';
import * as schema from './schema.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
fs.mkdirSync(config.vaultRoot, { recursive: true });

export const sqlite = new Database(config.dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('synchronous = NORMAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle(sqlite, { schema });

export function initDatabase() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      display_code TEXT NOT NULL UNIQUE,
      category_dir TEXT NOT NULL,
      parent_dir TEXT,
      vault_path TEXT NOT NULL,
      title TEXT NOT NULL,
      goal_note TEXT,
      progress TEXT,
      tags_json TEXT NOT NULL DEFAULT '[]',
      todos_json TEXT NOT NULL DEFAULT '[]',
      conclusions_json TEXT NOT NULL DEFAULT '[]',
      references_json TEXT NOT NULL DEFAULT '[]',
      task_type TEXT NOT NULL DEFAULT 'one_off',
      recurrence_rule TEXT,
      planned_start_at TEXT,
      recommended_category_dir TEXT,
      status TEXT NOT NULL DEFAULT 'todo',
      closure_status TEXT NOT NULL DEFAULT 'pending_evidence',
      closure_summary TEXT,
      priority INTEGER NOT NULL DEFAULT 2,
      energy_cost INTEGER NOT NULL DEFAULT 2,
      source_task_id TEXT,
      promoted_to_task_id TEXT,
      estimated_minutes INTEGER,
      actual_minutes INTEGER,
      due_at TEXT,
      started_at TEXT,
      completed_at TEXT,
      reschedule_count INTEGER NOT NULL DEFAULT 0,
      owner_plugin_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_cat_status ON tasks(category_dir, status);
    CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_at);

    CREATE TABLE IF NOT EXISTS task_dependencies (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      depends_on_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      dep_type TEXT NOT NULL DEFAULT 'finish_to_start',
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_task_dep ON task_dependencies(task_id, depends_on_task_id);

    CREATE TABLE IF NOT EXISTS acceptance_criteria (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      criteria_version INTEGER NOT NULL DEFAULT 1,
      kind TEXT NOT NULL DEFAULT 'checklist',
      title TEXT NOT NULL,
      definition_json TEXT,
      required INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_criteria_task ON acceptance_criteria(task_id);

    CREATE TABLE IF NOT EXISTS acceptance_evidence (
      id TEXT PRIMARY KEY,
      criteria_id TEXT NOT NULL REFERENCES acceptance_criteria(id) ON DELETE CASCADE,
      criteria_version INTEGER NOT NULL DEFAULT 1,
      evidence_type TEXT NOT NULL,
      evidence_ref TEXT,
      summary TEXT,
      source TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'accepted',
      verified_by TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_evidence_criteria ON acceptance_evidence(criteria_id);

    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      artifact_type TEXT NOT NULL,
      title TEXT NOT NULL,
      vault_path TEXT NOT NULL,
      preview_path TEXT,
      mime_type TEXT,
      meta_json TEXT,
      archived_asset_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_artifacts_task ON artifacts(task_id);

    -- M2 目标与排期域 (8 张表)
    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      priority INTEGER NOT NULL DEFAULT 2,
      start_date TEXT,
      target_date TEXT,
      metrics_json TEXT NOT NULL DEFAULT '[]',
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goal_stages (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      outcome TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      target_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS milestones (
      id TEXT PRIMARY KEY,
      stage_id TEXT NOT NULL REFERENCES goal_stages(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      target_date TEXT,
      achieved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS goal_tasks (
      goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      stage_id TEXT REFERENCES goal_stages(id) ON DELETE SET NULL,
      is_primary INTEGER NOT NULL DEFAULT 1,
      weight REAL NOT NULL DEFAULT 1.0,
      PRIMARY KEY (goal_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      active_version_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plan_versions (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      proposal_json TEXT NOT NULL,
      confirmed_at TEXT,
      created_by TEXT NOT NULL DEFAULT 'scheduler',
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_plan_ver ON plan_versions(plan_id, version_no);

    CREATE TABLE IF NOT EXISTS schedule_allocations (
      id TEXT PRIMARY KEY,
      plan_version_id TEXT REFERENCES plan_versions(id) ON DELETE SET NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      energy_cost INTEGER NOT NULL DEFAULT 2,
      locked INTEGER NOT NULL DEFAULT 0,
      reason_codes_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_alloc_time ON schedule_allocations(start_at, end_at);
    CREATE INDEX IF NOT EXISTS idx_alloc_task ON schedule_allocations(task_id);

    -- 记忆、知识库与素材中心
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      scope TEXT NOT NULL DEFAULT 'global',
      type TEXT NOT NULL,
      content TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      confidence REAL NOT NULL DEFAULT 0.75,
      confirmation_status TEXT NOT NULL DEFAULT 'inferred',
      supersedes_memory_id TEXT,
      sensitivity TEXT NOT NULL DEFAULT 'normal',
      valid_from TEXT,
      valid_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memories_scope_status ON memories(scope, confirmation_status);

    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
      memory_id UNINDEXED,
      scope,
      content,
      tokenize = 'unicode61'
    );

    CREATE TABLE IF NOT EXISTS ai_sessions (
      id TEXT PRIMARY KEY,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      channel TEXT NOT NULL DEFAULT 'fast_lane',
      agent_profile TEXT,
      worker_thread_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      meta_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_session ON ai_messages(session_id, created_at);

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      session_id TEXT REFERENCES ai_sessions(id) ON DELETE SET NULL,
      worker_thread_id TEXT,
      capability TEXT NOT NULL,
      risk_level TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      expected_version INTEGER,
      title TEXT NOT NULL,
      card_schema_json TEXT NOT NULL,
      params_snapshot_json TEXT NOT NULL,
      user_decision_json TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      idempotency_key TEXT NOT NULL UNIQUE,
      expires_at TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status, created_at);

    CREATE TABLE IF NOT EXISTS plugin_records (
      id TEXT PRIMARY KEY,
      plugin_id TEXT NOT NULL,
      task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_plugin_records ON plugin_records(plugin_id, record_type, task_id);

    CREATE TABLE IF NOT EXISTS domain_events (
      id TEXT PRIMARY KEY,
      aggregate_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      aggregate_version INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      actor_type TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      idempotency_key TEXT,
      payload_json TEXT NOT NULL,
      occurred_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_type ON domain_events(event_type, occurred_at);

    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL UNIQUE REFERENCES domain_events(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      created_at TEXT NOT NULL,
      delivered_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_poll ON outbox_events(status, next_retry_at);

    CREATE TABLE IF NOT EXISTS idempotency_cache (
      scope_key TEXT PRIMARY KEY,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      session_id TEXT REFERENCES ai_sessions(id) ON DELETE SET NULL,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      progress INTEGER NOT NULL DEFAULT 0,
      params_json TEXT NOT NULL,
      result_json TEXT,
      error_message TEXT,
      on_complete_event TEXT,
      on_failed_event TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_jobs_task ON jobs(task_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_session ON jobs(session_id, created_at);

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      asset_category TEXT NOT NULL DEFAULT 'other',
      title TEXT NOT NULL,
      vault_path TEXT NOT NULL UNIQUE,
      thumb_path TEXT,
      mime_type TEXT,
      tags_json TEXT NOT NULL DEFAULT '[]',
      source_task_id TEXT,
      meta_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_assets_vault_path ON assets(vault_path);
    CREATE INDEX IF NOT EXISTS idx_assets_cat ON assets(asset_category);

    CREATE TABLE IF NOT EXISTS knowledge_sources (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL DEFAULT 'book',
      title TEXT NOT NULL,
      author TEXT,
      url TEXT,
      vault_path TEXT,
      parse_status TEXT NOT NULL DEFAULT 'indexed',
      linked_task_id TEXT,
      meta_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      locator TEXT,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chunks_source ON document_chunks(source_id, chunk_index);

    CREATE VIRTUAL TABLE IF NOT EXISTS document_chunks_fts USING fts5(
      chunk_id UNINDEXED,
      source_id UNINDEXED,
      content,
      tokenize = 'unicode61'
    );

    CREATE TABLE IF NOT EXISTS push_devices (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL UNIQUE,
      platform TEXT NOT NULL DEFAULT 'ios',
      push_token TEXT NOT NULL,
      device_name TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- AI 运行时基础设施：自定义工具、Agent 运行实例与执行步骤轨迹
    CREATE TABLE IF NOT EXISTS custom_tools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      tool_type TEXT NOT NULL DEFAULT 'http_webhook',
      risk_level TEXT NOT NULL DEFAULT 'R1',
      schema_json TEXT NOT NULL DEFAULT '{}',
      config_json TEXT NOT NULL DEFAULT '{}',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL UNIQUE,
      parent_run_id TEXT,
      session_id TEXT REFERENCES ai_sessions(id) ON DELETE SET NULL,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      agent_id TEXT NOT NULL,
      team_id TEXT,
      mode TEXT NOT NULL DEFAULT 'single',
      prompt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      control_signal TEXT NOT NULL DEFAULT 'none',
      steering_note TEXT,
      step_count INTEGER NOT NULL DEFAULT 0,
      max_steps INTEGER NOT NULL DEFAULT 12,
      summary TEXT,
      error_message TEXT,
      meta_json TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_runs_task ON agent_runs(task_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_runs_session ON agent_runs(session_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_runs_status ON agent_runs(status, updated_at);

    CREATE TABLE IF NOT EXISTS agent_run_steps (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      step_no INTEGER NOT NULL,
      step_type TEXT NOT NULL,
      tool_name TEXT,
      summary TEXT NOT NULL,
      input_json TEXT,
      output_json TEXT,
      duration_ms INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_run_steps_run ON agent_run_steps(run_id, step_no);

    -- Agent OS v2.0 Control Plane 核心表
    CREATE TABLE IF NOT EXISTS agent_run_snapshots (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL UNIQUE REFERENCES agent_runs(id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL,
      agent_version TEXT NOT NULL DEFAULT '1.0.0',
      prompt_hash TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      skills_json TEXT NOT NULL DEFAULT '[]',
      tools_json TEXT NOT NULL DEFAULT '[]',
      model_policy_json TEXT NOT NULL DEFAULT '{}',
      execution_policy_json TEXT NOT NULL DEFAULT '{}',
      output_schema_json TEXT,
      context_manifest_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS run_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      root_run_id TEXT NOT NULL,
      type TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_run_events_run_seq ON run_events(run_id, seq);
    CREATE INDEX IF NOT EXISTS idx_run_events_root_seq ON run_events(root_run_id, seq);

    CREATE TABLE IF NOT EXISTS executor_handles (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      executor_id TEXT NOT NULL,
      external_ref_id TEXT NOT NULL,
      last_external_cursor TEXT,
      last_heartbeat_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      meta_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_handle_run_exec ON executor_handles(run_id, executor_id);
    CREATE INDEX IF NOT EXISTS idx_handle_heartbeat ON executor_handles(status, last_heartbeat_at);

    CREATE TABLE IF NOT EXISTS delegations (
      id TEXT PRIMARY KEY,
      parent_run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      child_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
      idempotency_key TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'worker',
      status TEXT NOT NULL DEFAULT 'requested',
      join_group_id TEXT,
      request_json TEXT NOT NULL DEFAULT '{}',
      result_json TEXT,
      reserved_budget_json TEXT,
      settled_budget_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_delegation_idem ON delegations(parent_run_id, idempotency_key);
    CREATE INDEX IF NOT EXISTS idx_delegation_parent_status ON delegations(parent_run_id, status);

    CREATE TABLE IF NOT EXISTS capability_tokens (
      jti TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      root_run_id TEXT NOT NULL,
      executor_id TEXT NOT NULL,
      scopes_json TEXT NOT NULL DEFAULT '{}',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cap_token_run ON capability_tokens(run_id, revoked_at);
    CREATE INDEX IF NOT EXISTS idx_cap_token_root ON capability_tokens(root_run_id, revoked_at);

    -- Agent OS v2.0 Phase 1: Proposal / Domain Command & Workflow Engine
    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL DEFAULT 'default',
      source_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
      workflow_run_id TEXT,
      operation TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      payload_hash TEXT NOT NULL,
      base_version INTEGER,
      rationale TEXT NOT NULL,
      evidence_refs_json TEXT NOT NULL DEFAULT '[]',
      risk_level TEXT NOT NULL DEFAULT 'R2',
      status TEXT NOT NULL DEFAULT 'pending_approval',
      idempotency_key TEXT NOT NULL UNIQUE,
      decision_note TEXT,
      decided_at TEXT,
      executed_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_proposals_run ON proposals(source_run_id, status);
    CREATE INDEX IF NOT EXISTS idx_proposals_wf ON proposals(workflow_run_id, status);

    CREATE TABLE IF NOT EXISTS execution_records (
      id TEXT PRIMARY KEY,
      proposal_id TEXT NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
      operation TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      status TEXT NOT NULL,
      result_json TEXT,
      error_message TEXT,
      executed_by TEXT NOT NULL DEFAULT 'domain_command_gateway',
      executed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_exec_records_proposal ON execution_records(proposal_id);

    CREATE TABLE IF NOT EXISTS workflow_definitions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '1.0.0',
      trigger TEXT NOT NULL,
      description TEXT NOT NULL,
      nodes_json TEXT NOT NULL DEFAULT '[]',
      edges_json TEXT NOT NULL DEFAULT '[]',
      completion_policy_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL REFERENCES workflow_definitions(id) ON DELETE RESTRICT,
      workflow_version TEXT NOT NULL DEFAULT '1.0.0',
      owner_id TEXT NOT NULL DEFAULT 'default',
      status TEXT NOT NULL DEFAULT 'queued',
      current_node_id TEXT,
      input_json TEXT NOT NULL DEFAULT '{}',
      context_json TEXT NOT NULL DEFAULT '{}',
      output_json TEXT,
      error_message TEXT,
      idempotency_key TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_wf_runs_status ON workflow_runs(status, updated_at);

    CREATE TABLE IF NOT EXISTS workflow_node_runs (
      id TEXT PRIMARY KEY,
      workflow_run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
      node_id TEXT NOT NULL,
      node_type TEXT NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      input_json TEXT,
      output_json TEXT,
      agent_run_id TEXT,
      proposal_id TEXT,
      error_message TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_wf_node_runs_wf ON workflow_node_runs(workflow_run_id, started_at);

    -- Agent OS v2.0 Phase 3: 个人成长证据评估模型
    CREATE TABLE IF NOT EXISTS growth_dimensions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      sensitivity TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS growth_indicators (
      id TEXT PRIMARY KEY,
      dimension_id TEXT NOT NULL REFERENCES growth_dimensions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT '次',
      target_value REAL NOT NULL DEFAULT 4,
      weight REAL NOT NULL DEFAULT 1,
      scoring_rule_json TEXT NOT NULL DEFAULT '{"type":"ratio","windowDays":30}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_growth_ind_dim ON growth_indicators(dimension_id);

    CREATE TABLE IF NOT EXISTS growth_evidence (
      id TEXT PRIMARY KEY,
      dimension_id TEXT NOT NULL REFERENCES growth_dimensions(id) ON DELETE CASCADE,
      indicator_id TEXT NOT NULL REFERENCES growth_indicators(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL DEFAULT 'manual',
      source_ref_id TEXT,
      value REAL NOT NULL DEFAULT 1,
      summary TEXT NOT NULL,
      observed_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_growth_ev_ind_obs ON growth_evidence(indicator_id, observed_at);
    CREATE INDEX IF NOT EXISTS idx_growth_ev_dim_obs ON growth_evidence(dimension_id, observed_at);

    CREATE TABLE IF NOT EXISTS growth_assessments (
      id TEXT PRIMARY KEY,
      dimension_id TEXT NOT NULL REFERENCES growth_dimensions(id) ON DELETE CASCADE,
      window_start TEXT NOT NULL,
      window_end TEXT NOT NULL,
      score REAL,
      confidence REAL NOT NULL DEFAULT 0,
      data_completeness TEXT NOT NULL DEFAULT 'insufficient',
      breakdown_json TEXT NOT NULL DEFAULT '[]',
      narrative TEXT NOT NULL,
      suggested_proposal_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_growth_assess_dim ON growth_assessments(dimension_id, created_at);

    -- Loop 正式工作台补齐表：任务执行时间记录事实 & 探索与设计课题空间
    CREATE TABLE IF NOT EXISTS time_entries (
      id TEXT PRIMARY KEY,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      goal_label TEXT,
      hue TEXT,
      source TEXT NOT NULL DEFAULT 'timer',
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      duration_secs INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_time_entries_started ON time_entries(started_at);
    CREATE INDEX IF NOT EXISTS idx_time_entries_task ON time_entries(task_id);

    CREATE TABLE IF NOT EXISTS explore_topics (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL UNIQUE REFERENCES ai_sessions(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      sub TEXT,
      status TEXT NOT NULL DEFAULT 'exploring',
      clarity INTEGER NOT NULL DEFAULT 24,
      step INTEGER NOT NULL DEFAULT 0,
      studio_id TEXT,
      goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
      intent_json TEXT NOT NULL DEFAULT '{}',
      research_json TEXT NOT NULL DEFAULT '{}',
      archive_json TEXT,
      plan_stale INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_explore_topics_updated ON explore_topics(updated_at);
    CREATE INDEX IF NOT EXISTS idx_explore_topics_goal ON explore_topics(goal_id);
  `);

  // 兼容已有 M0/M1/M3 数据库，安全补列
  for (const alterSql of [
    `ALTER TABLE tasks ADD COLUMN energy_cost INTEGER NOT NULL DEFAULT 2;`,
    `ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT;`,
    `ALTER TABLE tasks ADD COLUMN planned_start_at TEXT;`,
    `ALTER TABLE tasks ADD COLUMN recommended_category_dir TEXT;`,
    `ALTER TABLE tasks ADD COLUMN meta_json TEXT;`,
    `ALTER TABLE goals ADD COLUMN meta_json TEXT;`,
    `ALTER TABLE schedule_allocations ADD COLUMN title TEXT;`,
    `ALTER TABLE schedule_allocations ADD COLUMN note TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN root_run_id TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN workflow_run_id TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN snapshot_id TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN executor_sync_state TEXT NOT NULL DEFAULT 'idle';`,
    `ALTER TABLE agent_runs ADD COLUMN executor_id TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN priority INTEGER NOT NULL DEFAULT 80;`,
    `ALTER TABLE agent_runs ADD COLUMN depth INTEGER NOT NULL DEFAULT 0;`,
    `ALTER TABLE agent_runs ADD COLUMN budget_limit_json TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN budget_reserved_json TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN budget_used_json TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN deadline_at TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN version INTEGER NOT NULL DEFAULT 1;`,
    `ALTER TABLE agent_runs ADD COLUMN idempotency_key TEXT;`,
    `ALTER TABLE agent_runs ADD COLUMN trace_id TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_runs_root ON agent_runs(root_run_id, started_at);`,
    `CREATE INDEX IF NOT EXISTS idx_runs_sched ON agent_runs(status, priority, started_at);`,
    `ALTER TABLE jobs ADD COLUMN session_id TEXT;`,
    `ALTER TABLE jobs ADD COLUMN on_failed_event TEXT;`,
    `CREATE INDEX IF NOT EXISTS idx_jobs_session ON jobs(session_id, created_at);`,
  ]) {
    try {
      sqlite.exec(alterSql);
    } catch {
      // 列或索引已存在则忽略
    }
  }

  const memCount = sqlite.prepare('SELECT COUNT(*) as c FROM memories').get() as { c: number };
  if (memCount.c === 0) {
    const id = 'mem_seed_video_style';
    const ts = new Date().toISOString();
    const content = '科普视频开头前 15 秒必须直入核心冲突，禁止铺垫寒暄；视觉偏好干净精致的微缩/信息图风格，拒绝刻意丑化画风。';
    sqlite
      .prepare(
        `INSERT INTO memories (id, workspace_id, scope, type, content, source_type, confidence, confirmation_status, sensitivity, created_at, updated_at)
         VALUES (?, 'default', 'video-studio', 'procedural', ?, 'manual', 1.0, 'user_confirmed', 'normal', ?, ?)`
      )
      .run(id, content, ts, ts);
    sqlite
      .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
      .run(id, 'video-studio', content);
  }
}
