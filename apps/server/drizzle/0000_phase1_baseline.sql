CREATE TABLE IF NOT EXISTS `acceptance_criteria` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`criteria_version` integer DEFAULT 1 NOT NULL,
	`kind` text DEFAULT 'checklist' NOT NULL,
	`title` text NOT NULL,
	`definition_json` text,
	`required` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_criteria_task` ON `acceptance_criteria` (`task_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `acceptance_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`criteria_id` text NOT NULL,
	`criteria_version` integer DEFAULT 1 NOT NULL,
	`evidence_type` text NOT NULL,
	`evidence_ref` text,
	`summary` text,
	`source` text NOT NULL,
	`verification_status` text DEFAULT 'accepted' NOT NULL,
	`verified_by` text,
	`verified_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`criteria_id`) REFERENCES `acceptance_criteria`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_evidence_criteria` ON `acceptance_evidence` (`criteria_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `agent_run_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`agent_version` text DEFAULT '1.0.0' NOT NULL,
	`prompt_hash` text NOT NULL,
	`system_prompt` text NOT NULL,
	`skills_json` text NOT NULL,
	`tools_json` text NOT NULL,
	`model_policy_json` text NOT NULL,
	`execution_policy_json` text NOT NULL,
	`output_schema_json` text,
	`context_manifest_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uniq_snapshot_run` ON `agent_run_snapshots` (`run_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `agent_run_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`step_no` integer NOT NULL,
	`step_type` text NOT NULL,
	`tool_name` text,
	`summary` text NOT NULL,
	`input_json` text,
	`output_json` text,
	`duration_ms` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_run_steps_run` ON `agent_run_steps` (`run_id`,`step_no`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`root_run_id` text,
	`parent_run_id` text,
	`workflow_run_id` text,
	`snapshot_id` text,
	`session_id` text,
	`task_id` text,
	`agent_id` text NOT NULL,
	`team_id` text,
	`mode` text DEFAULT 'single' NOT NULL,
	`prompt` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`executor_sync_state` text DEFAULT 'idle' NOT NULL,
	`executor_id` text,
	`priority` integer DEFAULT 80 NOT NULL,
	`depth` integer DEFAULT 0 NOT NULL,
	`budget_limit_json` text,
	`budget_reserved_json` text,
	`budget_used_json` text,
	`deadline_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`idempotency_key` text,
	`trace_id` text,
	`control_signal` text DEFAULT 'none' NOT NULL,
	`steering_note` text,
	`step_count` integer DEFAULT 0 NOT NULL,
	`max_steps` integer DEFAULT 12 NOT NULL,
	`summary` text,
	`error_message` text,
	`meta_json` text,
	`started_at` text NOT NULL,
	`finished_at` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `ai_sessions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `agent_runs_thread_id_unique` ON `agent_runs` (`thread_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runs_task` ON `agent_runs` (`task_id`,`started_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runs_session` ON `agent_runs` (`session_id`,`started_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runs_status` ON `agent_runs` (`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runs_root` ON `agent_runs` (`root_run_id`,`started_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runs_sched` ON `agent_runs` (`status`,`priority`,`started_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `ai_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`meta_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `ai_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_messages_session` ON `ai_messages` (`session_id`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `ai_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`channel` text DEFAULT 'fast_lane' NOT NULL,
	`agent_profile` text,
	`worker_thread_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text,
	`worker_thread_id` text,
	`capability` text NOT NULL,
	`risk_level` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`expected_version` integer,
	`title` text NOT NULL,
	`card_schema_json` text NOT NULL,
	`params_snapshot_json` text NOT NULL,
	`user_decision_json` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`idempotency_key` text NOT NULL,
	`expires_at` text,
	`decided_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `ai_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `approvals_idempotency_key_unique` ON `approvals` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_approvals_status` ON `approvals` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `artifacts` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`artifact_type` text NOT NULL,
	`title` text NOT NULL,
	`vault_path` text NOT NULL,
	`preview_path` text,
	`mime_type` text,
	`meta_json` text,
	`archived_asset_id` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_artifacts_task` ON `artifacts` (`task_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `assets` (
	`id` text PRIMARY KEY NOT NULL,
	`asset_category` text DEFAULT 'other' NOT NULL,
	`title` text NOT NULL,
	`vault_path` text NOT NULL,
	`thumb_path` text,
	`mime_type` text,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`source_task_id` text,
	`meta_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `assets_vault_path_unique` ON `assets` (`vault_path`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_assets_cat` ON `assets` (`asset_category`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `capability_tokens` (
	`jti` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`root_run_id` text NOT NULL,
	`executor_id` text NOT NULL,
	`scopes_json` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cap_token_run` ON `capability_tokens` (`run_id`,`revoked_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cap_token_root` ON `capability_tokens` (`root_run_id`,`revoked_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `custom_tools` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`tool_type` text DEFAULT 'http_webhook' NOT NULL,
	`risk_level` text DEFAULT 'R1' NOT NULL,
	`schema_json` text NOT NULL,
	`config_json` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `custom_tools_name_unique` ON `custom_tools` (`name`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `delegations` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_run_id` text NOT NULL,
	`child_run_id` text,
	`idempotency_key` text NOT NULL,
	`mode` text DEFAULT 'worker' NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`join_group_id` text,
	`request_json` text NOT NULL,
	`result_json` text,
	`reserved_budget_json` text,
	`settled_budget_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`parent_run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`child_run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uniq_delegation_idem` ON `delegations` (`parent_run_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_delegation_parent_status` ON `delegations` (`parent_run_id`,`status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `document_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`chunk_index` integer NOT NULL,
	`locator` text,
	`content` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `knowledge_sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_chunks_source` ON `document_chunks` (`source_id`,`chunk_index`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `domain_events` (
	`id` text PRIMARY KEY NOT NULL,
	`aggregate_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`aggregate_version` integer NOT NULL,
	`event_type` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text NOT NULL,
	`idempotency_key` text,
	`payload_json` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_events_type` ON `domain_events` (`event_type`,`occurred_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `execution_records` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`operation` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text,
	`status` text NOT NULL,
	`result_json` text,
	`error_message` text,
	`executed_by` text DEFAULT 'domain_command_gateway' NOT NULL,
	`executed_at` text NOT NULL,
	FOREIGN KEY (`proposal_id`) REFERENCES `proposals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_exec_records_proposal` ON `execution_records` (`proposal_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `executor_handles` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`executor_id` text NOT NULL,
	`external_ref_id` text NOT NULL,
	`last_external_cursor` text,
	`last_heartbeat_at` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`meta_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uniq_handle_run_exec` ON `executor_handles` (`run_id`,`executor_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_handle_heartbeat` ON `executor_handles` (`status`,`last_heartbeat_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `explore_topics` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`title` text NOT NULL,
	`sub` text,
	`status` text DEFAULT 'exploring' NOT NULL,
	`clarity` integer DEFAULT 24 NOT NULL,
	`step` integer DEFAULT 0 NOT NULL,
	`studio_id` text,
	`goal_id` text,
	`intent_json` text NOT NULL,
	`research_json` text NOT NULL,
	`archive_json` text,
	`plan_stale` integer DEFAULT false NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `ai_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `explore_topics_session_id_unique` ON `explore_topics` (`session_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_explore_topics_updated` ON `explore_topics` (`updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_explore_topics_goal` ON `explore_topics` (`goal_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `goal_stages` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text NOT NULL,
	`title` text NOT NULL,
	`outcome` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`target_date` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `goal_tasks` (
	`goal_id` text NOT NULL,
	`task_id` text NOT NULL,
	`stage_id` text,
	`is_primary` integer DEFAULT true NOT NULL,
	`weight` real DEFAULT 1 NOT NULL,
	PRIMARY KEY(`goal_id`, `task_id`),
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`stage_id`) REFERENCES `goal_stages`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `goals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text DEFAULT 'default' NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'active' NOT NULL,
	`priority` integer DEFAULT 2 NOT NULL,
	`start_date` text,
	`target_date` text,
	`metrics_json` text DEFAULT '[]',
	`meta_json` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `growth_assessments` (
	`id` text PRIMARY KEY NOT NULL,
	`dimension_id` text NOT NULL,
	`window_start` text NOT NULL,
	`window_end` text NOT NULL,
	`score` real,
	`confidence` real DEFAULT 0 NOT NULL,
	`data_completeness` text DEFAULT 'insufficient' NOT NULL,
	`breakdown_json` text NOT NULL,
	`narrative` text NOT NULL,
	`suggested_proposal_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dimension_id`) REFERENCES `growth_dimensions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_growth_assess_dim` ON `growth_assessments` (`dimension_id`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `growth_dimensions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text DEFAULT 'default' NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`sensitivity` text DEFAULT 'normal' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `growth_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`dimension_id` text NOT NULL,
	`indicator_id` text NOT NULL,
	`source_type` text DEFAULT 'manual' NOT NULL,
	`source_ref_id` text,
	`value` real DEFAULT 1 NOT NULL,
	`summary` text NOT NULL,
	`observed_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dimension_id`) REFERENCES `growth_dimensions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`indicator_id`) REFERENCES `growth_indicators`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_growth_ev_ind_obs` ON `growth_evidence` (`indicator_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_growth_ev_dim_obs` ON `growth_evidence` (`dimension_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `growth_indicators` (
	`id` text PRIMARY KEY NOT NULL,
	`dimension_id` text NOT NULL,
	`name` text NOT NULL,
	`unit` text DEFAULT '次' NOT NULL,
	`target_value` real DEFAULT 4 NOT NULL,
	`weight` real DEFAULT 1 NOT NULL,
	`scoring_rule_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dimension_id`) REFERENCES `growth_dimensions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_growth_ind_dim` ON `growth_indicators` (`dimension_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `idempotency_cache` (
	`scope_key` text PRIMARY KEY NOT NULL,
	`response_json` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_idem_created` ON `idempotency_cache` (`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`session_id` text,
	`job_type` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`params_json` text NOT NULL,
	`result_json` text,
	`error_message` text,
	`on_complete_event` text,
	`on_failed_event` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`session_id`) REFERENCES `ai_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_jobs_status` ON `jobs` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_jobs_task` ON `jobs` (`task_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_jobs_session` ON `jobs` (`session_id`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `knowledge_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`source_type` text DEFAULT 'book' NOT NULL,
	`title` text NOT NULL,
	`author` text,
	`url` text,
	`vault_path` text,
	`parse_status` text DEFAULT 'indexed' NOT NULL,
	`linked_task_id` text,
	`meta_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `memories` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text DEFAULT 'default' NOT NULL,
	`scope` text DEFAULT 'global' NOT NULL,
	`type` text NOT NULL,
	`content` text NOT NULL,
	`source_type` text NOT NULL,
	`source_id` text,
	`confidence` real DEFAULT 0.75 NOT NULL,
	`confirmation_status` text DEFAULT 'inferred' NOT NULL,
	`supersedes_memory_id` text,
	`sensitivity` text DEFAULT 'normal' NOT NULL,
	`valid_from` text,
	`valid_until` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memories_scope_status` ON `memories` (`scope`,`confirmation_status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `milestones` (
	`id` text PRIMARY KEY NOT NULL,
	`stage_id` text NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`target_date` text,
	`achieved_at` text,
	FOREIGN KEY (`stage_id`) REFERENCES `goal_stages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `outbox_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_retry_at` text,
	`created_at` text NOT NULL,
	`delivered_at` text,
	FOREIGN KEY (`event_id`) REFERENCES `domain_events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `outbox_events_event_id_unique` ON `outbox_events` (`event_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_outbox_poll` ON `outbox_events` (`status`,`next_retry_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `plan_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`version_no` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`proposal_json` text NOT NULL,
	`confirmed_at` text,
	`created_by` text DEFAULT 'scheduler' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uniq_plan_ver` ON `plan_versions` (`plan_id`,`version_no`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`goal_id` text,
	`title` text NOT NULL,
	`active_version_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `plugin_records` (
	`id` text PRIMARY KEY NOT NULL,
	`plugin_id` text NOT NULL,
	`task_id` text,
	`record_type` text NOT NULL,
	`data_json` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_plugin_records` ON `plugin_records` (`plugin_id`,`record_type`,`task_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text DEFAULT 'default' NOT NULL,
	`source_run_id` text,
	`workflow_run_id` text,
	`operation` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text,
	`payload_json` text NOT NULL,
	`payload_hash` text NOT NULL,
	`base_version` integer,
	`rationale` text NOT NULL,
	`evidence_refs_json` text DEFAULT '[]' NOT NULL,
	`risk_level` text DEFAULT 'R2' NOT NULL,
	`status` text DEFAULT 'pending_approval' NOT NULL,
	`idempotency_key` text NOT NULL,
	`decision_note` text,
	`decided_at` text,
	`executed_at` text,
	`expires_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`source_run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `proposals_idempotency_key_unique` ON `proposals` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_proposals_status` ON `proposals` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_proposals_run` ON `proposals` (`source_run_id`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_proposals_wf` ON `proposals` (`workflow_run_id`,`status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `push_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`platform` text DEFAULT 'ios' NOT NULL,
	`push_token` text NOT NULL,
	`device_name` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `push_devices_device_id_unique` ON `push_devices` (`device_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `run_events` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`event_id` text NOT NULL,
	`run_id` text NOT NULL,
	`root_run_id` text NOT NULL,
	`type` text NOT NULL,
	`payload_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `run_events_event_id_unique` ON `run_events` (`event_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_run_events_run_seq` ON `run_events` (`run_id`,`seq`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_run_events_root_seq` ON `run_events` (`root_run_id`,`seq`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `schedule_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_version_id` text,
	`task_id` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text NOT NULL,
	`energy_cost` integer DEFAULT 2 NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`title` text,
	`note` text,
	`reason_codes_json` text DEFAULT '[]',
	`created_at` text NOT NULL,
	FOREIGN KEY (`plan_version_id`) REFERENCES `plan_versions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_alloc_time` ON `schedule_allocations` (`start_at`,`end_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_alloc_task` ON `schedule_allocations` (`task_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `task_dependencies` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`depends_on_task_id` text NOT NULL,
	`dep_type` text DEFAULT 'finish_to_start' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`depends_on_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uniq_task_dep` ON `task_dependencies` (`task_id`,`depends_on_task_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text DEFAULT 'default' NOT NULL,
	`display_code` text NOT NULL,
	`category_dir` text NOT NULL,
	`parent_dir` text,
	`vault_path` text NOT NULL,
	`title` text NOT NULL,
	`goal_note` text,
	`progress` text,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`todos_json` text DEFAULT '[]' NOT NULL,
	`conclusions_json` text DEFAULT '[]' NOT NULL,
	`references_json` text DEFAULT '[]' NOT NULL,
	`task_type` text DEFAULT 'one_off' NOT NULL,
	`recurrence_rule` text,
	`planned_start_at` text,
	`recommended_category_dir` text,
	`status` text DEFAULT 'todo' NOT NULL,
	`closure_status` text DEFAULT 'pending_evidence' NOT NULL,
	`closure_summary` text,
	`priority` integer DEFAULT 2 NOT NULL,
	`energy_cost` integer DEFAULT 2 NOT NULL,
	`source_task_id` text,
	`promoted_to_task_id` text,
	`estimated_minutes` integer,
	`actual_minutes` integer,
	`due_at` text,
	`started_at` text,
	`completed_at` text,
	`reschedule_count` integer DEFAULT 0 NOT NULL,
	`owner_plugin_id` text,
	`meta_json` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_by` text DEFAULT 'user' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `tasks_display_code_unique` ON `tasks` (`display_code`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tasks_cat_status` ON `tasks` (`category_dir`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tasks_due` ON `tasks` (`due_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `time_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`goal_id` text,
	`title` text NOT NULL,
	`goal_label` text,
	`hue` text,
	`source` text DEFAULT 'timer' NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text NOT NULL,
	`duration_secs` integer DEFAULT 0 NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_time_entries_started` ON `time_entries` (`started_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_time_entries_task` ON `time_entries` (`task_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `workflow_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`version` text DEFAULT '1.0.0' NOT NULL,
	`trigger` text NOT NULL,
	`description` text NOT NULL,
	`nodes_json` text NOT NULL,
	`edges_json` text NOT NULL,
	`completion_policy_json` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `workflow_node_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workflow_run_id` text NOT NULL,
	`node_id` text NOT NULL,
	`node_type` text NOT NULL,
	`attempt` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`input_json` text,
	`output_json` text,
	`agent_run_id` text,
	`proposal_id` text,
	`error_message` text,
	`started_at` text NOT NULL,
	`finished_at` text,
	FOREIGN KEY (`workflow_run_id`) REFERENCES `workflow_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_wf_node_runs_wf` ON `workflow_node_runs` (`workflow_run_id`,`started_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `workflow_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workflow_id` text NOT NULL,
	`workflow_version` text DEFAULT '1.0.0' NOT NULL,
	`owner_id` text DEFAULT 'default' NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`current_node_id` text,
	`input_json` text NOT NULL,
	`context_json` text NOT NULL,
	`output_json` text,
	`error_message` text,
	`idempotency_key` text,
	`started_at` text NOT NULL,
	`finished_at` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workflow_id`) REFERENCES `workflow_definitions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_wf_runs_status` ON `workflow_runs` (`status`,`updated_at`);
--> statement-breakpoint
CREATE VIRTUAL TABLE IF NOT EXISTS `memories_fts` USING fts5(
  memory_id UNINDEXED,
  scope,
  content,
  tokenize = 'unicode61'
);
--> statement-breakpoint
CREATE VIRTUAL TABLE IF NOT EXISTS `document_chunks_fts` USING fts5(
  chunk_id UNINDEXED,
  source_id UNINDEXED,
  content,
  tokenize = 'unicode61'
);