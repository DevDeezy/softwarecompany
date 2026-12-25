-- Concursos filters saved on a personal alert rule.

ALTER TABLE alert_rules
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contract_type text,
  ADD COLUMN IF NOT EXISTS procedure text,
  ADD COLUMN IF NOT EXISTS tender_status text,
  ADD COLUMN IF NOT EXISTS deadline_to date,
  ADD COLUMN IF NOT EXISTS alvara_category text;

ALTER TABLE alert_rules DROP CONSTRAINT IF EXISTS alert_rules_tender_status_check;
ALTER TABLE alert_rules
  ADD CONSTRAINT alert_rules_tender_status_check
  CHECK (tender_status IS NULL OR tender_status IN ('open', 'closed', 'all'));
