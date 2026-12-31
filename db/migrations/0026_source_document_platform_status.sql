-- Procedure-piece links can point at a procurement platform page instead of a file.
-- Those rows stay visible with a neutral status instead of a download error.

ALTER TABLE source_documents
  DROP CONSTRAINT IF EXISTS source_documents_download_status_check;

ALTER TABLE source_documents
  ADD CONSTRAINT source_documents_download_status_check
  CHECK (download_status IN ('pending', 'downloaded', 'failed', 'requires_login', 'external_platform'));
