
-- 1. Tournaments: prize podium + cover emoji
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS prize_1st_ar text,
  ADD COLUMN IF NOT EXISTS prize_1st_en text,
  ADD COLUMN IF NOT EXISTS prize_2nd_ar text,
  ADD COLUMN IF NOT EXISTS prize_2nd_en text,
  ADD COLUMN IF NOT EXISTS prize_3rd_ar text,
  ADD COLUMN IF NOT EXISTS prize_3rd_en text,
  ADD COLUMN IF NOT EXISTS prize_pool_ar text,
  ADD COLUMN IF NOT EXISTS prize_pool_en text,
  ADD COLUMN IF NOT EXISTS cover_emoji text;

-- 2. Matches: MVP + sport-specific stats + live minute
ALTER TABLE public.tournament_matches
  ADD COLUMN IF NOT EXISTS mvp_participant_id uuid REFERENCES public.tournament_participants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS match_stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS minute int;

-- 3. Backfill tournament dates from match scheduled_at
UPDATE public.tournaments t
SET starts_on = COALESCE(t.starts_on, sub.first_day),
    ends_on   = COALESCE(t.ends_on,   sub.last_day)
FROM (
  SELECT tournament_id,
         MIN(scheduled_at)::date AS first_day,
         MAX(scheduled_at)::date AS last_day
  FROM public.tournament_matches
  WHERE scheduled_at IS NOT NULL
  GROUP BY tournament_id
) sub
WHERE t.id = sub.tournament_id;

-- 4. Backfill tournament status from matches
UPDATE public.tournaments t
SET status = CASE
  WHEN EXISTS (SELECT 1 FROM public.tournament_matches m WHERE m.tournament_id = t.id AND (m.is_live = true OR m.status = 'live'))
    THEN 'in_progress'::tournament_status
  WHEN EXISTS (SELECT 1 FROM public.tournament_matches m WHERE m.tournament_id = t.id)
    AND NOT EXISTS (SELECT 1 FROM public.tournament_matches m WHERE m.tournament_id = t.id AND m.status <> 'completed')
    THEN 'completed'::tournament_status
  ELSE 'upcoming'::tournament_status
END;

-- 5. Open registration on Padel + Bowling
UPDATE public.tournaments
SET registration_open = true,
    registration_deadline = COALESCE(registration_deadline, now() + interval '30 days')
WHERE name_en IN ('Padel Tournament', 'Bowling Tournament');

-- 6. Seed prize copy for every tournament
UPDATE public.tournaments SET
  prize_pool_ar = COALESCE(prize_pool_ar, '15,000 ريال'),
  prize_pool_en = COALESCE(prize_pool_en, 'SAR 15,000'),
  prize_1st_ar  = COALESCE(prize_1st_ar,  'كأس البطولة + 8,000 ريال + ميداليات ذهبية'),
  prize_1st_en  = COALESCE(prize_1st_en,  'Champion trophy + SAR 8,000 + gold medals'),
  prize_2nd_ar  = COALESCE(prize_2nd_ar,  '4,500 ريال + ميداليات فضية'),
  prize_2nd_en  = COALESCE(prize_2nd_en,  'SAR 4,500 + silver medals'),
  prize_3rd_ar  = COALESCE(prize_3rd_ar,  '2,500 ريال + ميداليات برونزية'),
  prize_3rd_en  = COALESCE(prize_3rd_en,  'SAR 2,500 + bronze medals');
