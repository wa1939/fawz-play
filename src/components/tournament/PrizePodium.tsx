import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { ListOrdered } from "lucide-react";

export interface PodiumAward {
  award_type: "champion" | "runner_up" | "first_place" | "second_place" | "third_place" | string;
  team?: { name: string | null } | null;
}

interface Props {
  awards?: PodiumAward[];
}

const PrizePodium: React.FC<Props> = ({ awards = [] }) => {
  const { t } = useLanguage();
  const first = awards.find((award) => award.award_type === "champion")
    ?? awards.find((award) => award.award_type === "first_place");
  const second = awards.find((award) => award.award_type === "runner_up")
    ?? awards.find((award) => award.award_type === "second_place");
  const third = awards.find((award) => award.award_type === "third_place");

  const tiers = [
    {
      rank: 2,
      label: t("المركز الثاني", "2nd Place"),
      award: second,
      height: "h-24",
      gradient: "from-slate-200 via-slate-300 to-slate-400",
      ring: "ring-slate-300/60",
      ink: "text-slate-800",
    },
    {
      rank: 1,
      label: t("المركز الأول", "1st Place"),
      award: first,
      height: "h-32",
      gradient: "from-yellow-200 via-amber-300 to-amber-500",
      ring: "ring-amber-300/70",
      ink: "text-amber-950",
    },
    {
      rank: 3,
      label: t("المركز الثالث", "3rd Place"),
      award: third,
      height: "h-20",
      gradient: "from-amber-400 via-amber-600 to-amber-800",
      ring: "ring-amber-600/50",
      ink: "text-amber-50",
    },
  ];

  return (
    <section className="relative overflow-hidden rounded-md border border-border bg-card p-4 shadow-card">
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ background: "radial-gradient(ellipse at center, hsl(var(--primary)/0.08) 0%, transparent 60%)" }}
      />

      <h3 className="relative mb-4 flex items-center gap-2 text-sm font-bold">
        <ListOrdered className="h-4 w-4 text-primary" aria-hidden="true" />
        {t("منصة الترتيب", "Tournament Podium")}
      </h3>

      <div className="relative grid grid-cols-3 items-end gap-2">
        {tiers.map(({ rank, label, award, height, gradient, ring, ink }) => {
          const winner = award?.team?.name?.trim();
          return (
            <div key={rank} className="flex min-w-0 flex-col items-center">
              <div className="mb-2 min-h-[54px] w-full text-center">
                <p className="text-[10px] font-semibold text-muted-foreground">{label}</p>
                <p
                  className={`mt-1 truncate text-[11px] font-bold ${winner ?"text-foreground" : "italic text-muted-foreground/60"}`}
                  dir="auto"
                >
                  {winner || t("لم يُحدد بعد", "TBD")}
                </p>
              </div>

              <div
                className={`relative flex w-full flex-col items-center justify-start overflow-hidden rounded-t-xl pt-3 shadow-elevated ring-1 ${gradient} ${height} ${ring}`}
              >
                <div className="absolute inset-x-0 top-0 h-1/3" />
                <span className={`relative text-2xl font-black leading-none ${ink}`}>{rank}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default PrizePodium;
