DROP TABLE IF EXISTS `approvals`;--> statement-breakpoint
ALTER TABLE `proposals` ADD `user_decision_json` text;