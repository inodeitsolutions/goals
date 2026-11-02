CREATE TABLE `external_containers` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`integration_id` char(26) NOT NULL,
	`external_id` varchar(191) NOT NULL,
	`kind` varchar(32) NOT NULL,
	`name` varchar(255) NOT NULL,
	`parent_external_id` varchar(191),
	CONSTRAINT `external_containers_id` PRIMARY KEY(`id`),
	CONSTRAINT `containers_uq` UNIQUE(`integration_id`,`kind`,`external_id`)
);
--> statement-breakpoint
CREATE TABLE `external_refs` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`integration_id` char(26) NOT NULL,
	`entity_type` varchar(32) NOT NULL,
	`external_id` varchar(191) NOT NULL,
	`internal_id` char(26) NOT NULL,
	`external_version` varchar(191),
	CONSTRAINT `external_refs_id` PRIMARY KEY(`id`),
	CONSTRAINT `external_refs_uq` UNIQUE(`integration_id`,`entity_type`,`external_id`)
);
--> statement-breakpoint
CREATE TABLE `goal_metrics` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`metric_id` char(26) NOT NULL,
	`start_value` decimal(14,4) NOT NULL,
	`target_value` decimal(14,4) NOT NULL,
	`direction` varchar(4) NOT NULL,
	`target_date` date,
	CONSTRAINT `goal_metrics_id` PRIMARY KEY(`id`),
	CONSTRAINT `goal_metrics_uq` UNIQUE(`goal_id`,`metric_id`)
);
--> statement-breakpoint
CREATE TABLE `goal_notes` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`body` text NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `goal_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `goal_phases` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`title` varchar(255) NOT NULL,
	`start_date` date,
	`due_date` date NOT NULL,
	`completed_at` datetime(3),
	`sort_order` int NOT NULL DEFAULT 0,
	CONSTRAINT `goal_phases_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `goal_task_links` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`phase_id` char(26),
	`task_id` char(26) NOT NULL,
	`via_rule_id` char(26),
	CONSTRAINT `goal_task_links_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`type` varchar(16) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'active',
	`title` varchar(255) NOT NULL,
	`description` text,
	`why` text,
	`start_date` date,
	`target_date` date,
	`inactivity_days` int NOT NULL DEFAULT 7,
	`completed_at` datetime(3),
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `goals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `integrations` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`provider_id` varchar(64) NOT NULL,
	`label` varchar(255) NOT NULL,
	`auth_type` varchar(16) NOT NULL,
	`config` text NOT NULL,
	`credentials_enc` text,
	`enabled` boolean NOT NULL DEFAULT true,
	`sync_interval_min` int NOT NULL DEFAULT 15,
	`sync_cursor` text,
	`next_sync_at` datetime(3),
	`lease_until` datetime(3),
	`failure_count` int NOT NULL DEFAULT 0,
	`last_sync_at` datetime(3),
	`last_error` text,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `integrations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `link_rules` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`phase_id` char(26),
	`integration_id` char(26) NOT NULL,
	`rule_type` varchar(64) NOT NULL,
	`params` text NOT NULL,
	CONSTRAINT `link_rules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `metric_entries` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`metric_id` char(26) NOT NULL,
	`integration_id` char(26) NOT NULL,
	`measured_at` datetime(3) NOT NULL,
	`value` decimal(14,4) NOT NULL,
	`note` text,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `metric_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `entries_dedupe_uq` UNIQUE(`metric_id`,`measured_at`,`integration_id`)
);
--> statement-breakpoint
CREATE TABLE `metric_groups` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`catalog_group` varchar(32),
	`name` varchar(255) NOT NULL,
	CONSTRAINT `metric_groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `metrics` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`catalog_key` varchar(64),
	`name` varchar(255) NOT NULL,
	`unit` varchar(32) NOT NULL DEFAULT '',
	`decimals` tinyint NOT NULL DEFAULT 1,
	`kind` varchar(16) NOT NULL DEFAULT 'point',
	`group_id` char(26),
	`is_sensitive` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `metrics_id` PRIMARY KEY(`id`),
	CONSTRAINT `metrics_user_catalog_uq` UNIQUE(`user_id`,`catalog_key`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` varchar(64) NOT NULL,
	`user_id` char(26) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sync_runs` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`integration_id` char(26) NOT NULL,
	`started_at` datetime(3) NOT NULL,
	`finished_at` datetime(3),
	`status` varchar(16) NOT NULL,
	`stats` text,
	`error` text,
	CONSTRAINT `sync_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`integration_id` char(26) NOT NULL,
	`title` varchar(1024) NOT NULL,
	`description` text,
	`status` varchar(16) NOT NULL DEFAULT 'open',
	`due_date` date,
	`priority` tinyint NOT NULL DEFAULT 1,
	`container_ids` text NOT NULL,
	`tags` text NOT NULL,
	`url` varchar(1024),
	`completed_at` datetime(3),
	`deleted_at` datetime(3),
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` char(26) NOT NULL,
	`email` varchar(255) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`locale` varchar(10) NOT NULL DEFAULT 'sr-latn',
	`timezone` varchar(64) NOT NULL DEFAULT 'Europe/Belgrade',
	`week_start` tinyint NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `weekly_review_items` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`review_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`snapshot` text NOT NULL,
	`focus` text,
	CONSTRAINT `weekly_review_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `weekly_reviews` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`week_start` date NOT NULL,
	`completed_at` datetime(3),
	`notes` text,
	CONSTRAINT `weekly_reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `reviews_user_week_uq` UNIQUE(`user_id`,`week_start`)
);
--> statement-breakpoint
ALTER TABLE `external_containers` ADD CONSTRAINT `external_containers_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `external_containers` ADD CONSTRAINT `external_containers_integration_id_integrations_id_fk` FOREIGN KEY (`integration_id`) REFERENCES `integrations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `external_refs` ADD CONSTRAINT `external_refs_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `external_refs` ADD CONSTRAINT `external_refs_integration_id_integrations_id_fk` FOREIGN KEY (`integration_id`) REFERENCES `integrations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_metrics` ADD CONSTRAINT `goal_metrics_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_metrics` ADD CONSTRAINT `goal_metrics_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_metrics` ADD CONSTRAINT `goal_metrics_metric_id_metrics_id_fk` FOREIGN KEY (`metric_id`) REFERENCES `metrics`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_notes` ADD CONSTRAINT `goal_notes_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_notes` ADD CONSTRAINT `goal_notes_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_phases` ADD CONSTRAINT `goal_phases_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_phases` ADD CONSTRAINT `goal_phases_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_task_links` ADD CONSTRAINT `goal_task_links_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_task_links` ADD CONSTRAINT `goal_task_links_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_task_links` ADD CONSTRAINT `goal_task_links_phase_id_goal_phases_id_fk` FOREIGN KEY (`phase_id`) REFERENCES `goal_phases`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goal_task_links` ADD CONSTRAINT `goal_task_links_task_id_tasks_id_fk` FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `goals` ADD CONSTRAINT `goals_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `integrations` ADD CONSTRAINT `integrations_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `link_rules` ADD CONSTRAINT `link_rules_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `link_rules` ADD CONSTRAINT `link_rules_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `link_rules` ADD CONSTRAINT `link_rules_phase_id_goal_phases_id_fk` FOREIGN KEY (`phase_id`) REFERENCES `goal_phases`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `link_rules` ADD CONSTRAINT `link_rules_integration_id_integrations_id_fk` FOREIGN KEY (`integration_id`) REFERENCES `integrations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `metric_entries` ADD CONSTRAINT `metric_entries_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `metric_entries` ADD CONSTRAINT `metric_entries_metric_id_metrics_id_fk` FOREIGN KEY (`metric_id`) REFERENCES `metrics`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `metric_entries` ADD CONSTRAINT `metric_entries_integration_id_integrations_id_fk` FOREIGN KEY (`integration_id`) REFERENCES `integrations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `metric_groups` ADD CONSTRAINT `metric_groups_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `metrics` ADD CONSTRAINT `metrics_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `metrics` ADD CONSTRAINT `metrics_group_id_metric_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `metric_groups`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sync_runs` ADD CONSTRAINT `sync_runs_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sync_runs` ADD CONSTRAINT `sync_runs_integration_id_integrations_id_fk` FOREIGN KEY (`integration_id`) REFERENCES `integrations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_integration_id_integrations_id_fk` FOREIGN KEY (`integration_id`) REFERENCES `integrations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `weekly_review_items` ADD CONSTRAINT `weekly_review_items_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `weekly_review_items` ADD CONSTRAINT `weekly_review_items_review_id_weekly_reviews_id_fk` FOREIGN KEY (`review_id`) REFERENCES `weekly_reviews`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `weekly_review_items` ADD CONSTRAINT `weekly_review_items_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `weekly_reviews` ADD CONSTRAINT `weekly_reviews_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `notes_goal_idx` ON `goal_notes` (`goal_id`);--> statement-breakpoint
CREATE INDEX `phases_goal_idx` ON `goal_phases` (`goal_id`);--> statement-breakpoint
CREATE INDEX `gtl_goal_idx` ON `goal_task_links` (`goal_id`);--> statement-breakpoint
CREATE INDEX `gtl_task_idx` ON `goal_task_links` (`task_id`);--> statement-breakpoint
CREATE INDEX `goals_user_status_idx` ON `goals` (`user_id`,`status`);--> statement-breakpoint
CREATE INDEX `integrations_user_idx` ON `integrations` (`user_id`);--> statement-breakpoint
CREATE INDEX `integrations_due_idx` ON `integrations` (`next_sync_at`);--> statement-breakpoint
CREATE INDEX `link_rules_goal_idx` ON `link_rules` (`goal_id`);--> statement-breakpoint
CREATE INDEX `entries_metric_time_idx` ON `metric_entries` (`metric_id`,`measured_at`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sync_runs_integration_idx` ON `sync_runs` (`integration_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `tasks_user_status_idx` ON `tasks` (`user_id`,`status`);--> statement-breakpoint
CREATE INDEX `review_items_review_idx` ON `weekly_review_items` (`review_id`);