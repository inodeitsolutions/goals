CREATE TABLE `day_counters` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`title` varchar(120) NOT NULL,
	`start_date` date NOT NULL,
	`best_days` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `day_counters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `weather_place` varchar(120);--> statement-breakpoint
ALTER TABLE `users` ADD `weather_lat` decimal(6,2);--> statement-breakpoint
ALTER TABLE `users` ADD `weather_lon` decimal(6,2);--> statement-breakpoint
ALTER TABLE `day_counters` ADD CONSTRAINT `day_counters_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `day_counters_user_idx` ON `day_counters` (`user_id`);