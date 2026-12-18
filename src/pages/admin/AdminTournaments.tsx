import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, FileSpreadsheet, Loader2, Plus, Save, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import AdminLayout from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { AdminTournamentWorkspace } from "@/features/admin-tournament/AdminTournamentWorkspace";
import { createFixtureCommands } from "@/features/tournament/api/fixtureCommands";
import type { RuleCode, SportRegistrationCapability } from "@/features/tournament/api/contracts";
import { fetchAdminSportRegistrationCapabilities } from "@/features/tournament/api/registrationQueries";
import { supabase } from "@/integrations/supabase/client";
import { isoToLocal, localToIso } from "@/lib/appTime";
import { DivisionBadge } from "@/features/tournament/presentation/DivisionBadge";
import { buildScheduleSheets, downloadScheduleWorkbook, fetchScheduleExportData } from "@/features/admin-tournament/scheduleExport";
import { buildRosterSheets, fetchRosterExportData } from "@/features/admin-tournament/rosterExport";

type TournamentListItem = { id: string; name_ar: string | null; name_en: string | null; status: "upcoming" | "in_progress" | "completed"; registration_open: boolean; gender_division: "male" | "female"; registration_policy: "team_only" | "team_or_free_agent" | "individual"; season_year: number; sport: { key: string; name_ar: string; name_en: string } | null };

const RULE_LABELS: Record<RuleCode, { ar: string; en: string }> = {
  football_balanced_league_playoffs: { ar: "دوري كرة القدم المتوازن", en: "Football balanced league" },
  padel_groups_knockout: { ar: "مجموعات بادل ثم إقصائي", en: "Padel groups + knockout" },
  volleyball_groups_knockout: { ar: "مجموعات طائرة ثم إقصائي", en: "Volleyball groups + knockout" },
  generic_knockout: { ar: "إقصائي عام", en: "Generic knockout" },
  generic_league: { ar: "دوري عام", en: "Generic league" },
  manual_ranked_event: { ar: "ترتيب يدوي", en: "Manual ranked event" },
};

function formatMetaFor(rule: RuleCode) {
  if (rule === "football_balanced_league_playoffs") return { team_count: 18, league_rounds: 5 };
  if (rule === "padel_groups_knockout") return { groups: 4, advance_per_group: 2, target_games: 6, win_by: 2, tiebreak_at: 6, tiebreak_points: 7, deciding_set: "full" };
  if (rule === "volleyball_groups_knockout") return { groups: 4, advance_per_group: 2 };
  if (rule === "manual_ranked_event") return { score_label: "Points" };
  return { score_label: "Score", result_kind: "aggregate", draw_allowed: rule === "generic_league", best_of: 1, advancement_count: rule === "generic_knockout" ? 1 : 0 };
}

