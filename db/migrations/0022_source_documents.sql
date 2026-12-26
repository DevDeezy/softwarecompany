-- Documents published with a tender or contract, downloaded from the source.

CREATE TABLE IF NOT EXISTS source_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type text NOT NULL CHECK (scope_type IN ('tender', 'contract')),
  scope_id text NOT NULL,
  source_url text NOT NULL,
  filename text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  doc_kind text NOT NULL DEFAULT 'documento',
  storage_path text,
  file_size integer,
  extracted_text text,
  page_count integer,
  download_status text NOT NULL DEFAULT 'pending'
    CHECK (download_status IN ('pending', 'downloaded', 'failed')),
  download_error text,
  downloaded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope_type, scope_id, source_url)
);

CREATE INDEX IF NOT EXISTS source_documents_scope_idx
  ON source_documents (scope_type, scope_id);
