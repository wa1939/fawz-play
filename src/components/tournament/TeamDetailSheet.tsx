import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, CircleAlert, Clock3, Crown, Shield, Users } from "lucide-react";
import { Skeleton } from "@/components/Skeleton";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useLanguage } from "@/contexts/LanguageContext";
import type { TournamentRosterMember } from "@/features/tournament/api/contracts";
import { supabase } from "@/integrations/supabase/client";
import { bilingual } from "@/lib/format";
import { positionLabel } from "@/lib/positions";

interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  team: any | null;
  sportKey?: string;
  footballRoster?: TournamentRosterMember[];
  footballRosterLoading?: boolean;
  footballRosterError?: unknown;
  onFootballRosterRetry?: () => void;
}

type DisplayMember = {
  key: string;
  userId: string | null;
  nameAr: string | null;
  nameEn: string | null;
  avatarUrl: string | null;
  fallbackName: string | null;
  teamRole: "starter" | "substitute" | "coach" | "manager";
  position: string | null;
  activationStatus: "active" | "pending" | "conflict";
};

const TeamDetailSheet: React.FC<Props> = ({
  open,
  onOpenChange,
  team,
  sportKey,
  footballRoster = [],
  footballRosterLoading = false,
  footballRosterError,
  onFootballRosterRetry,
}) => {
  const { t, lang, dir } = useLanguage();
  const isFootball = sportKey === "football";

  const participantQuery = useQuery({
    queryKey: ["team_roster", team?.id],
    enabled: Boolean(team?.id && open && !isFootball),
    staleTime: 15_000,
    queryFn: async () => {
      const { data: parts, error } = await supabase
        .from("tournament_participants")
        .select("user_id, team_role, position")
        .eq("team_id", team.id);
      if (error) throw error;
      const rows = parts || [];
      const ids = Array.from(new Set(rows.map((r: any) => r.user_id).filter(Boolean)));
      const profilesById: Record<string, any> = {};
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles_public")
          .select("id, full_name_ar, full_name_en, avatar_url, kunya")
          .in("id", ids);
        (profs || []).forEach((p: any) => { profilesById[p.id] = p; });
      }
      return rows.map((r: any) => ({ ...r, profile: profilesById[r.user_id] || null }));
    },
  });

  const displayRoster = useMemo<DisplayMember[]>(() => {
    if (isFootball) {
      return footballRoster.map((member) => ({
        key: `${member.entry_kind}-${member.entry_id}`,
        userId: member.user_id,
        nameAr: member.full_name_ar,
        nameEn: member.full_name_en,
        avatarUrl: member.avatar_url,
        fallbackName: null,
        teamRole: member.team_role,
        position: member.position,
        activationStatus: member.activation_status,
      }));
    }
    return (participantQuery.data ?? []).map((member: any) => ({
      key: `participant-${member.user_id}`,
      userId: member.user_id,
      nameAr: member.profile?.full_name_ar ?? null,
      nameEn: member.profile?.full_name_en ?? null,
      avatarUrl: member.profile?.avatar_url ?? null,
      fallbackName: member.profile?.kunya ?? null,
      teamRole: member.team_role,
      position: member.position,
      activationStatus: "active",
    }));
  }, [footballRoster, isFootball, participantQuery.data]);

  const groups = useMemo(() => ({
    players: displayRoster.filter(({ teamRole }) => teamRole === "starter" || teamRole === "substitute"),
    coaches: displayRoster.filter(({ teamRole }) => teamRole === "coach"),
    managers: displayRoster.filter(({ teamRole }) => teamRole === "manager"),
  }), [displayRoster]);
  const isLoading = isFootball ? footballRosterLoading : participantQuery.isLoading;
  const rosterError = isFootball ? footballRosterError : participantQuery.error;
  const retryRoster = isFootball ? onFootballRosterRetry : () => participantQuery.refetch();

  const row = (member: DisplayMember) => {
    const name = bilingual(member.nameAr, member.nameEn, lang, member.fallbackName ?? t("لاعب", "Athlete"));
    return (
      <li key={member.key} className="flex items-start gap-2.5 py-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[hsl(var(--fawz-midnight))] text-xs font-black text-ink">
          {member.avatarUrl ? <img src={member.avatarUrl} alt="" className="h-full w-full object-cover" /> : (name?.[0] || "?")}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold" dir="auto">{name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-foreground/70">
            {member.position && <span>{positionLabel(sportKey || "", member.position, lang)}</span>}
            {member.activationStatus === "pending" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-semibold">
                <Clock3 className="h-3 w-3" aria-hidden="true" />{t("الحساب لم يُفعّل بعد", "Account not activated yet")}
              </span>
            )}
            {member.activationStatus === "conflict" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
                <CircleAlert className="h-3 w-3" aria-hidden="true" />{t("تحتاج إلى مراجعة الإدارة", "Requires administrator review")}
              </span>
            )}
          </div>
        </div>
        {team?.captain_user_id && team.captain_user_id === member.userId && (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
            <Crown aria-hidden="true" className="h-4 w-4" />{t("القائد", "Captain")}
          </span>
        )}
      </li>
    );
  };

  const group = (id: string, icon: React.ReactNode, label: string, rows: DisplayMember[]) => rows.length > 0 && (
    <section aria-labelledby={id}>
      <h4 id={id} className="mb-1 flex items-center gap-1.5 text-sm font-bold text-foreground/75">
        {icon}{label} · {rows.length}
      </h4>
      <ul className="divide-y">{rows.map(row)}</ul>
    </section>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="flex h-[85dvh] flex-col p-0" dir={dir}>
        <SheetHeader className="border-b px-4 pb-3 pt-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10">
              {team?.crest_url
                ? <img src={team.crest_url} alt="" className="h-full w-full object-cover" />
                : <span className="text-lg font-black text-primary">{team?.name?.[0] || "T"}</span>}
            </div>
            <div className="min-w-0 flex-1 text-start">
              <SheetTitle className="truncate text-base" dir="auto">{team?.name || ""}</SheetTitle>
              <SheetDescription className="mt-0.5 text-xs">
                <Users className="me-1 inline h-3 w-3" aria-hidden="true" />
                {isLoading ? t("جارٍ تحميل القائمة", "Loading roster") : rosterError ? t("القائمة غير متاحة", "Roster unavailable") : <>
                  {groups.players.length} {t("لاعبًا", "players")}
                  {groups.coaches.length ? ` · ${groups.coaches.length} ${t("مدرب", "coach")}` : ""}
                  {groups.managers.length ? ` · ${groups.managers.length} ${t("مدير", "manager")}` : ""}
                </>}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="safe-bottom flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {isLoading ? (
            <div className="space-y-2" aria-label={t("جارٍ تحميل القائمة", "Loading roster")}>{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-12 rounded-md" />)}</div>
          ) : rosterError ? (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-5 text-center">
              <p className="text-sm font-bold">{t("تعذر تحميل قائمة الفريق", "Could not load team roster")}</p>
              <p className="mt-1 text-xs text-foreground/70">{t("تحقق من الاتصال ثم حاول مرة أخرى.", "Check your connection, then try again.")}</p>
              <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => retryRoster?.()}>{t("إعادة المحاولة", "Try again")}</Button>
            </div>
          ) : displayRoster.length === 0 ? (
            <div className="rounded-md bg-muted/70 px-4 py-8 text-center">
              <p className="text-sm font-bold">{t("لا يوجد أعضاء بعد", "No members yet")}</p>
              <p className="mt-1 text-xs text-foreground/70">{t("ستظهر القائمة هنا بعد إضافة أول عضو.", "The roster will appear after the first member is added.")}</p>
            </div>
          ) : (
            <>
              {group(`team-detail-players-${team?.id}`, <Shield className="h-3.5 w-3.5 text-primary" aria-hidden="true" />, t("اللاعبون", "Players"), groups.players)}
              {group(`team-detail-coach-${team?.id}`, <Award className="h-3.5 w-3.5 text-purple-600" aria-hidden="true" />, t("المدرب", "Coach"), groups.coaches)}
              {group(`team-detail-manager-${team?.id}`, <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />, t("المدير", "Manager"), groups.managers)}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default TeamDetailSheet;
