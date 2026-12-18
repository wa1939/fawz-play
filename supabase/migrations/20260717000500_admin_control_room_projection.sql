-- Admin-only, server-owned projection for the tournament operations control room.
-- This extends the existing guarded JSON RPC without changing lifecycle or scoring rules.

create or replace function public.get_admin_tournament_workspace(p_tournament_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_result jsonb;
  v_standings jsonb := '[]'::jsonb;
begin
  perform private.require_admin();
  if not exists(select 1 from public.tournaments where id=p_tournament_id) then
    raise exception 'FAWZ_NOT_FOUND' using errcode='P0002';
  end if;

  -- Legacy tournaments may predate the strict rule configuration. Keep the
  -- operations workspace available while the settings are repaired; the
  -- canonical standings function remains authoritative once configuration is valid.
  begin
    select coalesce(jsonb_agg(to_jsonb(s) order by s.group_id nulls first,s.rank,s.team_id),'[]'::jsonb)
      into v_standings
    from public.get_tournament_standings(p_tournament_id,null) s;
  exception when sqlstate '22023' then
    v_standings := '[]'::jsonb;
  end;

  select jsonb_build_object(
    'tournament',to_jsonb(t),
    'capabilities',jsonb_build_object(
      'groups',t.rules_code in ('padel_groups_knockout','volleyball_groups_knockout'),
      'pots',t.rules_code='football_balanced_league_playoffs',
      'automatic_draw',t.rules_code in ('football_balanced_league_playoffs','padel_groups_knockout','volleyball_groups_knockout'),
      'manual_fixtures',t.rules_code<>'manual_ranked_event' and t.status<>'completed',
      'ranked_event',t.rules_code='manual_ranked_event',
      'can_update_settings',not exists(
        select 1 from public.tournament_matches m
        where m.tournament_id=t.id and m.status in ('live','completed')
      ),
      'can_start',t.status='upcoming' and not exists(
        select 1 from public.get_tournament_readiness(t.id) r where r.severity='blocker'
      ),
      'can_finalize',t.status='in_progress'
        and not exists(
          select 1 from public.tournament_matches m
          where m.tournament_id=t.id and m.status not in ('completed','cancelled')
        )
        and case when t.rules_code='manual_ranked_event'
          then exists(select 1 from public.tournament_rankings tr where tr.tournament_id=t.id)
          else exists(
            select 1 from public.tournament_matches m
            where m.tournament_id=t.id and m.stage='final' and m.status='completed' and m.winner_id is not null
          )
        end
    ),
    'teams',coalesce((
      select jsonb_agg(to_jsonb(tt) order by tt.name,tt.id)
      from public.tournament_teams tt where tt.tournament_id=t.id
    ),'[]'::jsonb),
    'participants',coalesce((
      select jsonb_agg(
        to_jsonb(p) || jsonb_build_object(
          'full_name_ar',pr.full_name_ar,
          'full_name_en',pr.full_name_en,
          'avatar_url',pr.avatar_url
        ) order by coalesce(pr.full_name_ar,pr.full_name_en),p.id
      )
      from public.tournament_participants p
      join public.profiles pr on pr.id=p.user_id
      where p.tournament_id=t.id
    ),'[]'::jsonb),
    'pending_invites',(select count(*) from public.team_invites i where i.tournament_id=t.id and i.status='pending'),
    'unassigned_free_agents',(select count(*) from public.tournament_participants p where p.tournament_id=t.id and p.is_free_agent and p.team_id is null),
    'readiness',coalesce((
      select jsonb_agg(to_jsonb(r) order by r.severity,r.code,r.entity_id)
      from public.get_tournament_readiness(t.id) r
    ),'[]'::jsonb),
    'groups',coalesce((
      select jsonb_agg(
        to_jsonb(g) || jsonb_build_object(
          'team_ids',coalesce((
            select jsonb_agg(gt.team_id order by gt.team_id)
            from public.tournament_group_teams gt where gt.group_id=g.id
          ),'[]'::jsonb)
        ) order by g.sort_order,g.id
      )
      from public.tournament_groups g where g.tournament_id=t.id
    ),'[]'::jsonb),
    'fixture_draws',coalesce((
      select jsonb_agg(to_jsonb(fd) order by fd.revision desc)
      from public.fixture_draws fd where fd.tournament_id=t.id
    ),'[]'::jsonb),
    'matches',coalesce((
      select jsonb_agg(
        to_jsonb(m) || jsonb_build_object(
          'allowed_transitions',case m.status
            when 'draft' then
              case when m.participant_a_id is not null and m.participant_b_id is not null
                and m.scheduled_at is not null and m.scheduled_at>=now()-interval '5 minutes'
                and nullif(btrim(m.venue),'') is not null
                then jsonb_build_array('scheduled','cancelled') else jsonb_build_array('cancelled') end
            when 'scheduled' then
              case when t.status='in_progress' then jsonb_build_array('live','postponed','cancelled')
                else jsonb_build_array('postponed','cancelled') end
            when 'live' then jsonb_build_array('postponed')
            when 'postponed' then
              case when m.participant_a_id is not null and m.participant_b_id is not null
                and m.scheduled_at is not null and m.scheduled_at>=now()-interval '5 minutes'
                and nullif(btrim(m.venue),'') is not null
                then jsonb_build_array('scheduled','cancelled') else jsonb_build_array('cancelled') end
            else '[]'::jsonb end,
          'result_descriptor',jsonb_build_object(
            'kind',case
              when t.rules_code='volleyball_groups_knockout' then 'sets'
              when t.rules_code='padel_groups_knockout' and m.stage in ('semifinal','final') then 'sets'
              when t.rules_code in ('generic_knockout','generic_league') then coalesce(t.format_meta->>'result_kind','aggregate')
              else 'aggregate' end,
            'best_of',m.best_of,
            'allows_draw',m.stage in ('league','group') and (
              t.rules_code='football_balanced_league_playoffs'
              or (t.rules_code='generic_league' and coalesce((t.format_meta->>'draw_allowed')::boolean,false))
            ),
            'allows_penalties',m.stage not in ('league','group'),
            'allows_walkover',true,
            'allows_admin_decision',true,
            'can_submit',m.status in ('scheduled','live'),
            'can_correct',m.status='completed' and not private.dependent_match_started(m.id),
            'can_rollback',m.status='completed' and not private.dependent_match_started(m.id)
          ),
          'dependencies',jsonb_build_object(
            'dependent_count',(select count(*) from public.tournament_matches d where d.source_a_match_id=m.id or d.source_b_match_id=m.id),
            'dependent_started',private.dependent_match_started(m.id),
            'can_delete',m.status in ('draft','scheduled','postponed','cancelled')
              and m.result_payload is null
              and not exists(select 1 from public.tournament_matches d where d.source_a_match_id=m.id or d.source_b_match_id=m.id)
              and not exists(select 1 from public.match_events e where e.match_id=m.id)
              and not exists(select 1 from public.match_attendance a where a.match_id=m.id)
              and not exists(select 1 from public.match_lineup_publications lp where lp.match_id=m.id)
          ),
          'operations',jsonb_build_object(
            'can_edit_logistics',true,
            'can_publish_lineup',m.status not in ('live','completed'),
            'can_edit_events',m.status in ('scheduled','live')
          ),
          'events',coalesce((
            select jsonb_agg(to_jsonb(e) order by e.minute nulls last,e.created_at,e.id)
            from public.match_events e where e.match_id=m.id
          ),'[]'::jsonb),
          'lineups',coalesce((
            select jsonb_agg(
              to_jsonb(lp) || jsonb_build_object(
                'entries',coalesce((
                  select jsonb_agg(to_jsonb(le) order by le.lineup_role,le.shirt_number nulls last,le.id)
                  from public.match_lineups le
                  where le.match_id=lp.match_id and le.team_id=lp.team_id
                ),'[]'::jsonb)
              ) order by lp.team_id
            )
            from public.match_lineup_publications lp where lp.match_id=m.id
          ),'[]'::jsonb)
        ) order by m.round,m.match_order,m.id
      )
      from public.tournament_matches m where m.tournament_id=t.id
    ),'[]'::jsonb),
    'standings',v_standings,
    'rankings',coalesce((
      select jsonb_agg(to_jsonb(tr) order by tr.revision desc,tr.rank)
      from public.tournament_rankings tr where tr.tournament_id=t.id
    ),'[]'::jsonb)
  ) into v_result
  from public.tournaments t where t.id=p_tournament_id;

  return v_result;
end;
$$;

revoke all on function public.get_admin_tournament_workspace(uuid) from public,anon;
grant execute on function public.get_admin_tournament_workspace(uuid) to authenticated;

comment on function public.get_admin_tournament_workspace(uuid)
is 'Admin-only canonical operations workspace with server-owned capabilities, match transitions, result descriptors and readiness.';
