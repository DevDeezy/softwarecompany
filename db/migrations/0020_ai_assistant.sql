-- Contextual assistant history and uploaded tender/proposal documents.

CREATE TABLE IF NOT EXISTS assistant_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('tender', 'proposal')),
  scope_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  provider text,
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assistant_messages_scope_idx
  ON assistant_messages (company_id, scope_type, scope_id, created_at);

CREATE TABLE IF NOT EXISTS assistant_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('tender', 'proposal')),
  scope_id text NOT NULL,
  filename text NOT NULL,
  mime_type text NOT NULL,
  file_size integer NOT NULL CHECK (file_size >= 0),
  extracted_text text NOT NULL,
  page_count integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assistant_documents_scope_idx
  ON assistant_documents (company_id, scope_type, scope_id);
