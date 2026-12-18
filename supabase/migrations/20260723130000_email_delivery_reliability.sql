-- Reproduce the production on-demand email dispatcher and make queue outcomes
-- transactional. The recipient redaction migration must run before this one.

ALTER TABLE public.email_send_log
  DROP CONSTRAINT IF EXISTS email_send_log_status_check;
ALTER TABLE public.email_send_log
  ADD CONSTRAINT email_send_log_status_check
  CHECK (
    status IN (
      'pending',
      'sent',
      'suppressed',
      'failed',
      'rate_limited',
      'bounced',
      'complained',
      'dlq'
    )
  );

CREATE OR REPLACE FUNCTION public.record_email_accepted_and_delete(
  queue_name TEXT,
  queue_message_id BIGINT,
  message_reference TEXT,
  template_name TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted BOOLEAN;
BEGIN
  IF queue_name NOT IN ('auth_emails', 'transactional_emails')
     OR message_reference IS NULL
     OR btrim(message_reference) = '' THEN
    RAISE EXCEPTION 'invalid email queue operation';
  END IF;

  -- "sent" retains its historical meaning: accepted by the provider.
  INSERT INTO public.email_send_log (
    message_id,
    template_name,
    recipient_email,
    status
  )
  VALUES (
    message_reference,
    CASE
      WHEN template_name IN ('auth_emails', 'transactional_emails')
        THEN template_name
      ELSE queue_name
    END,
    NULL,
    'sent'
  )
  ON CONFLICT DO NOTHING;

  SELECT pgmq.delete(queue_name, queue_message_id) INTO deleted;
  IF deleted IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'email queue delete failed';
  END IF;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_email_rate_limit(
  message_reference TEXT,
  template_name TEXT,
  retry_until TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  IF message_reference IS NULL
     OR btrim(message_reference) = ''
     OR retry_until IS NULL
     OR retry_until <= now() THEN
    RAISE EXCEPTION 'invalid email rate-limit operation';
  END IF;

  INSERT INTO public.email_send_log (
    message_id,
    template_name,
    recipient_email,
    status,
    error_message
  )
  VALUES (
    message_reference,
    CASE
      WHEN template_name IN ('auth_emails', 'transactional_emails')
        THEN template_name
      ELSE 'transactional_emails'
    END,
    NULL,
    'rate_limited',
    'provider_rate_limited'
  );

  UPDATE public.email_send_state AS state
  SET
    retry_after_until = greatest(
      coalesce(state.retry_after_until, '-infinity'::timestamptz),
      retry_until
    ),
    updated_at = now()
  WHERE state.id = 1;
  GET DIAGNOSTICS updated_rows = ROW_COUNT;

  IF updated_rows <> 1 THEN
    RAISE EXCEPTION 'email cooldown persistence failed';
  END IF;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.move_email_to_dlq(
  source_queue TEXT,
  dlq_name TEXT,
  queue_message_id BIGINT,
  payload JSONB,
  message_reference TEXT,
  template_name TEXT,
  reason_code TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  dlq_message_id BIGINT;
  deleted BOOLEAN;
BEGIN
  IF source_queue NOT IN ('auth_emails', 'transactional_emails')
     OR dlq_name <> source_queue || '_dlq'
     OR message_reference IS NULL
     OR btrim(message_reference) = ''
     OR reason_code NOT IN (
       'ttl_expired',
       'max_retries',
       'provider_forbidden'
     ) THEN
    RAISE EXCEPTION 'invalid email DLQ operation';
  END IF;

  SELECT pgmq.send(dlq_name, payload) INTO dlq_message_id;
  IF dlq_message_id IS NULL THEN
    RAISE EXCEPTION 'email DLQ enqueue failed';
  END IF;

  SELECT pgmq.delete(source_queue, queue_message_id) INTO deleted;
  IF deleted IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'email queue delete failed';
  END IF;

  INSERT INTO public.email_send_log (
    message_id,
    template_name,
    recipient_email,
    status,
    error_message
  )
  VALUES (
    message_reference,
    CASE
      WHEN template_name IN ('auth_emails', 'transactional_emails')
        THEN template_name
      ELSE source_queue
    END,
    NULL,
    'dlq',
    reason_code
  );

  RETURN dlq_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_email_accepted_and_delete(
  TEXT,
  BIGINT,
  TEXT,
  TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_email_accepted_and_delete(
  TEXT,
  BIGINT,
  TEXT,
  TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.record_email_rate_limit(
  TEXT,
  TEXT,
  TIMESTAMPTZ
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_email_rate_limit(
  TEXT,
  TEXT,
  TIMESTAMPTZ
) TO service_role;

REVOKE ALL ON FUNCTION public.move_email_to_dlq(
  TEXT,
  TEXT,
  BIGINT,
  JSONB,
  TEXT,
  TEXT,
  TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.move_email_to_dlq(
  TEXT,
  TEXT,
  BIGINT,
  JSONB,
  TEXT,
  TEXT,
  TEXT
) TO service_role;

CREATE OR REPLACE FUNCTION public.purge_email_operational_data(
  retention_before TIMESTAMPTZ
)
RETURNS TABLE(
  log_rows_deleted BIGINT,
  auth_dlq_rows_deleted BIGINT,
  transactional_dlq_rows_deleted BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF retention_before IS NULL
     OR retention_before > now() - interval '90 days' THEN
    RAISE EXCEPTION 'email retention must preserve at least 90 days';
  END IF;

  DELETE FROM public.email_send_log
  WHERE created_at < retention_before
    AND status IN (
      'pending',
      'sent',
      'failed',
      'rate_limited',
      'dlq'
    );
  GET DIAGNOSTICS log_rows_deleted = ROW_COUNT;

  -- DLQs contain the original delivery payload, including recipient/content,
  -- so their retention is bounded. Fresh rows are protected by the guard.
  DELETE FROM pgmq.q_auth_emails_dlq
  WHERE enqueued_at < retention_before;
  GET DIAGNOSTICS auth_dlq_rows_deleted = ROW_COUNT;

  DELETE FROM pgmq.q_transactional_emails_dlq
  WHERE enqueued_at < retention_before;
  GET DIAGNOSTICS transactional_dlq_rows_deleted = ROW_COUNT;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_email_operational_data(TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_email_operational_data(TIMESTAMPTZ)
  TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'purge-email-operational-data'
  ) THEN
    PERFORM cron.schedule(
      'purge-email-operational-data',
      '17 2 * * *',
      $command$
        SELECT *
        FROM public.purge_email_operational_data(
          now() - interval '90 days'
        )
      $command$
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.email_queue_dispatch()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  auth_depth BIGINT;
  transactional_depth BIGINT;
  service_key TEXT;
  project_url TEXT;
  scheduled_job_id BIGINT;
BEGIN
  SELECT count(*) INTO auth_depth FROM pgmq.q_auth_emails;
  SELECT count(*) INTO transactional_depth FROM pgmq.q_transactional_emails;

  IF auth_depth = 0 AND transactional_depth = 0 THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(7700000000000001);
    SELECT count(*) INTO auth_depth FROM pgmq.q_auth_emails;
    SELECT count(*) INTO transactional_depth
    FROM pgmq.q_transactional_emails;

    IF auth_depth = 0 AND transactional_depth = 0 THEN
      FOR scheduled_job_id IN
        SELECT jobid
        FROM cron.job
        WHERE jobname = 'process-email-queue'
      LOOP
        PERFORM cron.unschedule(scheduled_job_id);
      END LOOP;
      RETURN;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.email_send_state
    WHERE id = 1
      AND retry_after_until > now()
  ) THEN
    RETURN;
  END IF;

  SELECT decrypted_secret
  INTO service_key
  FROM vault.decrypted_secrets
  WHERE name = 'email_queue_service_role_key'
  ORDER BY created_at DESC
  LIMIT 1;

  -- Project URL lives in Vault (name = 'project_url', no trailing slash) so the
  -- migration never embeds an environment-specific hostname.
  SELECT decrypted_secret
  INTO project_url
  FROM vault.decrypted_secrets
  WHERE name = 'project_url'
  ORDER BY created_at DESC
  LIMIT 1;

  IF service_key IS NULL OR btrim(service_key) = '' OR project_url IS NULL OR btrim(project_url) = '' THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url :=
      rtrim(project_url, '/') || '/functions/v1/process-email-queue',
    headers := pg_catalog.jsonb_build_object(
      'Authorization',
      'Bearer ' || service_key,
      'Content-Type',
      'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
EXCEPTION WHEN OTHERS THEN
  -- A dispatch failure must never roll back the queue insert. The next cron
  -- tick or queue insert retries, and no secret or provider body is logged.
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.email_queue_wake()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  service_key TEXT;
  project_url TEXT;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(7700000000000001);

  IF NOT EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'process-email-queue'
  ) THEN
    PERFORM cron.schedule(
      'process-email-queue',
      '5 seconds',
      'SELECT public.email_queue_dispatch()'
    );
  END IF;

  SELECT decrypted_secret
  INTO service_key
  FROM vault.decrypted_secrets
  WHERE name = 'email_queue_service_role_key'
  ORDER BY created_at DESC
  LIMIT 1;

  SELECT decrypted_secret
  INTO project_url
  FROM vault.decrypted_secrets
  WHERE name = 'project_url'
  ORDER BY created_at DESC
  LIMIT 1;

  IF service_key IS NOT NULL AND btrim(service_key) <> ''
     AND project_url IS NOT NULL AND btrim(project_url) <> '' THEN
    PERFORM net.http_post(
      url :=
        rtrim(project_url, '/') || '/functions/v1/process-email-queue',
      headers := pg_catalog.jsonb_build_object(
        'Authorization',
        'Bearer ' || service_key,
        'Content-Type',
        'application/json'
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  END IF;

  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Queue insertion is the durability boundary; waking is best effort.
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.email_queue_dispatch()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_queue_dispatch() TO service_role;
REVOKE ALL ON FUNCTION public.email_queue_wake()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_queue_wake() TO service_role;

DROP TRIGGER IF EXISTS email_queue_wake_auth ON pgmq.q_auth_emails;
CREATE TRIGGER email_queue_wake_auth
AFTER INSERT ON pgmq.q_auth_emails
FOR EACH STATEMENT
EXECUTE FUNCTION public.email_queue_wake();

DROP TRIGGER IF EXISTS email_queue_wake_transactional
  ON pgmq.q_transactional_emails;
CREATE TRIGGER email_queue_wake_transactional
AFTER INSERT ON pgmq.q_transactional_emails
FOR EACH STATEMENT
EXECUTE FUNCTION public.email_queue_wake();
