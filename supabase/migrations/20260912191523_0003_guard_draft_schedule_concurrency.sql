ALTER TABLE public.fixture_draw_logistics ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 1;
CREATE OR REPLACE FUNCTION public.admin_save_draft_logistics(p_fixture_draw_id uuid,p_fixture_key text,p_expected_version bigint,p_scheduled_at timestamptz,p_venue text,p_venue_address text,p_notes text) RETURNS public.fixture_draw_logistics LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.fixture_draws; l public.fixture_draw_logistics; BEGIN
PERFORM private.require_admin(); SELECT * INTO d FROM public.fixture_draws WHERE id=p_fixture_draw_id FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'ESG_NOT_FOUND'; END IF;
IF d.status<>'draft' THEN RAISE EXCEPTION 'ESG_INVALID_TRANSITION'; END IF;
SELECT * INTO l FROM public.fixture_draw_logistics WHERE fixture_draw_id=d.id AND fixture_key=p_fixture_key;
IF coalesce(l.version,0)<>p_expected_version THEN RAISE EXCEPTION 'ESG_STALE_VERSION'; END IF;
IF p_scheduled_at IS NOT NULL AND nullif(btrim(p_venue),'') IS NULL THEN RAISE EXCEPTION 'ESG_VENUE_REQUIRED'; END IF;
l:=public.admin_set_draft_match_logistics(d.id,p_fixture_key,p_scheduled_at,p_venue,p_venue_address,p_notes);
UPDATE public.fixture_draw_logistics SET version=p_expected_version+1 WHERE id=l.id RETURNING * INTO l; RETURN l; END $$;
REVOKE ALL ON FUNCTION public.admin_set_draft_match_logistics(uuid,text,timestamptz,text,text,text) FROM authenticated;
REVOKE ALL ON FUNCTION public.admin_save_draft_logistics(uuid,text,bigint,timestamptz,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_save_draft_logistics(uuid,text,bigint,timestamptz,text,text,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_publish_fixture_draw_scheduled(p_fixture_draw_id uuid,p_expected_tournament_version bigint) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.fixture_draws; c integer; BEGIN
PERFORM private.require_admin(); SELECT * INTO d FROM public.fixture_draws WHERE id=p_fixture_draw_id FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'ESG_NOT_FOUND'; END IF;
IF d.status='published' THEN RETURN (SELECT count(*)::integer FROM public.tournament_matches WHERE fixture_draw_id=d.id); END IF;
IF d.status<>'draft' THEN RAISE EXCEPTION 'ESG_INVALID_TRANSITION'; END IF;
c:=public.admin_publish_fixture_draw(d.id,p_expected_tournament_version);
IF c=0 THEN RAISE EXCEPTION 'ESG_STALE_VERSION'; END IF;
UPDATE public.tournament_matches m SET scheduled_at=l.scheduled_at,venue=l.venue,venue_address=l.venue_address,notes=l.notes,status=CASE WHEN l.scheduled_at IS NOT NULL AND l.venue IS NOT NULL THEN 'scheduled' ELSE m.status END,version=m.version+1 FROM public.fixture_draw_logistics l WHERE l.fixture_draw_id=d.id AND m.fixture_draw_id=d.id AND m.fixture_key=l.fixture_key;
RETURN c; END $$;
CREATE OR REPLACE FUNCTION public.admin_roster_counts(p_search text DEFAULT '',p_activation text DEFAULT 'all') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; BEGIN PERFORM private.require_admin();
WITH r AS (SELECT coalesce(p.gender,g.gender) gender,p.activated_at,coalesce(p.full_name_ar,g.full_name_ar,'') ar,coalesce(p.full_name_en,g.full_name_en,'') en,coalesce(p.email,g.email,'') email,coalesce(p.athlete_number,g.athlete_number,'') athlete FROM public.invited_guests g FULL JOIN public.profiles p ON lower(btrim(p.email))=lower(btrim(g.email))), f AS (SELECT * FROM r WHERE (p_activation='all' OR (p_activation='activated' AND activated_at IS NOT NULL) OR (p_activation='pending' AND activated_at IS NULL)) AND (btrim(p_search)='' OR lower(ar||' '||en||' '||email||' '||athlete) LIKE '%'||lower(btrim(p_search))||'%')) SELECT jsonb_build_object('total',count(*),'activated',count(*) FILTER(WHERE activated_at IS NOT NULL),'male',count(*) FILTER(WHERE gender='male'),'female',count(*) FILTER(WHERE gender='female'),'missing',count(*) FILTER(WHERE gender IS NULL)) INTO result FROM f; RETURN result; END $$;
REVOKE ALL ON FUNCTION public.admin_roster_counts(text,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.admin_roster_counts(text,text) TO authenticated,service_role;
