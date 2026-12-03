-- Extra indexes for the tender search filters. Title, object and deadline
-- indexes already exist from 0001_init.sql.

CREATE INDEX IF NOT EXISTS tenders_authority_trgm
  ON tenders USING gin (contracting_authority_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS tenders_announcement_trgm
  ON tenders USING gin (announcement_number gin_trgm_ops);

CREATE INDEX IF NOT EXISTS tenders_estimated_value_idx
  ON tenders (estimated_value);
