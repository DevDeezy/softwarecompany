-- Real accounts. Passwordless persona rows stay in the table but cannot
-- sign in: the API requires password_hash.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

-- Drop the sample anúncios and the rows that point at them.
DELETE FROM proposal_documents
 WHERE proposal_id IN (
   SELECT p.id
     FROM proposals p
     JOIN tenders t ON t.id = p.tender_id
    WHERE t.source = 'mock'
 );

DELETE FROM proposal_versions
 WHERE proposal_id IN (
   SELECT p.id
     FROM proposals p
     JOIN tenders t ON t.id = p.tender_id
    WHERE t.source = 'mock'
 );

DELETE FROM proposals
 WHERE tender_id IN (SELECT id FROM tenders WHERE source = 'mock');

DELETE FROM alerts
 WHERE tender_id IN (SELECT id FROM tenders WHERE source = 'mock');

DELETE FROM tenders WHERE source = 'mock';
