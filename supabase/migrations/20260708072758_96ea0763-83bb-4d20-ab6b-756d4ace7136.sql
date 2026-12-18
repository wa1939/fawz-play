-- Operational triggers
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_sign_in on auth.users;
create trigger on_auth_user_sign_in
  after update of last_sign_in_at on auth.users
  for each row execute function public.handle_user_activation();

drop trigger if exists on_match_winner_change on public.tournament_matches;
create trigger on_match_winner_change
  after update on public.tournament_matches
  for each row execute function public.advance_match_winner();

drop trigger if exists on_notification_insert on public.notifications;
create trigger on_notification_insert
  after insert on public.notifications
  for each row execute function public.trigger_send_push_notification();

drop trigger if exists update_profiles_updated_at on public.profiles;
create trigger update_profiles_updated_at
  before update on public.profiles
  for each row execute function public.update_updated_at_column();

-- Backfill only required user profiles; this is application data repair, not
-- tournament demo content.
insert into public.profiles (id, email)
select u.id, u.email from auth.users u
left join public.profiles p on p.id=u.id
where p.id is null;

do $$ begin
  begin alter publication supabase_realtime add table public.tournament_matches;
    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.match_events;
    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.tournament_teams;
    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.tournament_awards;
    exception when duplicate_object then null; end;
end $$;
alter table public.tournament_matches replica identity full;
alter table public.match_events replica identity full;

-- Source hygiene: the previous demo team, bracket, score, event and award DML
-- is intentionally absent. Production cleanup, if approved, is forward-only.
