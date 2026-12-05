ALTER TABLE `sessions` ADD COLUMN `chuong_player_id` integer;
--> statement-breakpoint
ALTER TABLE `hands` ADD COLUMN `chuong_id` integer;
--> statement-breakpoint
ALTER TABLE `hands` ADD COLUMN `bet` integer;
--> statement-breakpoint
ALTER TABLE `hands` ADD COLUMN `steal_bet` integer;
--> statement-breakpoint
ALTER TABLE `hands` ADD COLUMN `results_json` text DEFAULT '{}' NOT NULL;