export default function AdminTournaments() {
  const { t, lang } = useLanguage();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [divisionFilter, setDivisionFilter] = useState<"all" | "male" | "female">("all");
  const [listSearch, setListSearch] = useState("");
  const tournaments = useQuery({ queryKey: ["admin-tournaments-index"], queryFn: async () => { const { data, error } = await supabase.from("tournaments").select("id,name_ar,name_en,status,registration_open,gender_division,registration_policy,season_year,sport:sports(key,name_ar,name_en)").order("created_at", { ascending: false }); if (error) throw error; return data as unknown as TournamentListItem[]; } });
  const sports = useQuery({ queryKey: ["admin-sport-registration-capabilities"], queryFn: () => fetchAdminSportRegistrationCapabilities(supabase) });
  const exportSchedule = useMutation({
    retry: false,
    mutationFn: async () => {
      const data = await fetchScheduleExportData(supabase);
      const sheets = buildScheduleSheets(data);
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadScheduleWorkbook(sheets, `schedule-${stamp}.xlsx`);
      return sheets.reduce((total, sheet) => total + sheet.rows.length, 0);
    },
    onSuccess: (rows) => toast.success(t(`تم تصدير الجدول (${rows} صفًا)`, `Schedule exported (${rows} rows)`)),
    onError: () => toast.error(t("تعذر تصدير الجدول", "Could not export the schedule")),
  });
  const exportRoster = useMutation({
    retry: false,
    mutationFn: async () => {
      const data = await fetchRosterExportData(supabase);
      const sheets = buildRosterSheets(data);
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadScheduleWorkbook(sheets, `rosters-${stamp}.xlsx`);
      return sheets.reduce((total, sheet) => total + sheet.rows.length, 0);
    },
    onSuccess: (rows) => toast.success(t(`تم تصدير الفرق واللاعبين (${rows} صفًا)`, `Teams exported (${rows} rows)`)),
    onError: () => toast.error(t("تعذر تصدير الفرق", "Could not export the teams")),
  });
  return <AdminLayout><main className="space-y-4 p-3 md:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold md:text-2xl">{t("غرفة تحكم البطولات", "Tournament control room")}</h1><p className="mt-1 text-xs text-muted-foreground md:text-sm">{t("إدارة التسجيل والجدول والمباريات والنتائج من مكان واحد", "Run registration, fixtures, matches and results from one place")}</p></div><div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={exportSchedule.isPending} onClick={() => exportSchedule.mutate()}>{exportSchedule.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="me-2 h-4 w-4" />}{t("تصدير الجدول Excel", "Export schedule (Excel)")}</Button><Button size="sm" variant="outline" disabled={exportRoster.isPending} onClick={() => exportRoster.mutate()}>{exportRoster.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="me-2 h-4 w-4" />}{t("تصدير الفرق واللاعبين", "Export teams & players")}</Button><Button size="sm" onClick={() => setCreating((value) => !value)}>{creating ? <X className="me-2 h-4 w-4" /> : <Plus className="me-2 h-4 w-4" />}{creating ? t("إغلاق", "Close") : t("بطولة جديدة", "New tournament")}</Button></div></header>
    {creating && sports.isPending && <div className="h-24 animate-pulse rounded-md bg-muted" />}
    {creating && sports.isError && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><p>{t("تعذر تحميل إعدادات الرياضات", "Could not load sport capabilities")}</p><Button type="button" variant="outline" size="sm" disabled={sports.isFetching} aria-label={t("إعادة تحميل إعدادات الرياضات", "Retry sport capabilities")} onClick={() => void sports.refetch()}>{t("إعادة المحاولة", "Retry")}</Button></div>}
    {creating && sports.data && <CreateTournamentForm capabilities={sports.data} onCreated={(id) => { setCreating(false); setExpandedId(id); }} />}
    {tournaments.isPending && <div className="h-24 animate-pulse rounded-md bg-muted" />}
    {tournaments.isError && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{t("تعذر تحميل البطولات", "Could not load tournaments")}</p>}
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 rounded-md bg-background/95 px-1 py-2 backdrop-blur"><Input className="h-9 w-full sm:max-w-xs" placeholder={t("ابحث عن بطولة أو رياضة", "Search tournament or sport")} value={listSearch} onChange={(event) => setListSearch(event.target.value)} />{(["all","male","female"] as const).map((value) => <button key={value} onClick={() => setDivisionFilter(value)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${divisionFilter === value ?"bg-primary text-primary-foreground" : "border bg-card"}`}>{value === "all" ? t("الكل", "All") : value === "male" ? t("رجال", "Men") : t("سيدات", "Women")}</button>)}</div>
    <div className="space-y-3">{tournaments.data?.filter((row) => (divisionFilter === "all" || row.gender_division === divisionFilter) && `${row.name_ar ?? ""} ${row.name_en ?? ""} ${row.sport?.name_ar ?? ""} ${row.sport?.name_en ?? ""}`.toLowerCase().includes(listSearch.trim().toLowerCase())).map((tournament) => { const expanded = expandedId === tournament.id; const sportName = tournament.sport ? t(tournament.sport.name_ar, tournament.sport.name_en) : undefined; return <article key={tournament.id} className="overflow-hidden rounded-md border bg-card shadow-sm"><button type="button" className="flex w-full items-center gap-3 p-4 text-start" onClick={(event) => { const card = event.currentTarget.closest("article"); setExpandedId(expanded ? null : tournament.id); if (!expanded) requestAnimationFrame(() => { if (typeof card?.scrollIntoView === "function") card.scrollIntoView({ behavior: "smooth", block: "start" }); }); }} aria-expanded={expanded}><span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-xl"><Trophy className="h-5 w-5 text-primary" /></span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{t(tournament.name_ar ?? "", tournament.name_en ?? "") || sportName || t("بطولة", "Tournament")}</span><span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><DivisionBadge division={tournament.gender_division} lang={lang} /><span>{tournament.status}</span><span>·</span><span>{tournament.registration_open ? t("التسجيل مفتوح", "Registration open") : t("التسجيل مغلق", "Registration closed")}</span></span></span>{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>{expanded && <AdminTournamentWorkspace tournamentId={tournament.id} sportName={sportName} sportKey={tournament.sport?.key} />}</article>; })}</div>
    {!tournaments.isPending && !tournaments.data?.length && <p className="rounded-md border border-dashed p-10 text-center text-sm text-muted-foreground">{t("لا توجد بطولات بعد", "No tournaments yet")}</p>}
  </main></AdminLayout>;
}

function CreateTournamentForm({ capabilities, onCreated }: { capabilities: SportRegistrationCapability[]; onCreated: (id: string) => void }) {
  const { t } = useLanguage(); const queryClient = useQueryClient(); const commands = useMemo(() => createFixtureCommands(supabase), []);
  const [form, setForm] = useState({ name_ar: "", name_en: "", sport_id: capabilities[0]?.sport_id ?? "", max_teams: "", starts_on: "", registration_deadline: "", gender_division: "male" as "male" | "female", season_year: "2026" });
  const selectedCapability = capabilities.find((capability) => capability.sport_id === form.sport_id);
  const isFemaleOnly = selectedCapability?.sport_key === "bowling";
  const policy = selectedCapability?.registration_policy;
  const policyLabel = policy === "team_only" ? t("فريق فقط", "Team only") : policy === "individual" ? t("مشاركة فردية", "Individual") : policy === "team_or_free_agent" ? t("فريق أو لاعب حر", "Team or free player") : t("غير متاح", "Unavailable");
  const ruleLabel = selectedCapability ? RULE_LABELS[selectedCapability.rules_code] : null;
  const mutation = useMutation({ retry: false, mutationFn: () => {
    if (!selectedCapability) throw new Error("Sport capability is required");
    return commands.createTournament({ tournament: { name_ar: form.name_ar, name_en: form.name_en, sport_id: form.sport_id || null, max_teams: form.max_teams ? Number(form.max_teams) : null, starts_on: form.starts_on || null, registration_deadline: form.registration_deadline ? localToIso(form.registration_deadline) : null, gender_division: isFemaleOnly ? "female" : selectedCapability.supports_female ? form.gender_division : "male", season_year: Number(form.season_year) }, rulesCode: selectedCapability.rules_code, formatMeta: formatMetaFor(selectedCapability.rules_code) });
  }, onSuccess: (created) => { toast.success(t("تم إنشاء البطولة", "Tournament created")); void queryClient.invalidateQueries({ queryKey: ["admin-tournaments-index"] }); onCreated(created.id); }, onError: () => toast.error(t("تعذر إنشاء البطولة. راجع الحقول.", "Could not create tournament. Check the fields.")) });
  const valid = Boolean(form.name_ar.trim() || form.name_en.trim()) && Boolean(selectedCapability);
  return <section className="space-y-3 rounded-md border-2 border-primary/20 bg-card p-4"><h2 className="font-semibold">{t("إنشاء بطولة محكومة بالقواعد", "Create a rule-governed tournament")}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Input placeholder={t("الاسم بالعربية", "Arabic name")} value={form.name_ar} onChange={(event) => setForm({ ...form, name_ar: event.target.value })} /><Input placeholder={t("الاسم بالإنجليزية", "English name")} value={form.name_en} onChange={(event) => setForm({ ...form, name_en: event.target.value })} /><select aria-label={t("الرياضة", "Sport")} className="rounded-md border bg-background px-3 py-2 text-sm" value={form.sport_id} onChange={(event) => { const selected = capabilities.find((capability) => capability.sport_id === event.target.value); setForm({ ...form, sport_id: event.target.value, gender_division: selected?.sport_key === "bowling" ? "female" : selected?.supports_female ? form.gender_division : "male" }); }}><option value="">{t("اختر الرياضة", "Select sport")}</option>{capabilities.map((capability) => <option key={capability.sport_id} value={capability.sport_id}>{t(capability.name_ar, capability.name_en)}</option>)}</select><select aria-label={t("فئة البطولة", "Tournament division")} className="rounded-md border bg-background px-3 py-2 text-sm" value={form.gender_division} onChange={(event) => setForm({ ...form, gender_division: event.target.value as "male" | "female" })}>{!isFemaleOnly && <option value="male">{t("رجال", "Men")}</option>}{selectedCapability?.supports_female && <option value="female">{t("سيدات", "Women")}</option>}</select><Input aria-label={t("الموسم", "Season")} type="number" min="2026" max="2100" value={form.season_year} onChange={(event) => setForm({ ...form, season_year: event.target.value })} /><div className="rounded-md border bg-muted/40 px-3 py-2 text-sm"><span className="text-muted-foreground">{t("سياسة التسجيل", "Registration policy")}: </span><strong>{policyLabel}</strong></div><div className="rounded-md border bg-muted/40 px-3 py-2 text-sm"><span className="text-muted-foreground">{t("نظام البطولة", "Tournament format")}: </span><strong>{ruleLabel ? t(ruleLabel.ar, ruleLabel.en) : t("غير متاح", "Unavailable")}</strong></div><Input type="number" min="2" placeholder={t("عدد الفرق", "Maximum teams")} value={form.max_teams} onChange={(event) => setForm({ ...form, max_teams: event.target.value })} /><Input type="date" value={form.starts_on} onChange={(event) => setForm({ ...form, starts_on: event.target.value })} /><Input type="datetime-local" value={form.registration_deadline} onChange={(event) => setForm({ ...form, registration_deadline: event.target.value })} /></div><Button disabled={!valid || mutation.isPending} onClick={() => mutation.mutate()}><Save className="me-2 h-4 w-4" />{t("إنشاء البطولة", "Create tournament")}</Button></section>;
}
