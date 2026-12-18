import { useMemo, useState } from "react";
import { APP_TIMEZONE } from '@/config/app';
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trophy, Wand2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { isoToLocal, localToIso } from "@/lib/appTime";
import { bowlingHeatKeys, bowlingRoundLabel, useBowlingHeats, type BowlingHeat } from "@/features/tournament/api/bowlingHeats";
import type { AdminMatchWorkspace } from "@/features/tournament/api/contracts";

/** Admin control room for bowling: build the ladder of four-bowler heats, schedule each heat, record scores. */
export function BowlingHeatsPanel({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t, lang } = useLanguage();
  const queryClient = useQueryClient();
  const tournamentId = workspace.tournament.id;
  const query = useBowlingHeats(tournamentId);
  const heats = query.data ?? [];
  const names = useMemo(() => new Map(workspace.teams.map((team) => [team.id, team.name])), [workspace.teams]);
  const rounds = heats.reduce((max, heat) => Math.max(max, heat.round), 0);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: bowlingHeatKeys.all(tournamentId) });

  const [planStart, setPlanStart] = useState("");
  const [planGap, setPlanGap] = useState(30);
  const [planLanes, setPlanLanes] = useState(4);

  const generate = useMutation({
    retry: false,
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_generate_bowling_heats", {
        p_tournament_id: tournamentId,
        p_expected_version: workspace.tournament.version,
        p_random_seed: `bowling-${tournamentId}-${Date.now()}`,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("تم إنشاء أشواط البولينج", "Bowling heats created")); void invalidate(); },
    onError: (error: { message?: string }) => toast.error(
      error?.message?.includes("FAWZ_HEATS_ALREADY_PLAYED")
        ? t("لا يمكن إعادة القرعة بعد تسجيل نتيجة أي شوط", "Cannot redraw after any heat result is recorded")
        : error?.message?.includes("FAWZ_NOT_ENOUGH_ENTRANTS")
          ? t("عدد المشاركات غير كافٍ", "Not enough entrants")
          : error?.message?.includes("FAWZ_STALE_VERSION")
            ? t("تم تعديل البطولة من مكان آخر — حدّث الصفحة وأعد المحاولة", "The tournament changed elsewhere — refresh and retry")
            : error?.message?.includes("FAWZ_FORBIDDEN")
              ? t("هذا الإجراء للمشرفين فقط", "Admins only")
              : t("تعذر إنشاء الأشواط", "Could not create heats"),
    ),
  });

  const autoSchedule = useMutation({
    retry: false,
    mutationFn: async () => {
      const start = localToIso(planStart);
      const venue = workspace.tournament.default_venue ?? "";
      if (!venue.trim()) throw new Error("FAWZ_VENUE_REQUIRED");
      const ordered = [...heats].sort((a, b) => a.round - b.round || a.heat_order - b.heat_order);
      for (const [index, heat] of ordered.entries()) {
        const slot = Math.floor(index / Math.max(planLanes, 1));
        const at = new Date(new Date(start).getTime() + slot * planGap * 60_000).toISOString();
        const { error } = await supabase.rpc("admin_update_bowling_heat_logistics", {
          p_heat_id: heat.id,
          p_expected_version: heat.version,
          p_scheduled_at: at,
          p_venue: venue,
          p_venue_address: workspace.tournament.default_venue_address ?? null,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success(t("تم توزيع مواعيد الأشواط", "Heat times applied")); void invalidate(); },
    onError: (error: { message?: string }) => toast.error(
      error?.message?.includes("FAWZ_VENUE_REQUIRED")
        ? t("أضف مكان البطولة في الإعدادات أولًا", "Set the tournament venue in settings first")
        : t("تعذر توزيع المواعيد", "Could not apply the times"),
    ),
  });

  return <section className="space-y-4">
    <div className="rounded-md border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">{t("أشواط البولينج", "Bowling heats")}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t("أربع لاعبات في كل شوط، وتتأهل صاحبة أعلى نتيجة فقط. من يزيد عن العدد يتأهل مباشرة للدور التالي.", "Four bowlers per heat, only the top score advances. Extra entrants get a bye into the next round.")}</p>
        </div>
        <Button size="sm" disabled={generate.isPending} onClick={() => generate.mutate()}>
          <Wand2 className="me-2 h-4 w-4" />{heats.length ? t("إعادة إنشاء القرعة", "Rebuild the ladder") : t("إنشاء القرعة", "Build the ladder")}
        </Button>
      </div>
      {heats.length > 0 && <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <label className="text-xs">{t("بداية أول شوط — بالتوقيت المحلي", "First heat — local time")}<Input type="datetime-local" value={planStart} onChange={(event) => setPlanStart(event.target.value)} /></label>
        <label className="text-xs">{t("دقائق كل شوط", "Minutes per heat")}<Input type="number" min={10} max={240} value={planGap} onChange={(event) => setPlanGap(Number(event.target.value) || 30)} /></label>
        <label className="text-xs">{t("مسارات متزامنة", "Lanes in parallel")}<Input type="number" min={1} max={20} value={planLanes} onChange={(event) => setPlanLanes(Number(event.target.value) || 1)} /></label>
        <Button variant="outline" className="self-end" disabled={!planStart || autoSchedule.isPending} onClick={() => autoSchedule.mutate()}>{autoSchedule.isPending ? t("جارٍ التطبيق…", "Applying…") : t("توزيع المواعيد", "Apply times")}</Button>
      </div>}
    </div>

    {query.isPending && <p role="status" className="text-sm text-muted-foreground">{t("جارٍ التحميل…", "Loading…")}</p>}
    {!query.isPending && !heats.length && <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">{t("لم يتم إنشاء أي شوط بعد", "No heats created yet")}</p>}

    {[...new Set(heats.map((heat) => heat.round))].map((round) => {
      const list = heats.filter((heat) => heat.round === round);
      return <div key={round} className="space-y-2">
        <h4 className="text-sm font-bold">{bowlingRoundLabel(list[0], rounds, lang)} <span className="text-xs font-normal text-muted-foreground">{list.length} {t("شوط", "heats")}</span></h4>
        <div className="grid gap-3 lg:grid-cols-2">
          {list.map((heat) => <HeatCard key={`${heat.id}-${heat.version}`} heat={heat} names={names} onDone={invalidate} venueFallback={workspace.tournament.default_venue ?? ""} addressFallback={workspace.tournament.default_venue_address ?? ""} />)}
        </div>
      </div>;
    })}
  </section>;
}

function HeatCard({ heat, names, onDone, venueFallback, addressFallback }: { heat: BowlingHeat; names: Map<string, string>; onDone: () => void; venueFallback: string; addressFallback: string }) {
  const { t, lang } = useLanguage();
  const [time, setTime] = useState(isoToLocal(heat.scheduled_at));
  const [venue, setVenue] = useState(heat.venue ?? venueFallback);
  const [address, setAddress] = useState(heat.venue_address ?? addressFallback);
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(heat.entries.filter((entry) => entry.team_id).map((entry) => [entry.team_id!, entry.score?.toString() ?? ""])));
  const [winner, setWinner] = useState(heat.winner_team_id ?? "");
  const [note, setNote] = useState(heat.tiebreak_note ?? "");
  const ready = heat.entries.length > 0 && heat.entries.every((entry) => entry.team_id);

  const saveLogistics = useMutation({
    retry: false,
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_update_bowling_heat_logistics", {
        p_heat_id: heat.id,
        p_expected_version: heat.version,
        p_scheduled_at: time ? localToIso(time) : null,
        p_venue: venue,
        p_venue_address: address,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("تم حفظ موعد الشوط", "Heat schedule saved")); onDone(); },
    onError: (error: { message?: string }) => toast.error(error?.message?.includes("FAWZ_VENUE_REQUIRED") ? t("اكتب المكان مع الموعد", "Add a venue with the time") : t("تعذر الحفظ", "Could not save")),
  });

  const submit = useMutation({
    retry: false,
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_submit_bowling_heat_result", {
        p_heat_id: heat.id,
        p_expected_version: heat.version,
        p_scores: heat.entries.filter((entry) => entry.team_id).map((entry) => ({ team_id: entry.team_id, score: Number(scores[entry.team_id!] ?? 0) })),
        p_winner_team_id: winner,
        p_tiebreak_note: note.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(t("تم تسجيل نتيجة الشوط وتأهلت الفائزة", "Heat result saved and the winner advanced")); onDone(); },
    onError: (error: { message?: string }) => {
      const message = error?.message ?? "";
      toast.error(
        message.includes("FAWZ_WINNER_NOT_TOP_SCORE") ? t("الفائزة يجب أن تكون صاحبة أعلى نتيجة", "The winner must hold the highest score")
          : message.includes("FAWZ_TIEBREAK_REASON_REQUIRED") ? t("هناك تعادل — اكتب نتيجة الشوط الفاصل", "Scores are tied — record the tiebreak roll")
            : message.includes("FAWZ_NEXT_HEAT_ALREADY_PLAYED") ? t("الشوط التالي لُعب بالفعل", "The next heat has already been played")
              : message.includes("FAWZ_HEAT_NOT_READY") ? t("الشوط لم يكتمل بمتأهلاته", "The heat is still awaiting qualifiers")
                : t("تعذر تسجيل النتيجة", "Could not save the result"),
      );
    },
  });

  const formatted = heat.scheduled_at
    ? new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIMEZONE }).format(new Date(heat.scheduled_at))
    : t("بدون موعد", "No time set");

  return <article className="rounded-md border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-bold">{t(`شوط ${heat.heat_order}`, `Heat ${heat.heat_order}`)}</span>
      <Badge variant={heat.status === "completed" ? "secondary" : "outline"}>{heat.status === "completed" ? t("مكتمل", "Completed") : t("مجدول", "Scheduled")}</Badge>
      <span className="text-xs text-muted-foreground">{formatted}{heat.venue ? ` · ${heat.venue}` : ""}</span>
    </div>

    <div className="mt-3 grid gap-2 sm:grid-cols-3">
      <label className="text-xs">{t("الموعد", "Time")}<Input type="datetime-local" value={time} onChange={(event) => setTime(event.target.value)} /></label>
      <label className="text-xs">{t("المكان", "Venue")}<Input maxLength={200} value={venue} onChange={(event) => setVenue(event.target.value)} /></label>
      <label className="text-xs">{t("العنوان", "Address")}<Input maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} /></label>
    </div>
    <Button size="sm" variant="outline" className="mt-2" disabled={saveLogistics.isPending} onClick={() => saveLogistics.mutate()}>{t("حفظ الموعد والمكان", "Save time and venue")}</Button>

    <ul className="mt-3 space-y-2">
      {heat.entries.map((entry) => <li key={entry.id} className="flex items-center gap-2">
        <span className="w-4 text-[10px] text-muted-foreground">{entry.lane}</span>
        <span className="min-w-0 flex-1 truncate text-sm" dir="auto">{entry.team_id ? names.get(entry.team_id) ?? t("مشاركة", "Bowler") : t("بانتظار المتأهلة", "Awaiting qualifier")}</span>
        {entry.team_id && <>
          <Input className="w-20" type="number" min={0} max={300} value={scores[entry.team_id] ?? ""} onChange={(event) => setScores((current) => ({ ...current, [entry.team_id!]: event.target.value }))} aria-label={t("النتيجة", "Score")} />
          <Button type="button" size="sm" variant={winner === entry.team_id ? "default" : "outline"} onClick={() => setWinner(entry.team_id!)}><Trophy className="h-3.5 w-3.5" /></Button>
        </>}
      </li>)}
    </ul>

    <Input className="mt-2" placeholder={t("نتيجة الشوط الفاصل (عند التعادل)", "Tiebreak roll note (only if tied)")} value={note} onChange={(event) => setNote(event.target.value)} />
    <Button size="sm" className="mt-2" disabled={!ready || !winner || submit.isPending} onClick={() => submit.mutate()}>
      {submit.isPending ? t("جارٍ الحفظ…", "Saving…") : heat.status === "completed" ? t("تعديل النتيجة", "Correct the result") : t("تسجيل النتيجة", "Save result")}
    </Button>
  </article>;
}
