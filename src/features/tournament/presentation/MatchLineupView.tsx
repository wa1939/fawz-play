import type { PublishedLineup, PublicLineupEntry } from "../api/contracts";
import { bilingual, type Lang } from "@/lib/format";

const groupOrder = ["starter", "substitute", "coach", "manager"] as const;
const labels = {
  starter: { ar: "التشكيلة الأساسية", en: "Starters" },
  substitute: { ar: "البدلاء", en: "Substitutes" },
  coach: { ar: "المدربون", en: "Coaches" },
  manager: { ar: "الإدارة", en: "Managers" },
};

function Player({ entry, lang }: { entry: PublicLineupEntry; lang: Lang }) {
  const name = bilingual(entry.display_name_ar, entry.display_name_en, lang, "Player");
  return <li className="flex items-center gap-3 rounded-md bg-muted/50 p-2.5">
    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 font-bold text-primary">
      {entry.avatar_url ? <img src={entry.avatar_url} alt="" className="h-full w-full object-cover" /> : name[0]}
    </div>
    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold" dir="auto">{entry.shirt_number != null && <span className="me-2 text-muted-foreground">#{entry.shirt_number}</span>}{name}{entry.is_captain && <span className="ms-1" aria-label={lang === "ar" ? "القائد" : "Captain"}>©</span>}</p>{entry.position && <p className="text-[11px] text-muted-foreground">{entry.position}</p>}</div>
  </li>;
}

export function MatchLineupView({ lineups, teams, lang }: { lineups: PublishedLineup[]; teams: Array<{ id: string; name: string }>; lang: Lang }) {
  return <div className="space-y-4">
    {teams.map((team) => {
      const lineup = lineups.find((item) => item.team_id === team.id);
      return <section key={team.id} aria-labelledby={`lineup-${team.id}`} className="rounded-md border bg-card p-4">
        <h3 id={`lineup-${team.id}`} className="font-bold" dir="auto">{team.name}</h3>
        {!lineup ? <p className="mt-3 text-sm text-muted-foreground">{lang === "ar" ? "لم تُنشر التشكيلة بعد" : "Lineup not published yet"}</p>
          : lineup.entries.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">{lang === "ar" ? "نُشرت التشكيلة بدون أسماء" : "Lineup published with no players"}</p>
          : <div className="mt-3 space-y-4">{groupOrder.map((role) => {
            const entries = lineup.entries.filter((entry) => entry.role === role);
            if (!entries.length) return null;
            return <div key={role}><h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{labels[role][lang]}</h4><ul className="space-y-2">{entries.map((entry) => <Player key={entry.id} entry={entry} lang={lang} />)}</ul></div>;
          })}</div>}
      </section>;
    })}
  </div>;
}
