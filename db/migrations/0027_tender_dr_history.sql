-- History of Diário da República retificações and alterações applied to a tender.

CREATE TABLE IF NOT EXISTS tender_dr_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tender_id uuid NOT NULL REFERENCES tenders (id) ON DELETE CASCADE,
  announcement_number text NOT NULL,
  original_announcement text,
  kind text NOT NULL,
  publication_date date,
  dr_url text,
  pdf_url text,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tender_id, announcement_number, kind)
);

CREATE INDEX IF NOT EXISTS tender_dr_history_tender_idx
  ON tender_dr_history (tender_id, created_at DESC);

CREATE INDEX IF NOT EXISTS tenders_announcement_number_idx
  ON tenders (announcement_number);
