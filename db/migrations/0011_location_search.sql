-- Location search on tenders (district, municipality) and contracts (execution_place).
-- unaccent is STABLE, so the index uses an immutable wrapper.

CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION immutable_unaccent(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT unaccent('unaccent', coalesce(value, ''))
$$;

CREATE INDEX IF NOT EXISTS tenders_district_unaccent_trgm
  ON tenders USING gin (immutable_unaccent(district) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS tenders_municipality_unaccent_trgm
  ON tenders USING gin (immutable_unaccent(municipality) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS contracts_execution_place_unaccent_trgm
  ON contracts USING gin (immutable_unaccent(execution_place) gin_trgm_ops);
