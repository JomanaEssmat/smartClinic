-- Risk model v2 (trained, calibrated probabilities) uses new default bands:
-- high = riskiest ~10% of appointments (>= 34%), medium = next ~20% (>= 30%).
-- Only clinics still on the v1 defaults are moved; thresholds an admin chose are kept.
UPDATE "settings"
SET "value" = '{"medium": 30, "high": 34}'::jsonb
WHERE "key" = 'thresholds' AND "value" = '{"medium": 40, "high": 65}'::jsonb;
