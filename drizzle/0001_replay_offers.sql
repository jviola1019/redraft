CREATE TABLE `replay_offers_v1` (
	`owner` text PRIMARY KEY NOT NULL,
	`variant` text NOT NULL,
	`assigned_at` text NOT NULL,
	`first_replay_id` text,
	FOREIGN KEY (`first_replay_id`) REFERENCES `game_runs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "replay_variant" CHECK("replay_offers_v1"."variant" IN ('compact','itemized'))
);
