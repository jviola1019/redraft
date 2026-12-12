CREATE TRIGGER request_receipts_owner_insert
BEFORE INSERT ON request_receipts
WHEN NEW.game_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.game_id AND g.owner=NEW.owner AND 1
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER request_receipts_owner_update
BEFORE UPDATE ON request_receipts
WHEN NEW.game_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.game_id AND g.owner=NEW.owner AND 1
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER daily_attempts_owner_insert
BEFORE INSERT ON daily_attempts
WHEN NEW.game_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.game_id AND g.owner=NEW.owner AND g.mode='daily' AND g.challenge_date=NEW.date
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER daily_attempts_owner_update
BEFORE UPDATE ON daily_attempts
WHEN NEW.game_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.game_id AND g.owner=NEW.owner AND g.mode='daily' AND g.challenge_date=NEW.date
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER daily_leaderboard_entries_owner_insert
BEFORE INSERT ON daily_leaderboard_entries
WHEN NEW.game_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.game_id AND g.owner=NEW.owner AND g.mode='daily' AND g.challenge_date=NEW.date
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER daily_leaderboard_entries_owner_update
BEFORE UPDATE ON daily_leaderboard_entries
WHEN NEW.game_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.game_id AND g.owner=NEW.owner AND g.mode='daily' AND g.challenge_date=NEW.date
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER replay_offers_v1_owner_insert
BEFORE INSERT ON replay_offers_v1
WHEN NEW.first_replay_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.first_replay_id AND g.owner=NEW.owner AND g.mode='historical'
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER replay_offers_v1_owner_update
BEFORE UPDATE ON replay_offers_v1
WHEN NEW.first_replay_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM game_runs g WHERE g.id=NEW.first_replay_id AND g.owner=NEW.owner AND g.mode='historical'
)
BEGIN
  SELECT RAISE(ABORT, 'Run ownership or mode mismatch');
END;
--> statement-breakpoint
CREATE TRIGGER game_runs_fixed_identity
BEFORE UPDATE OF owner, mode, challenge_date ON game_runs
WHEN NEW.owner IS NOT OLD.owner OR NEW.mode IS NOT OLD.mode OR NEW.challenge_date IS NOT OLD.challenge_date
BEGIN
  SELECT RAISE(ABORT, 'Run ownership and challenge are immutable');
END;
