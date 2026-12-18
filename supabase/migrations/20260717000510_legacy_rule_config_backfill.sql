-- Normalize only legacy tournaments that still have an empty rule configuration.
-- Non-empty operator configuration is never overwritten.

update public.tournaments
set format_meta = case rules_code
    when 'football_balanced_league_playoffs' then '{"team_count":18,"league_rounds":5}'::jsonb
    when 'padel_groups_knockout' then '{"groups":4,"advance_per_group":2,"target_games":6,"win_by":2,"tiebreak_at":6,"tiebreak_points":7,"deciding_set":"full"}'::jsonb
    when 'volleyball_groups_knockout' then '{"groups":4,"advance_per_group":2}'::jsonb
    when 'generic_knockout' then '{"score_label":"Score","result_kind":"aggregate","draw_allowed":false,"best_of":1,"advancement_count":1}'::jsonb
    when 'generic_league' then '{"score_label":"Score","result_kind":"aggregate","draw_allowed":true,"best_of":1,"advancement_count":0}'::jsonb
    when 'manual_ranked_event' then '{"score_label":"Points"}'::jsonb
    else format_meta
  end,
  version = version + 1
where format_meta = '{}'::jsonb
  and rules_code in (
    'football_balanced_league_playoffs','padel_groups_knockout','volleyball_groups_knockout',
    'generic_knockout','generic_league','manual_ranked_event'
  );
