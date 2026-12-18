import type { Lang } from "@/lib/format";

const localized = (value: string | null | undefined, lang: Lang, values: Record<string, [string, string]>) => {
  const pair = value ? values[value] : undefined;
  return pair ? pair[lang === "ar" ? 0 : 1] : (lang === "ar" ? "غير محدد" : "Not specified");
};

export const stageLabel = (value: string | null | undefined, lang: Lang) => localized(value, lang, {
  league: ["الدوري", "League"], group: ["دور المجموعات", "Group stage"], play_in: ["الملحق", "Play-in"],
  round_of_32: ["دور الـ32", "Round of 32"], round_of_16: ["دور الـ16", "Round of 16"], quarterfinal: ["ربع النهائي", "Quarterfinal"],
  semifinal: ["نصف النهائي", "Semifinal"], final: ["النهائي", "Final"], manual: ["مباراة خاصة", "Special match"],
});

export const qualificationLabel = (value: string | null | undefined, lang: Lang) => localized(value, lang, {
  pending_tiebreak: ["بانتظار حسم التعادل", "Pending tiebreak"], direct_quarterfinal: ["تأهل مباشر لربع النهائي", "Direct to quarterfinal"],
  play_in: ["الملحق", "Play-in"], qualified: ["متأهل", "Qualified"], eliminated: ["خارج المنافسة", "Eliminated"],
});

export const tournamentStatusLabel = (value: string | null | undefined, lang: Lang) => localized(value, lang, {
  upcoming: ["قادمة", "Upcoming"], in_progress: ["جارية", "In progress"], completed: ["انتهت", "Completed"],
});
