import { UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { GenderDivision } from "@/features/tournament/api/contracts";

type DivisionBadgeProps = {
  division: GenderDivision;
  lang: "ar" | "en";
  className?: string;
};

export function DivisionBadge({ division, lang, className }: DivisionBadgeProps) {
  const female = division === "female";
  const label = female ? (lang === "ar" ? "سيدات" : "Women") : (lang === "ar" ? "رجال" : "Men");

  return (
    <Badge variant="outline" className={className} aria-label={label}>
      <UserRound aria-hidden="true" className="me-1 h-3.5 w-3.5" />
      {label}
    </Badge>
  );
}
