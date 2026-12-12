-- Retention for replay-offer exposure diagnostics (replay_offer_exposures_v1).
-- Proposed default: delete a GM's exposure row 180 days after it was last updated.
-- Bind :now to an ISO-8601 UTC timestamp. Assignments (replay_offers_v1) are not touched here;
-- they remain until the experiment's analysis is published and a separate retention decision is made.
-- Run before any live enrollment is reported, and on a schedule while enrollment is open.
DELETE FROM replay_offer_exposures_v1
WHERE julianday(COALESCE(confirmed_at, opened_at, last_shown_at)) < julianday(:now) - 180
  AND julianday(last_shown_at) < julianday(:now) - 180;
