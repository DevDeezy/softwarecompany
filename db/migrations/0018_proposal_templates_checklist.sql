-- Reusable proposal templates and a per-proposal readiness checklist.

CREATE TABLE IF NOT EXISTS proposal_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  author_id uuid REFERENCES users (id) ON DELETE SET NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('section', 'proposal')),
  sections jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS proposal_templates_company_idx
  ON proposal_templates (company_id, updated_at DESC);

ALTER TABLE proposals
  ADD COLUMN IF NOT EXISTS checklist jsonb;

COMMENT ON TABLE proposal_documents IS 'Cofre documents attached to a proposal as annexes.';
