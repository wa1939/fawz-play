import { CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import type { RegistrationState, TeamInvite } from "../api/contracts";
import { getTournamentErrorMessageByCode } from "../api/errors";
import { DivisionBadge } from "./DivisionBadge";

const ROLE_LABELS: Record<string, { ar: string; en: string }> = {
  starter: { ar: "كلاعب أساسي", en: "a starter" },
  substitute: { ar: "كلاعب احتياطي", en: "a substitute" },
  captain: { ar: "كقائد فريق", en: "a captain" },
  coach: { ar: "كمدرب", en: "a coach" },
  manager: { ar: "كإداري", en: "a manager" },
};

function roleLabel(role: string, lang: "ar" | "en") {
  return ROLE_LABELS[role]?.[lang] ?? role;
}

export function RegistrationSummary({ state, invites, lang }: { state: RegistrationState; invites: TeamInvite[]; lang: "ar" | "en" }) {
  const pendingInvites = invites.filter((invite) => invite.status === "pending");
  const mode = state.mode === "free_agent" ? (lang === "ar" ? "لاعب حر" : "Free agent") : state.mode === "team" ? (lang === "ar" ? "عضو فريق" : "Team member") : state.mode === "individual" ? (lang === "ar" ? "مشارك فردي" : "Individual entry") : (lang === "ar" ? "غير مسجّل" : "Not registered");
  const policy = state.registrationPolicy === "team_only"
    ? (lang === "ar" ? "التسجيل عبر فريق" : "Team registration")
    : state.registrationPolicy === "team_or_free_agent"
      ? (lang === "ar" ? "فريق أو لاعب حر" : "Team or free player")
      : (lang === "ar" ? "مشاركة فردية" : "Individual registration");
  const retainedOwner = state.managedTeamId !== null && state.teamId !== state.managedTeamId;
  return <div className={`rounded-md border p-4 ${state.registered ?"border-primary/30 bg-primary/5" : "border-border bg-card"}`}>
    <div className="flex items-start gap-3"><CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${state.registered ?"text-primary" : "text-muted-foreground"}`} /><div className="min-w-0 flex-1"><p className="font-bold">{state.registered ? (lang === "ar" ? "أنت مسجّل" : "You’re registered") : (lang === "ar" ? "حالة التسجيل" : "Registration status")}</p><p className="text-sm text-muted-foreground">{mode}</p></div></div>
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <DivisionBadge division={state.genderDivision} lang={lang} />
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1"><ShieldCheck className="h-3.5 w-3.5" />{policy}</span>
      {retainedOwner && <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 font-semibold text-foreground">{lang === "ar" ? "مالك الفريق · خارج القائمة" : "Team owner · not on roster"}</span>}
    </div>
    {state.primaryBlockingCode && <p className="mt-3 rounded-md bg-muted p-3 text-xs text-muted-foreground">{getTournamentErrorMessageByCode(state.primaryBlockingCode, lang)}</p>}
    {pendingInvites.length > 0 && <div className="mt-3 border-t pt-3"><p className="mb-2 flex items-center gap-2 text-xs font-bold"><Mail className="h-3.5 w-3.5" />{lang === "ar" ? "دعوات بانتظار ردك" : "Invitations awaiting your reply"}</p><ul className="space-y-1 text-xs text-muted-foreground">{pendingInvites.map((invite) => <li key={invite.id}>{lang === "ar" ? `دعوة للانضمام ${roleLabel(invite.requested_role, lang)}` : `Invitation to join as ${roleLabel(invite.requested_role, lang)}`}{invite.requested_position ? ` · ${invite.requested_position}` : ""}</li>)}</ul></div>}
  </div>;
}
