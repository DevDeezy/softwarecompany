-- Proposal notes and the guided fill interview for one document at a time.

CREATE TABLE IF NOT EXISTS proposal_notes (
  proposal_id uuid PRIMARY KEY REFERENCES proposals (id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '',
  document_notes jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proposal_fill_sessions (
  proposal_id uuid NOT NULL REFERENCES proposals (id) ON DELETE CASCADE,
  document_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('asking', 'stopped', 'done')),
  question text,
  suggestions jsonb NOT NULL DEFAULT '[]'::jsonb,
  filled jsonb NOT NULL DEFAULT '[]'::jsonb,
  open_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proposal_id, document_id)
);
