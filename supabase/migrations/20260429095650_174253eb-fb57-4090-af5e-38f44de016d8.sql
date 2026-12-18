create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Match alerts are dispatched by the organizer, not an automatic broadcast.
do $$ begin
  if exists (select 1 from cron.job where jobname='fawz-schedule-reminders') then
    perform cron.unschedule('fawz-schedule-reminders');
  end if;
end $$;
