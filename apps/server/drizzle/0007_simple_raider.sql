ALTER TABLE `ai_sessions` ADD `title` text;--> statement-breakpoint
ALTER TABLE `ai_sessions` ADD `topic_group` text;--> statement-breakpoint
ALTER TABLE `ai_sessions` ADD `pinned` integer DEFAULT false NOT NULL;