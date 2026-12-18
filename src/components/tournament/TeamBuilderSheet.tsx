import React, { useMemo, useState } from "react";
import { Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useLanguage } from "@/contexts/LanguageContext";
import { createRegistrationCommands } from "@/features/tournament/api/registrationCommands";
import { getTournamentErrorMessage } from "@/features/tournament/api/errors";
import { createCaptainTeam } from "@/features/tournament/teamCreation";
import { supabase } from "@/integrations/supabase/client";
import FootballRosterBuilder from "./FootballRosterBuilder";

interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  tournament: any;
  onCreated: () => void;
}

const TeamBuilderSheet: React.FC<Props> = ({ open, onOpenChange, tournament, onCreated }) => {
  const { t, lang } = useLanguage();
  const commands = useMemo(() => createRegistrationCommands(supabase), []);
  const sportKey = tournament?.sport?.key;
  const [teamName, setTeamName] = useState("");
  const [saving, setSaving] = useState(false);

  const isFootball = sportKey === "football";
  const canSubmit = teamName.trim().length > 1 && !saving;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await createCaptainTeam(commands, {
        tournamentId: tournament.id,
        name: teamName.trim(),
        position: null,
      });
      toast.success(t("تم إنشاء الفريق. ادعُ اللاعبين المؤهلين لإكمال القائمة.", "Team created. Invite eligible athletes to complete the roster."));
      await onCreated();
      onOpenChange(false);
      setTeamName("");
    } catch (error) {
      toast.error(getTournamentErrorMessage(error, lang));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="flex h-auto max-h-[92dvh] flex-col p-0">
        <SheetHeader className="border-b px-4 pb-3 pt-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            {t("إنشاء فريق", "Create a team")}
          </SheetTitle>
          <SheetDescription>
            {isFootball
              ? t("سجّل 14 لاعباً ومدرباً ومديراً في عملية واحدة.", "Register 14 players, one coach, and one manager in one flow.")
              : t("أنشئ الفريق، ثم ادعُ اللاعبين المؤهلين.", "Create the team, then invite eligible athletes.")}
          </SheetDescription>
        </SheetHeader>

        {isFootball ? (
          <FootballRosterBuilder
            tournament={tournament}
            onCreated={async () => onCreated()}
            onCancel={() => onOpenChange(false)}
          />
        ) : (
          <>
          <div className="space-y-4 overflow-y-auto px-4 py-5">
          <Input
            aria-label={t("اسم الفريق", "Team name")}
            placeholder={t("اسم الفريق", "Team name")}
            value={teamName}
            onChange={(event) => setTeamName(event.target.value)}
          />

          <p className="rounded-md border border-primary/20 bg-primary/5 p-3 text-xs font-medium text-foreground">
            {t("ستُسجّل قائداً ولاعباً أساسياً للفريق.", "You’ll join as the team captain and a starter.")}
          </p>

          <p className="rounded-md bg-muted/60 p-3 text-xs text-muted-foreground">
            {t(`حجم القائمة المستهدف: ${tournament?.squad_min ?? 1}–${tournament?.squad_max ?? tournament?.team_size ?? 1}. ادعُ اللاعبين المؤهلين بعد إنشاء الفريق.`, `Target roster: ${tournament?.squad_min ?? 1}–${tournament?.squad_max ?? tournament?.team_size ?? 1}. Invite eligible athletes after creating the team.`)}
          </p>
          </div>

          <div className="safe-bottom flex gap-2 border-t bg-background p-4">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
              <X className="me-1 h-4 w-4" />{t("إلغاء", "Cancel")}
            </Button>
            <Button onClick={submit} disabled={!canSubmit} className="flex-[2]">
              <Users className="me-1 h-4 w-4" />
              {saving ? t("جارٍ الإنشاء...", "Creating...") : t("إنشاء الفريق", "Create team")}
            </Button>
          </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default TeamBuilderSheet;
