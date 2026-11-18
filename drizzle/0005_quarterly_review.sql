CREATE TABLE `quarterly_review_items` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`review_id` char(26) NOT NULL,
	`goal_id` char(26) NOT NULL,
	`snapshot` text NOT NULL,
	`intention` text,
	CONSTRAINT `quarterly_review_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `qreview_items_uq` UNIQUE(`review_id`,`goal_id`)
);
--> statement-breakpoint
CREATE TABLE `quarterly_reviews` (
	`id` char(26) NOT NULL,
	`user_id` char(26) NOT NULL,
	`quarter_start` date NOT NULL,
	`completed_at` datetime(3),
	`notes` text,
	CONSTRAINT `quarterly_reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `qreviews_user_quarter_uq` UNIQUE(`user_id`,`quarter_start`)
);
--> statement-breakpoint
ALTER TABLE `quarterly_review_items` ADD CONSTRAINT `quarterly_review_items_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `quarterly_review_items` ADD CONSTRAINT `quarterly_review_items_review_id_quarterly_reviews_id_fk` FOREIGN KEY (`review_id`) REFERENCES `quarterly_reviews`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `quarterly_review_items` ADD CONSTRAINT `quarterly_review_items_goal_id_goals_id_fk` FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `quarterly_reviews` ADD CONSTRAINT `quarterly_reviews_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;