-- Store structured assistant actions, such as proposal creation, beside the chat text.

ALTER TABLE assistant_messages
  ADD COLUMN IF NOT EXISTS metadata jsonb;
