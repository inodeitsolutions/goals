CREATE TABLE `habit_checkins` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`day` date NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `habit_checkins_id` PRIMARY KEY(`id`),
	CONSTRAINT `habit_checkins_uq` UNIQUE(`goal_id`,`day`)
);
--> statement-breakpoint
ALTER TABLE `goals` ADD `weekly_target` tinyint;--> statement-breakpoint
ALTER TABLE `habit_checkins` ADD CONSTRAINT `habit_checkins_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `habit_checkins` ADD CONSTRAINT `habit_checkins_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;