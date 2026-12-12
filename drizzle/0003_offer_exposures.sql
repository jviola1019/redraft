CREATE TABLE `replay_offer_exposures_v1` (
	`owner` text PRIMARY KEY NOT NULL,
	`first_shown_at` text NOT NULL,
	`last_shown_at` text NOT NULL,
	`shown_count` integer DEFAULT 1 NOT NULL,
	`opened_at` text,
	`confirmed_at` text,
	FOREIGN KEY (`owner`) REFERENCES `replay_offers_v1`(`owner`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "exposure_count" CHECK("replay_offer_exposures_v1"."shown_count" >= 1)
);
--> statement-breakpoint
CREATE TRIGGER replay_offer_exposures_v1_assignment_insert
BEFORE INSERT ON replay_offer_exposures_v1
WHEN NOT EXISTS (SELECT 1 FROM replay_offers_v1 o WHERE o.owner=NEW.owner)
BEGIN
  SELECT RAISE(ABORT, 'Exposure requires the owner''s own assignment');
END;
--> statement-breakpoint
CREATE TRIGGER replay_offer_exposures_v1_fixed_owner
BEFORE UPDATE OF owner ON replay_offer_exposures_v1
WHEN NEW.owner <> OLD.owner
BEGIN
  SELECT RAISE(ABORT, 'Exposure owner is immutable');
END;
