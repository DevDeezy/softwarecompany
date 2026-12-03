-- Awarded contracts (contratos) from the IMPIC open-data files and, when it
-- answers, the base.gov.pt search. Separate from tenders (anúncios).

CREATE TABLE contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  external_id text NOT NULL,
  object text,
  procedure_type text,
  contract_types text[] NOT NULL DEFAULT '{}',
  cpv_codes text[] NOT NULL DEFAULT '{}',
  cpv_labels text[] NOT NULL DEFAULT '{}',
  authority_name text,
  authority_nif text,
  winner_names text,
  winner_nifs text[] NOT NULL DEFAULT '{}',
  winners jsonb NOT NULL DEFAULT '[]',
  price numeric(16, 2),
  base_price numeric(16, 2),
  signing_date date,
  publication_date date,
  execution_days integer,
  execution_place text,
  announcement_number text,
  source_url text,
  content_hash text,
  raw jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (external_id)
);

CREATE INDEX contracts_object_trgm ON contracts USING gin (object gin_trgm_ops);
CREATE INDEX contracts_authority_trgm ON contracts USING gin (authority_name gin_trgm_ops);
CREATE INDEX contracts_winners_trgm ON contracts USING gin (winner_names gin_trgm_ops);
CREATE INDEX contracts_publication_idx ON contracts (publication_date DESC);
CREATE INDEX contracts_signing_idx ON contracts (signing_date);
CREATE INDEX contracts_price_idx ON contracts (price);
CREATE INDEX contracts_announcement_idx ON contracts (announcement_number);
CREATE INDEX contracts_authority_nif_idx ON contracts (authority_nif);

CREATE TABLE contract_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text NOT NULL,
  content_hash text NOT NULL,
  payload jsonb NOT NULL,
  source text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  run_id uuid REFERENCES job_runs (id) ON DELETE SET NULL,
  UNIQUE (external_id, content_hash)
);

CREATE INDEX contract_snapshots_payload_gin
  ON contract_snapshots USING gin (payload jsonb_path_ops);

INSERT INTO sync_state (source, cursor, last_status)
VALUES
  ('contratos-dados-gov', '{}', 'idle'),
  ('contratos-base', '{}', 'idle')
ON CONFLICT (source) DO NOTHING;

CREATE OR REPLACE VIEW contract_announcement_links AS
SELECT c.id AS contract_id,
       c.external_id,
       c.announcement_number,
       t.id AS tender_id
  FROM contracts c
  LEFT JOIN tenders t
    ON c.announcement_number IS NOT NULL
   AND c.announcement_number <> ''
   AND t.announcement_number = c.announcement_number;
