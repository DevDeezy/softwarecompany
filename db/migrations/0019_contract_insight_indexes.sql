-- Authority lookups for tender insights. CPV prefix search already has contracts_cpv_stem_trgm.

CREATE INDEX IF NOT EXISTS contracts_authority_nif_signing_idx
  ON contracts (authority_nif, signing_date DESC);

CREATE INDEX IF NOT EXISTS contracts_authority_name_lower_idx
  ON contracts (lower(authority_name));
