-- dados.gov announcements do not fill tenders.district or tenders.municipality.
-- Location search also reads the stored authority name, title and object.
-- These indexes keep the unaccent match from scanning every tender.

CREATE INDEX IF NOT EXISTS tenders_authority_unaccent_trgm
  ON tenders USING gin (immutable_unaccent(contracting_authority_name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS tenders_title_unaccent_trgm
  ON tenders USING gin (immutable_unaccent(title) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS tenders_object_unaccent_trgm
  ON tenders USING gin (immutable_unaccent(object) gin_trgm_ops);
