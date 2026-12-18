\set ON_ERROR_STOP on

\if :{?expected_participant_hash}
\else
  \echo 'STOP: expected_participant_hash is required'
  \quit 3
\endif

begin;

create temporary table _plan011_result on commit drop as
select *
from private.retire_approved_bowling_tournament(
  :'expected_participant_hash'
);

do $$
begin
  if (select count(*) from _plan011_result) <> 1
     or (select target_tournaments_deleted from _plan011_result) <> 1
     or (select participant_rows_deleted from _plan011_result) <> 2 then
    raise exception 'PLAN011_OPERATION_RESULT_MISMATCH';
  end if;

  if exists (
    select 1 from public.tournaments
    where id = '649bb97b-8c4d-4776-a5a4-3168425fcb12'
  ) then
    raise exception 'PLAN011_TARGET_STILL_PRESENT';
  end if;

  if (select count(*) from public.sports where key = 'bowling') <> 1 then
    raise exception 'PLAN011_BOWLING_SPORT_POSTCONDITION_FAILED';
  end if;

  if exists (
    select 1
    from public.tournaments
    where num_nonnulls(
      prizes_ar, prizes_en, prize_pool_ar, prize_pool_en,
      prize_1st_ar, prize_1st_en, prize_2nd_ar, prize_2nd_en,
      prize_3rd_ar, prize_3rd_en
    ) > 0
  ) then
    raise exception 'PLAN011_PRIZE_POSTCONDITION_FAILED';
  end if;
end
$$;

select target_tournaments_deleted, participant_rows_deleted
from _plan011_result;

commit;
