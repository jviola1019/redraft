-- Bind :cutoff to an ISO-8601 UTC observation cutoff. One GM per denominator.
-- A start is credited to the first subsequent historical run within seven days.
WITH arms(variant) AS (VALUES ('compact'), ('itemized')),
mature AS (
  SELECT offer.owner, offer.variant, offer.assigned_at, run.created_at AS started_at
  FROM replay_offers_v1 AS offer
  LEFT JOIN game_runs AS run ON run.id=offer.first_replay_id
    AND run.owner=offer.owner AND run.mode='historical'
  WHERE julianday(offer.assigned_at) <= julianday(:cutoff)-7
)
SELECT arms.variant, COUNT(mature.owner) AS assigned,
       SUM(CASE WHEN julianday(started_at)>=julianday(assigned_at)
                     AND julianday(started_at)<julianday(assigned_at)+7
                THEN 1 ELSE 0 END) AS started_in_seven_days
FROM arms LEFT JOIN mature ON mature.variant=arms.variant
GROUP BY arms.variant ORDER BY arms.variant;
