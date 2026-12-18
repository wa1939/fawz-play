import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/contexts/LanguageContext";
import type { FootballRosterCandidate } from "@/features/tournament/api/contracts";
import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { fetchFootballRosterCandidates } from "@/features/tournament/api/registrationQueries";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { FOOTBALL_POSITION_CODES, POSITIONS, type FootballPositionCode } from "@/lib/positions";

type FootballAthletePickerProps = {
  tournamentId: string;
  role: "player" | "coach" | "manager";
  selectedAthleteIds: Set<string>;
  onSelect: (candidate: FootballRosterCandidate, position: FootballPositionCode | null) => void;
  disabled?: boolean;
};

const PAGE_SIZE = 20;
const canonicalPositions = new Set<string>(FOOTBALL_POSITION_CODES);

const FootballAthletePicker = ({
  tournamentId,
  role,
  selectedAthleteIds,
  onSelect,
  disabled = false,
}: FootballAthletePickerProps) => {
  const { t, lang } = useLanguage();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [positions, setPositions] = useState<Record<string, string>>({});

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const query = useInfiniteQuery({
    queryKey: tournamentKeys.footballRosterCandidates(tournamentId, debouncedSearch, null, PAGE_SIZE),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchFootballRosterCandidates(supabase, {
      tournamentId,
      search: debouncedSearch,
      afterAthleteId: pageParam,
      pageSize: PAGE_SIZE,
    }),
    getNextPageParam: (lastPage) => lastPage.length === PAGE_SIZE
      ? lastPage.at(-1)?.athlete_id ?? undefined
      : undefined,
  });

  const rows = useMemo(() => {
    const unique = new Map<string, FootballRosterCandidate>();
    for (const candidate of query.data?.pages.flat() ?? []) {
      if (!unique.has(candidate.athlete_id)) unique.set(candidate.athlete_id, candidate);
    }
    return [...unique.values()];
  }, [query.data]);

  const selectedPosition = (candidate: FootballRosterCandidate) => {
    const explicit = positions[candidate.athlete_id];
    if (explicit !== undefined) return explicit;
    return candidate.position && canonicalPositions.has(candidate.position) ? candidate.position : "";
  };

  return (
    <section className="space-y-3" aria-label={role === "player" ? t("اختيار اللاعبين", "Choose players") : t("اختيار الطاقم", "Choose staff")}>
      <label className="relative block">
        <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          role="searchbox"
          aria-label={t("ابحث عن لاعب", "Search athletes")}
          placeholder={t("ابحث بالاسم العربي أو الإنجليزي", "Search by Arabic or English name")}
          className="ps-9 placeholder:text-foreground/65"
          value={search}
          disabled={disabled}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>

      {query.isLoading ? (
        <div className="space-y-2" aria-label={t("جارٍ تحميل اللاعبين", "Loading athletes")}>
          {[0, 1, 2].map((item) => <Skeleton key={item} className="h-20 w-full rounded-md" />)}
        </div>
      ) : query.isError ? (
        <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <p>{getTournamentErrorMessage(query.error, lang)}</p>
          <Button className="mt-2" size="sm" variant="outline" disabled={disabled} onClick={() => query.refetch()}>
            {t("إعادة المحاولة", "Try again")}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-md bg-muted/70 p-4 text-sm text-foreground/80">
          <p className="font-semibold">{t("لا يوجد لاعبون مطابقون", "No matching athletes")}</p>
          <p className="mt-1 text-xs">{t("جرّب الاسم العربي أو الإنجليزي لللاعب.", "Try the athlete's Arabic or English name.")}</p>
        </div>
      ) : (
        <div className="divide-y rounded-md border bg-card" aria-label={t("نتائج اللاعبين", "Athlete results")}>
          {rows.map((candidate) => {
            const name = bilingual(candidate.full_name_ar, candidate.full_name_en, lang, t("لاعب", "Athlete"));
            const alreadySelected = selectedAthleteIds.has(candidate.athlete_id);
            const unavailable = candidate.availability_status !== "available";
            const position = selectedPosition(candidate);
            const validPosition = canonicalPositions.has(position);
            const addDisabled = disabled || alreadySelected || unavailable || (role === "player" && !validPosition);
            const availability = candidate.availability_status === "registered"
              ? t("مسجل في هذه البطولة", "Already registered in this tournament")
              : candidate.availability_status === "reserved"
                ? t("محجوز في قائمة أخرى", "Reserved on another roster")
                : alreadySelected
                  ? t("مضاف إلى قائمتك", "Already selected")
                  : null;

            return (
              <article key={candidate.athlete_id} aria-label={name} className="p-3 transition-colors duration-200 hover:bg-muted/35">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--fawz-midnight))] text-xs font-bold text-ink" aria-hidden="true">
                    {name.trim().slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold" dir="auto">{name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={candidate.activated ? "text-emerald-700" : "rounded-full bg-muted px-2 py-0.5 text-foreground/75"}>
                        {candidate.activated ? t("الحساب مفعّل", "Account active") : t("الحساب لم يُفعّل بعد", "Account not activated yet")}
                      </span>
                      {availability && <span className="font-semibold text-destructive">{availability}</span>}
                    </div>
                  </div>
                  {alreadySelected && <Check className="mt-1 h-4 w-4 text-emerald-700" aria-hidden="true" />}
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                  {role === "player" && (
                    <label className="min-w-0 flex-1 text-xs font-semibold text-foreground/80">
                      <span className="mb-1 block">{t(`مركز ${name}`, `Position for ${name}`)}</span>
                      <select
                        aria-label={t(`مركز ${name}`, `Position for ${name}`)}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        value={position}
                        disabled={disabled || alreadySelected || unavailable}
                        onChange={(event) => setPositions((current) => ({ ...current, [candidate.athlete_id]: event.target.value }))}
                      >
                        <option value="">{t("اختر المركز", "Select position")}</option>
                        {POSITIONS.football.map((option) => (
                          <option key={option.code} value={option.code}>{lang === "ar" ? option.ar : option.en}</option>
                        ))}
                      </select>
                      {candidate.position && !canonicalPositions.has(candidate.position) && (
                        <span className="mt-1 block text-destructive">{t("المركز المحفوظ يحتاج إلى تحديث", "Saved position needs review")}</span>
                      )}
                    </label>
                  )}
                  <Button
                    size="sm"
                    className="min-w-24"
                    disabled={addDisabled}
                    aria-label={t(`إضافة ${name}`, `Add ${name}`)}
                    onClick={() => onSelect(candidate, role === "player" ? position as FootballPositionCode : null)}
                  >
                    <UserPlus aria-hidden="true" />
                    {t("إضافة", "Add")}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {query.hasNextPage && (
        <Button variant="outline" size="sm" disabled={disabled || query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
          {query.isFetchingNextPage ? t("جارٍ التحميل…", "Loading…") : t("عرض المزيد من اللاعبين", "Load more athletes")}
        </Button>
      )}
    </section>
  );
};

export default FootballAthletePicker;
export type { FootballAthletePickerProps };
