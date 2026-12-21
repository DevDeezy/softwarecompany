-- Read state for computed alerts, and public dossier links.

CREATE TABLE IF NOT EXISTS alert_reads (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  alert_key text NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, alert_key)
);

CREATE TABLE IF NOT EXISTS share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE subcontractor_documents
  ADD COLUMN IF NOT EXISTS requested_at timestamptz;
