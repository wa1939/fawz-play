CREATE TABLE IF NOT EXISTS public.fixture_draw_logistics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_draw_id uuid NOT NULL REFERENCES public.fixture_draws(id) ON DELETE CASCADE,
  fixture_key text NOT NULL,
  scheduled_at timestamptz,
  venue text,
  venue_address text,
  notes text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fixture_draw_id, fixture_key)
);

GRANT SELECT ON public.fixture_draw_logistics TO authenticated;
GRANT ALL ON public.fixture_draw_logistics TO service_role;

ALTER TABLE public.fixture_draw_logistics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read draft logistics" ON public.fixture_draw_logistics;
CREATE POLICY "Admins read draft logistics" ON public.fixture_draw_logistics
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.admin_set_draft_match_logistics(
  p_fixture_draw_id uuid,
  p_fixture_key text,
  p_scheduled_at timestamptz,
  p_venue text,
  p_venue_address text,
  p_notes text
)
RETURNS public.fixture_draw_logistics
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_draw public.fixture_draws;
  v_row public.fixture_draw_logistics;
  v_exists boolean;
begin
  v_actor := private.require_admin();
  select * into v_draw from public.fixture_draws where id = p_fixture_draw_id;
  if not found then raise exception 'ESG_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_draw.status <> 'draft' then raise exception 'ESG_INVALID_TRANSITION' using errcode = '22023'; end if;

  select exists (
    select 1
    from jsonb_array_elements(v_draw.fixture_manifest->'rounds') r,
         jsonb_array_elements(r.value->'matches') m
    where m.value->>'fixture_key' = p_fixture_key
  ) into v_exists;
  if not v_exists then raise exception 'ESG_NOT_FOUND' using errcode = 'P0002'; end if;

  insert into public.fixture_draw_logistics as l (
    fixture_draw_id, fixture_key, scheduled_at, venue, venue_address, notes, updated_by, updated_at
  ) values (
    p_fixture_draw_id, p_fixture_key, p_scheduled_at,
    nullif(btrim(coalesce(p_venue, '')), ''),
    nullif(btrim(coalesce(p_venue_address, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_actor, now()
  )
  on conflict (fixture_draw_id, fixture_key) do update
    set scheduled_at = excluded.scheduled_at,
        venue = excluded.venue,
        venue_address = excluded.venue_address,
        notes = excluded.notes,
        updated_by = excluded.updated_by,
        updated_at = now()
  returning l.* into v_row;

  return v_row;
end;
$function$;

REVOKE ALL ON FUNCTION public.admin_set_draft_match_logistics(uuid, text, timestamptz, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_draft_match_logistics(uuid, text, timestamptz, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_publish_fixture_draw_scheduled(
  p_fixture_draw_id uuid,
  p_expected_tournament_version bigint
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  perform private.require_admin();
  v_count := public.admin_publish_fixture_draw(p_fixture_draw_id, p_expected_tournament_version);

  update public.tournament_matches m
     set scheduled_at = coalesce(l.scheduled_at, m.scheduled_at),
         venue = coalesce(l.venue, m.venue),
         venue_address = coalesce(l.venue_address, m.venue_address),
         notes = coalesce(l.notes, m.notes),
         status = case when l.scheduled_at is not null and m.status = 'draft' then 'scheduled' else m.status end,
         version = m.version + 1
    from public.fixture_draw_logistics l
   where l.fixture_draw_id = p_fixture_draw_id
     and m.fixture_draw_id = l.fixture_draw_id
     and m.fixture_key = l.fixture_key
     and (l.scheduled_at is not null or l.venue is not null or l.venue_address is not null or l.notes is not null);

  return v_count;
end;
$function$;

REVOKE ALL ON FUNCTION public.admin_publish_fixture_draw_scheduled(uuid, bigint) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_publish_fixture_draw_scheduled(uuid, bigint) TO authenticated, service_role;
