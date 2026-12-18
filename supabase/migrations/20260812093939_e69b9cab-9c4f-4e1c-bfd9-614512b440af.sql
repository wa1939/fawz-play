create or replace function public.admin_set_person_gender(
  p_profile_id uuid,
  p_gender text,
  p_expected_updated_at timestamptz
)
returns table (id uuid, gender text, updated_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid;
  target public.profiles%rowtype;
  roster_email text;
begin
  actor_id := private.require_admin();
  if p_gender not in ('male', 'female') then
    raise exception 'FAWZ_GENDER_REQUIRED: gender must be male or female' using errcode = '22023';
  end if;

  select * into target from public.profiles where profiles.id = p_profile_id for update;
  if not found then
    raise exception 'FAWZ_NOT_FOUND: profile not found' using errcode = 'P0002';
  end if;
  if target.updated_at is distinct from p_expected_updated_at then
    raise exception 'FAWZ_STALE_VERSION: profile changed' using errcode = '40001';
  end if;
  if exists (select 1 from public.tournament_participants p where p.user_id = p_profile_id)
     or exists (select 1 from public.tournament_teams t where t.captain_user_id = p_profile_id)
     or exists (select 1 from public.team_invites i where i.player_id = p_profile_id and i.status = 'pending') then
    raise exception 'FAWZ_GENDER_CHANGE_CONFLICT: competition history exists' using errcode = '23514';
  end if;

  select ig.email into roster_email
  from public.invited_guests ig
  where lower(ig.email) = lower(target.email)
  for update;

  if roster_email is null then
    if not exists (
      select 1 from public.signup_allowed_domains d
      where d.domain = split_part(lower(target.email), '@', 2)
    ) then
      raise exception 'FAWZ_NOT_FOUND: authoritative roster row not found' using errcode = 'P0002';
    end if;

    insert into public.invited_guests (email, full_name_ar, full_name_en, athlete_number, phone, gender)
    values (lower(target.email), target.full_name_ar, target.full_name_en, target.athlete_number, target.phone, p_gender)
    returning email into roster_email;
  end if;

  update public.invited_guests set gender = p_gender where email = roster_email;
  update public.profiles p
     set gender = p_gender, updated_at = now()
   where p.id = p_profile_id
   returning p.id, p.gender, p.updated_at into id, gender, updated_at;

  insert into private.admin_security_audit(event_code, actor_id, subject_id)
  values ('person_gender_changed', actor_id, p_profile_id);
  return next;
end;
$$;

revoke all on function public.admin_set_person_gender(uuid, text, timestamptz) from public, anon;
grant execute on function public.admin_set_person_gender(uuid, text, timestamptz) to authenticated;
