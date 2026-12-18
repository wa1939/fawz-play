-- Prize values are intentionally undecided until the tournaments finish.
-- Keep the legacy columns for a future approved decision, but make the scrub
-- replay-safe so historical seed data can never reappear after a clean reset.
update public.tournaments
set prizes_ar = null,
    prizes_en = null,
    prize_pool_ar = null,
    prize_pool_en = null,
    prize_1st_ar = null,
    prize_1st_en = null,
    prize_2nd_ar = null,
    prize_2nd_en = null,
    prize_3rd_ar = null,
    prize_3rd_en = null
where num_nonnulls(
  prizes_ar, prizes_en, prize_pool_ar, prize_pool_en,
  prize_1st_ar, prize_1st_en, prize_2nd_ar, prize_2nd_en,
  prize_3rd_ar, prize_3rd_en
) > 0;
