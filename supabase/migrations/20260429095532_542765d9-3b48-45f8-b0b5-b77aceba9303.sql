
CREATE TABLE IF NOT EXISTS public.reminder_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  schedule_item_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'pre_15m',
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, schedule_item_id, kind)
);

ALTER TABLE public.reminder_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role manages reminder log"
  ON public.reminder_log FOR ALL TO public
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Users view own reminder log"
  ON public.reminder_log FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS reminder_log_user_idx ON public.reminder_log(user_id);
