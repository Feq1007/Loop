ALTER TABLE `tasks` ADD `closure_type` text DEFAULT 'check' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_tasks_deleted` ON `tasks` (`deleted_at`);--> statement-breakpoint
CREATE INDEX `idx_tasks_status` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `idx_tasks_updated_at` ON `tasks` (`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_runs_idem_key` ON `agent_runs` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_proposals_operation` ON `proposals` (`operation`);
--> statement-breakpoint
UPDATE `tasks`
SET `closure_type` = CASE
  WHEN json_valid(`meta_json`) AND json_extract(`meta_json`, '$.closureType') IN ('check','file','link','note')
    THEN json_extract(`meta_json`, '$.closureType')
  ELSE COALESCE((
    SELECT CASE WHEN `kind` IN ('check','file','link','note') THEN `kind` ELSE 'check' END
    FROM `acceptance_criteria`
    WHERE `acceptance_criteria`.`task_id` = `tasks`.`id`
    ORDER BY `created_at`
    LIMIT 1
  ), 'check')
END;