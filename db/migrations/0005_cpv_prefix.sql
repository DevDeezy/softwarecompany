-- Prefix search on the CPV code, ignoring the check digit after the hyphen.
-- `|45233140|45000000` matches the prefix 45 and does not match 145.

CREATE OR REPLACE FUNCTION cpv_stem_text(codes text[])
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT coalesce(string_agg('|' || split_part(code, '-', 1), '' ORDER BY code), '')
    FROM unnest(coalesce(codes, '{}'::text[])) AS code
   WHERE code IS NOT NULL AND btrim(code) <> ''
$$;

CREATE INDEX IF NOT EXISTS tenders_cpv_stem_trgm
  ON tenders USING gin (cpv_stem_text(cpv_codes) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS contracts_cpv_gin
  ON contracts USING gin (cpv_codes);

CREATE INDEX IF NOT EXISTS contracts_cpv_stem_trgm
  ON contracts USING gin (cpv_stem_text(cpv_codes) gin_trgm_ops);
