-- Custom order of proposal cards inside each pipeline stage.
-- Existing cards keep the order the list already used: newest update first.

ALTER TABLE proposals
  ADD COLUMN IF NOT EXISTS position integer;

-- Replace the trigger before the backfill so existing updated_at values stay put.
CREATE OR REPLACE FUNCTION set_proposal_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.company_id IS NOT DISTINCT FROM OLD.company_id
     AND NEW.tender_id IS NOT DISTINCT FROM OLD.tender_id
     AND NEW.author_id IS NOT DISTINCT FROM OLD.author_id
     AND NEW.title IS NOT DISTINCT FROM OLD.title
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    NEW.updated_at = OLD.updated_at;
  ELSE
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS proposals_updated ON proposals;
CREATE TRIGGER proposals_updated BEFORE UPDATE ON proposals
  FOR EACH ROW EXECUTE FUNCTION set_proposal_updated_at();

WITH ranked AS (
  SELECT id,
         (ROW_NUMBER() OVER (
            PARTITION BY company_id, status
            ORDER BY updated_at DESC, id
          ) - 1)::integer AS position
    FROM proposals
)
UPDATE proposals
   SET position = ranked.position
  FROM ranked
 WHERE proposals.id = ranked.id
   AND proposals.position IS NULL;

ALTER TABLE proposals
  ALTER COLUMN position SET DEFAULT 0,
  ALTER COLUMN position SET NOT NULL;

CREATE INDEX IF NOT EXISTS proposals_company_status_position_idx
  ON proposals (company_id, status, position);
