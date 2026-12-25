-- Companies and contracting authorities a signed-in user follows.

CREATE TABLE IF NOT EXISTS followed_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  nif text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, nif)
);

CREATE INDEX IF NOT EXISTS followed_entities_user_idx ON followed_entities (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS followed_entities_nif_idx ON followed_entities (nif);

CREATE TABLE IF NOT EXISTS follow_deliveries (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  nif text NOT NULL,
  record_kind text NOT NULL CHECK (record_kind IN ('tender', 'contract')),
  record_id uuid NOT NULL,
  channel text NOT NULL,
  status text NOT NULL,
  error text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, nif, record_kind, record_id, channel)
);
