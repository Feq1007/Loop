UPDATE `goals` SET `meta_json` = json_set(
	COALESCE(`meta_json`, '{}'),
	'$.stages',
	json(COALESCE((
		SELECT json_group_array(json_object(
			'id', s.id,
			'goalId', s.goal_id,
			'title', s.title,
			'outcome', s.outcome,
			'sortOrder', s.sort_order,
			'targetDate', s.target_date,
			'createdAt', s.created_at,
			'milestones', json(COALESCE((
				SELECT json_group_array(json_object(
					'id', m.id,
					'stageId', m.stage_id,
					'title', m.title,
					'status', m.status,
					'targetDate', m.target_date,
					'achievedAt', m.achieved_at
				))
				FROM `milestones` m WHERE m.stage_id = s.id
			), '[]'))
		))
		FROM `goal_stages` s WHERE s.goal_id = `goals`.id
	), '[]'))
)
WHERE EXISTS (SELECT 1 FROM `goal_stages` s WHERE s.goal_id = `goals`.id);--> statement-breakpoint
DROP TABLE `milestones`;--> statement-breakpoint
CREATE TABLE `__new_goal_tasks` (
	`goal_id` text NOT NULL,
	`task_id` text NOT NULL,
	`stage_id` text,
	`is_primary` integer DEFAULT true NOT NULL,
	`weight` real DEFAULT 1 NOT NULL,
	PRIMARY KEY(`goal_id`, `task_id`),
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_goal_tasks`("goal_id", "task_id", "stage_id", "is_primary", "weight") SELECT "goal_id", "task_id", "stage_id", "is_primary", "weight" FROM `goal_tasks`;--> statement-breakpoint
DROP TABLE `goal_tasks`;--> statement-breakpoint
ALTER TABLE `__new_goal_tasks` RENAME TO `goal_tasks`;--> statement-breakpoint
DROP TABLE `goal_stages`;--> statement-breakpoint
INSERT INTO `proposals` (
	`id`, `owner_id`, `source_run_id`, `workflow_run_id`, `operation`, `target_type`, `target_id`,
	`payload_json`, `payload_hash`, `base_version`, `rationale`, `evidence_refs_json`, `risk_level`,
	`status`, `idempotency_key`, `decision_note`, `decided_at`, `user_decision_json`, `executed_at`,
	`expires_at`, `created_at`, `updated_at`
)
SELECT
	pv.id,
	'default',
	NULL,
	NULL,
	'schedule.plan',
	'schedule_plan',
	pv.plan_id,
	pv.proposal_json,
	lower(hex(randomblob(32))),
	pv.version_no,
	'Migrated deterministic schedule plan version',
	'[]',
	'R0',
	CASE pv.status
		WHEN 'confirmed' THEN 'executed'
		WHEN 'superseded' THEN 'stale'
		ELSE pv.status
	END,
	'plan_version::' || pv.id,
	'Migrated schedule plan version',
	CASE WHEN pv.status = 'confirmed' THEN pv.confirmed_at ELSE NULL END,
	NULL,
	CASE WHEN pv.status = 'confirmed' THEN pv.confirmed_at ELSE NULL END,
	NULL,
	pv.created_at,
	COALESCE(pv.confirmed_at, pv.created_at)
FROM `plan_versions` pv
WHERE pv.id NOT IN (SELECT id FROM `proposals`);--> statement-breakpoint
CREATE TABLE `__new_schedule_allocations` (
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
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_schedule_allocations`("id", "plan_version_id", "task_id", "start_at", "end_at", "energy_cost", "locked", "title", "note", "reason_codes_json", "created_at") SELECT "id", "plan_version_id", "task_id", "start_at", "end_at", "energy_cost", "locked", "title", "note", "reason_codes_json", "created_at" FROM `schedule_allocations`;--> statement-breakpoint
DROP TABLE `schedule_allocations`;--> statement-breakpoint
ALTER TABLE `__new_schedule_allocations` RENAME TO `schedule_allocations`;--> statement-breakpoint
CREATE INDEX `idx_alloc_time` ON `schedule_allocations` (`start_at`,`end_at`);--> statement-breakpoint
CREATE INDEX `idx_alloc_task` ON `schedule_allocations` (`task_id`);--> statement-breakpoint
DROP TABLE `plan_versions`;--> statement-breakpoint
DROP TABLE `plans`;
