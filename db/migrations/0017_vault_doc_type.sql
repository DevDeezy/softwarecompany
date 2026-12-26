-- Cofre document types used for expiry status and proposal annexes.
-- Existing rows keep their group and receive a type derived from that group.

ALTER TABLE vault_documents
  ADD COLUMN IF NOT EXISTS doc_type text;

UPDATE vault_documents
   SET doc_type = CASE doc_group
     WHEN 'alvara' THEN 'alvara-impic'
     WHEN 'seguros' THEN 'seguro'
     WHEN 'fiscal' THEN 'financas'
     WHEN 'seguranca' THEN 'registo-criminal'
     ELSE 'outro'
   END
 WHERE doc_type IS NULL;

ALTER TABLE vault_documents
  ALTER COLUMN doc_type SET DEFAULT 'outro';

ALTER TABLE vault_documents
  ALTER COLUMN doc_type SET NOT NULL;

ALTER TABLE vault_documents
  DROP CONSTRAINT IF EXISTS vault_documents_doc_type_check;

ALTER TABLE vault_documents
  ADD CONSTRAINT vault_documents_doc_type_check
  CHECK (doc_type IN ('financas', 'seguranca-social', 'registo-criminal', 'alvara-impic', 'seguro', 'outro'));

CREATE INDEX IF NOT EXISTS vault_documents_expiry_idx
  ON vault_documents (company_id, expires_at)
  WHERE indefinite = false AND expires_at IS NOT NULL;
