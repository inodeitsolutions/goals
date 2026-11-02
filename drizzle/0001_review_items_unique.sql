-- The unique index must exist before the old one is dropped: the review_id foreign key needs an index.
ALTER TABLE `weekly_review_items` ADD CONSTRAINT `review_items_uq` UNIQUE(`review_id`,`goal_id`);--> statement-breakpoint
DROP INDEX `review_items_review_idx` ON `weekly_review_items`;
