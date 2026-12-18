-- Preserve aggregate email attempt history while removing recipient addresses
-- from the operational log. Message and run identifiers remain the correlation
-- keys; delivery payloads continue to carry recipients only inside PGMQ.

DROP INDEX IF EXISTS public.idx_email_send_log_recipient;

ALTER TABLE public.email_send_log
  ALTER COLUMN recipient_email DROP NOT NULL;

UPDATE public.email_send_log
SET recipient_email = NULL
WHERE recipient_email IS NOT NULL;

UPDATE public.email_send_log
SET error_message = NULL
WHERE error_message IS NOT NULL;

COMMENT ON COLUMN public.email_send_log.recipient_email IS
  'Deprecated and redacted. Operational correlation uses opaque message identifiers.';

COMMENT ON COLUMN public.email_send_log.error_message IS
  'Safe machine classification only; never store provider text or recipient data.';
