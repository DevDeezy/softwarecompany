-- Closed proposals can be marked ganha or perdida after submission.

ALTER TABLE proposals DROP CONSTRAINT IF EXISTS proposals_status_check;
ALTER TABLE proposals
  ADD CONSTRAINT proposals_status_check
  CHECK (status IN ('rascunho', 'em-revisao', 'submetida', 'ganha', 'perdida'));
