do $$
declare
  v_target uuid[];
  r record;
  v_team uuid;
begin
  update private.sport_registration_rules
     set registration_policy='individual',
         tournament_format='solo',
         team_size=1,
         squad_min=1,
         squad_max=1,
         requires_position=false
   where sport_key in ('tennis','bowling');

  select array_agg(t.id) into v_target
  from public.tournaments t
  join public.sports s on s.id=t.sport_id
  where s.key in ('tennis','bowling');

  if v_target is null then
    raise exception 'FAWZ_NO_TARGET_TOURNAMENTS';
  end if;

  -- split multi-member teams: every extra member becomes their own individual entry
  for r in
    select participant_id, tournament_id, user_id
    from (
      select tp.id participant_id, tp.tournament_id, tp.user_id,
             row_number() over (partition by tp.team_id order by tp.registered_at, tp.id) rn
      from public.tournament_participants tp
      where tp.tournament_id = any(v_target)
        and tp.team_id is not null
    ) ranked
    where rn > 1
  loop
    insert into public.tournament_teams(
      tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
    ) values (
      r.tournament_id,
      coalesce((select nullif(coalesce(p.full_name_en,p.full_name_ar),'') from public.profiles p where p.id=r.user_id),'Individual entry'),
      r.user_id,r.user_id,'individual',false,1
    ) returning id into v_team;
    update public.tournament_participants
       set team_id=v_team, team_role='starter', is_free_agent=false
     where id=r.participant_id;
  end loop;

  -- free agents in these tournaments become individual entries too
  for r in
    select tp.id participant_id, tp.tournament_id, tp.user_id
    from public.tournament_participants tp
    where tp.tournament_id = any(v_target)
      and tp.team_id is null
  loop
    insert into public.tournament_teams(
      tournament_id,name,captain_user_id,owner_user_id,entry_kind,is_locked,version
    ) values (
      r.tournament_id,
      coalesce((select nullif(coalesce(p.full_name_en,p.full_name_ar),'') from public.profiles p where p.id=r.user_id),'Individual entry'),
      r.user_id,r.user_id,'individual',false,1
    ) returning id into v_team;
    update public.tournament_participants
       set team_id=v_team, team_role='starter', is_free_agent=false
     where id=r.participant_id;
  end loop;

  -- remaining teams become individual entries owned by their single member
  update public.tournament_teams tt
     set entry_kind='individual',
         is_locked=false,
         pot=null,
         seed=null,
         captain_user_id=m.user_id,
         owner_user_id=m.user_id,
         name=coalesce((select nullif(coalesce(p.full_name_en,p.full_name_ar),'') from public.profiles p where p.id=m.user_id),tt.name),
         version=tt.version+1
    from (
      select tp.team_id, min(tp.user_id::text)::uuid as user_id
      from public.tournament_participants tp
      where tp.tournament_id = any(v_target) and tp.team_id is not null
      group by tp.team_id
    ) m
   where tt.id=m.team_id;

  -- drop empty leftover teams (no members)
  delete from public.team_invites ti
   where ti.tournament_id = any(v_target);
  delete from public.tournament_teams tt
   where tt.tournament_id = any(v_target)
     and not exists(select 1 from public.tournament_participants tp where tp.team_id=tt.id);

  update public.tournament_participants
     set team_role='starter', is_free_agent=false
   where tournament_id = any(v_target);

  update public.tournaments t
     set registration_policy='individual',
         format='solo',
         team_size=1,
         squad_min=1,
         squad_max=1,
         allow_free_agent=false,
         roster_locked=false,
         version=t.version+1
   where t.id = any(v_target);

  -- postconditions
  if exists(
    select 1 from public.tournaments t
    join public.sports s on s.id=t.sport_id
    where s.key in ('tennis','bowling')
      and (t.registration_policy<>'individual' or t.squad_max<>1 or t.allow_free_agent)
  ) then
    raise exception 'FAWZ_POLICY_NOT_APPLIED';
  end if;

  if exists(
    select 1
    from public.tournament_participants tp
    where tp.tournament_id = any(v_target)
      and (tp.team_id is null or tp.is_free_agent)
  ) then
    raise exception 'FAWZ_PARTICIPANT_NOT_CONVERTED';
  end if;

  if exists(
    select tp.team_id
    from public.tournament_participants tp
    where tp.tournament_id = any(v_target)
    group by tp.team_id
    having count(*)<>1
  ) then
    raise exception 'FAWZ_TEAM_NOT_SINGLE_MEMBER';
  end if;
end $$;
