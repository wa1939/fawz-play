import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Search, Trash2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import type { AdminMatchWorkspace } from "@/features/tournament/api/contracts";
import { supabase } from "@/integrations/supabase/client";

export function RegistrationsPanel({ workspace }: { workspace: AdminMatchWorkspace }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const commands = useMemo(() => createRegistrationCommands(supabase), []);
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [reason, setReason] = useState("");
  const isIndividual = workspace.tournament.registration_policy === "individual";

  const teamName = (id: string | null) => workspace.teams.find((team) => team.id === id)?.name ?? null;
  const displayName = (participant: AdminMatchWorkspace["participants"][number]) =>
    t(participant.full_name_ar ?? "", participant.full_name_en ?? "") || participant.full_name_en || participant.full_name_ar || t("غير مسمّى", "Unnamed");

  const rows = workspace.participants
    .map((participant) => ({ participant, name: displayName(participant), team: teamName(participant.team_id) }))
    .filter((row) => `${row.name} ${row.team ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const removal = useMutation({
    retry: false,
    mutationFn: (input: { participantId: string; reason: string }) => commands.adminRemoveRegistration({ tournamentId: workspace.tournament.id, participantId: input.participantId, reason: input.reason }),
    onSuccess: () => {
      toast.success(t("تم حذف التسجيل", "Registration removed"));
      setTarget(null);
      setReason("");
      void queryClient.invalidateQueries({ queryKey: tournamentKeys.adminWorkspace(workspace.tournament.id) });
      void queryClient.invalidateQueries({ queryKey: ["admin-tournaments-index"] });
    },
    onError: () => toast.error(t("تعذر حذف التسجيل. قد تكون هناك مباريات مرتبطة.", "Could not remove the registration. Linked games may exist.")),
  });

  return (
    <section aria-labelledby="registrations-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("التسجيلات", "Registrations")}</p>
          <h3 id="registrations-title" className="text-base font-bold">{t("المسجلون في البطولة", "Registered entrants")}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {t(
              `${workspace.participants.length} مسجل · ${workspace.teams.length} ${isIndividual ? "مشاركة فردية" : "فريق"}. الحد الأقصى: ${workspace.tournament.max_teams ?? "غير محدد"}`,
              `${workspace.participants.length} people · ${workspace.teams.length} ${isIndividual ? "individual entries" : "teams"}. Limit: ${workspace.tournament.max_teams ?? "unlimited"}`,
            )}
          </p>
        </div>
        <div className="relative min-w-[220px] flex-1 md:max-w-xs">
          <Search className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="ps-9" aria-label={t("ابحث عن مسجل", "Search entrant")} placeholder={t("ابحث بالاسم أو الفريق", "Search by name or team")} value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
      </div>

      <div className="divide-y overflow-hidden rounded-md border bg-card">
        {rows.map(({ participant, name, team }) => (
          <div key={participant.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{name}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {team && <span className="truncate">{team}</span>}
                {participant.team_role && <Badge variant="secondary">{participant.team_role}</Badge>}
                {participant.is_free_agent && !participant.team_id && <Badge variant="outline">{t("لاعب حر", "Free agent")}</Badge>}
              </p>
            </div>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setTarget({ id: participant.id, name }); setReason(""); }}>
              <Trash2 className="me-2 h-4 w-4" />{t("حذف التسجيل", "Remove")}
            </Button>
          </div>
        ))}
        {!rows.length && (
          <p className="flex items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
            <UserMinus className="h-4 w-4" />{t("لا يوجد مسجلون مطابقون", "No matching registrations")}
          </p>
        )}
      </div>

      <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open) { setTarget(null); setReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("حذف تسجيل؟", "Remove registration?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(`سيتم إلغاء تسجيل ${target?.name ?? ""} من هذه البطولة، وتُحذف مشاركته الفردية أو مكانه في الفريق. اكتب السبب للسجل.`, `${target?.name ?? ""} will be unregistered from this tournament and their individual entry or squad slot released. Add a reason for the audit log.`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input aria-label={t("سبب الحذف", "Removal reason")} placeholder={t("سبب الحذف", "Removal reason")} value={reason} onChange={(event) => setReason(event.target.value)} />
          <AlertDialogFooter>
            <AlertDialogCancel>{t("إلغاء", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={reason.trim().length === 0 || removal.isPending}
              onClick={(event) => { event.preventDefault(); if (target) removal.mutate({ participantId: target.id, reason: reason.trim() }); }}
            >
              {t("تأكيد الحذف", "Confirm removal")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
