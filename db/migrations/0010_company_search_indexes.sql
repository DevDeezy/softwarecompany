-- Company lookup over awarded contracts. Buyers live on contracts.authority_nif;
-- winners live in contracts.winner_nifs and contracts.winners ({nif, name}).
-- contract_parties is the indexed expansion. company_directory is the search summary.
-- refresh_company_directory() rebuilds both after a contract sync.

CREATE INDEX IF NOT EXISTS contracts_winner_nifs_gin
  ON contracts USING gin (winner_nifs);

CREATE TABLE IF NOT EXISTS contract_parties (
  contract_id uuid NOT NULL REFERENCES contracts (id) ON DELETE CASCADE,
  nif text NOT NULL,
  name text,
  role text NOT NULL CHECK (role IN ('buyer', 'winner')),
  PRIMARY KEY (contract_id, nif, role)
);

CREATE INDEX IF NOT EXISTS contract_parties_nif_idx ON contract_parties (nif);
CREATE INDEX IF NOT EXISTS contract_parties_nif_role_idx ON contract_parties (nif, role);

CREATE TABLE IF NOT EXISTS company_directory (
  nif text PRIMARY KEY,
  name text NOT NULL,
  buyer_contracts integer NOT NULL DEFAULT 0,
  winner_contracts integer NOT NULL DEFAULT 0,
  contract_count integer NOT NULL DEFAULT 0,
  total_value numeric(18, 2) NOT NULL DEFAULT 0,
  latest_date date
);

CREATE INDEX IF NOT EXISTS company_directory_name_trgm
  ON company_directory USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS company_directory_count_idx
  ON company_directory (contract_count DESC);

CREATE OR REPLACE FUNCTION refresh_company_directory()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  TRUNCATE contract_parties;
  INSERT INTO contract_parties (contract_id, nif, name, role)
  SELECT DISTINCT ON (contract_id, nif, role) contract_id, nif, name, role
    FROM (
      SELECT c.id AS contract_id,
             regexp_replace(c.authority_nif, '\D', '', 'g') AS nif,
             nullif(btrim(c.authority_name), '') AS name,
             'buyer'::text AS role
        FROM contracts c
       WHERE c.authority_nif IS NOT NULL
      UNION ALL
      SELECT c.id,
             regexp_replace(coalesce(elem->>'nif', ''), '\D', '', 'g'),
             nullif(btrim(elem->>'name'), ''),
             'winner'
        FROM contracts c
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(c.winners) = 'array' THEN c.winners ELSE '[]'::jsonb END
        ) AS elem
      UNION ALL
      SELECT c.id,
             regexp_replace(winner_nif, '\D', '', 'g'),
             NULL,
             'winner'
        FROM contracts c
        CROSS JOIN LATERAL unnest(c.winner_nifs) AS winner_nif
    ) parties
   WHERE length(nif) BETWEEN 5 AND 15
   ORDER BY contract_id, nif, role, name NULLS LAST;

  TRUNCATE company_directory;
  INSERT INTO company_directory (
    nif, name, buyer_contracts, winner_contracts, contract_count, total_value, latest_date
  )
  SELECT stats.nif,
         coalesce(names.name, stats.nif),
         stats.buyer_contracts,
         stats.winner_contracts,
         stats.contract_count,
         coalesce(money.total_value, 0),
         money.latest_date
    FROM (
      SELECT nif,
             count(*) FILTER (WHERE role = 'buyer')::int AS buyer_contracts,
             count(*) FILTER (WHERE role = 'winner')::int AS winner_contracts,
             count(DISTINCT contract_id)::int AS contract_count
        FROM contract_parties
       GROUP BY nif
    ) stats
    LEFT JOIN (
      SELECT nif, name
        FROM (
          SELECT nif, name, row_number() OVER (PARTITION BY nif ORDER BY count(*) DESC, length(name) DESC) AS rank
            FROM contract_parties
           WHERE name IS NOT NULL
           GROUP BY nif, name
        ) ranked
       WHERE rank = 1
    ) names ON names.nif = stats.nif
    LEFT JOIN (
      SELECT nif,
             coalesce(sum(price), 0) AS total_value,
             max(day) AS latest_date
        FROM (
          SELECT DISTINCT p.nif, c.id, c.price, coalesce(c.publication_date, c.signing_date) AS day
            FROM contract_parties p
            JOIN contracts c ON c.id = p.contract_id
        ) once
       GROUP BY nif
    ) money ON money.nif = stats.nif;
END;
$$;

SELECT refresh_company_directory();
