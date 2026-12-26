-- Per-company email alert settings and deduplicated delivery history.

CREATE TABLE IF NOT EXISTS company_email_alert_settings (
  company_id uuid PRIMARY KEY REFERENCES companies (id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  recipient_email text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alert_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  alert_key text NOT NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'failed')),
  error_message text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, alert_key)
);

CREATE INDEX IF NOT EXISTS alert_email_deliveries_company_idx
  ON alert_email_deliveries (company_id, sent_at DESC);
