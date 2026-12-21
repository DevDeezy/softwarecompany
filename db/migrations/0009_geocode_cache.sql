-- One row per geocode query so Nominatim is asked at most once.
-- A row with null coordinates is a remembered miss.

CREATE TABLE IF NOT EXISTS geocode_cache (
  query_key text PRIMARY KEY,
  lat double precision,
  lon double precision,
  label text,
  precision text,
  created_at timestamptz NOT NULL DEFAULT now()
);
