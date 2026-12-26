-- Allow the contextual assistant to store contract chat history and uploads.

ALTER TABLE assistant_messages
  DROP CONSTRAINT IF EXISTS assistant_messages_scope_type_check;

ALTER TABLE assistant_messages
  ADD CONSTRAINT assistant_messages_scope_type_check
  CHECK (scope_type IN ('tender', 'proposal', 'contract'));

ALTER TABLE assistant_documents
  DROP CONSTRAINT IF EXISTS assistant_documents_scope_type_check;

ALTER TABLE assistant_documents
  ADD CONSTRAINT assistant_documents_scope_type_check
  CHECK (scope_type IN ('tender', 'proposal', 'contract'));
