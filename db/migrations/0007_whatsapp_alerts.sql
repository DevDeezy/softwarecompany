-- Per-account WhatsApp alerts. The existing company demo rules stay in
-- alert_rules; account_id is null for those rows.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS whatsapp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_phone text;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_whatsapp_phone_e164;
ALTER TABLE users
  ADD CONSTRAINT users_whatsapp_phone_e164
  CHECK (whatsapp_phone IS NULL OR whatsapp_phone ~ '^\+[1-9][0-9]{7,14}$');

ALTER TABLE alert_rules
  ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES users (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS keywords text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cpv_prefixes text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS max_value numeric(16, 2),
  ADD COLUMN IF NOT EXISTS notify_whatsapp boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS alert_rules_account_idx ON alert_rules (account_id);

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES alert_rules (id) ON DELETE CASCADE,
  tender_id uuid NOT NULL REFERENCES tenders (id) ON DELETE CASCADE,
  channel text NOT NULL,
  status text NOT NULL,
  error text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rule_id, tender_id, channel)
);

CREATE INDEX IF NOT EXISTS alert_deliveries_rule_idx ON alert_deliveries (rule_id);
