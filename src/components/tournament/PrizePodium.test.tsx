import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PrizePodium, { type PodiumAward } from "./PrizePodium";

let activeLanguage: "ar" | "en" = "en";

vi.mock("@/contexts/LanguageContext", () => ({
  useLanguage: () => ({
    lang: activeLanguage,
    t: (ar: string, en: string) => activeLanguage === "ar" ? ar : en,
  }),
}));

const hostileLegacyTournament = {
  prize_pool_ar: "50000 ريال",
  prize_pool_en: "SAR 50,000 CASH POOL",
  prize_1st_ar: "جائزة نقدية سرية",
  prize_1st_en: "SECRET CASH REWARD",
  prize_2nd_ar: "قسيمة مالية سرية",
  prize_2nd_en: "SECRET VOUCHER REWARD",
  prize_3rd_ar: "مكافأة سرية",
  prize_3rd_en: "SECRET THIRD REWARD",
};

function renderPodium(lang: "ar" | "en", awards: PodiumAward[]) {
  activeLanguage = lang;
  return render(
    <PrizePodium
      awards={awards}
      {...({ tournament: hostileLegacyTournament } as Record<string, unknown>)}
    />,
  );
}

describe("PrizePodium athlete-safe podium", () => {
  it("shows only the three English placements and canonical winners", () => {
    renderPodium("en", [
      { award_type: "champion", team: { name: "Falcons" } },
      { award_type: "runner_up", team: { name: "Wolves" } },
      { award_type: "third_place", team: { name: "Eagles" } },
      { award_type: "mvp", team: { name: "MVP PRIVATE LABEL" } },
      { award_type: "top_scorer", team: { name: "TOP SCORER PRIVATE LABEL" } },
    ]);

    expect(screen.getByText("Tournament Podium")).toBeInTheDocument();
    expect(screen.getByText("1st Place")).toBeInTheDocument();
    expect(screen.getByText("2nd Place")).toBeInTheDocument();
    expect(screen.getByText("3rd Place")).toBeInTheDocument();
    expect(screen.getByText("Falcons")).toBeInTheDocument();
    expect(screen.getByText("Wolves")).toBeInTheDocument();
    expect(screen.getByText("Eagles")).toBeInTheDocument();

    expect(screen.queryByText(/SAR|CASH|REWARD|MVP PRIVATE|TOP SCORER/i)).not.toBeInTheDocument();
  });

  it("shows Arabic placement labels, legacy winners, and TBD without reward copy", () => {
    renderPodium("ar", [
      { award_type: "first_place", team: { name: "الصقور" } },
      { award_type: "second_place", team: { name: "الذئاب" } },
      { award_type: "third_place", team: null },
      { award_type: "mvp", team: { name: "أفضل لاعب سري" } },
    ]);

    expect(screen.getByText("منصة الترتيب")).toBeInTheDocument();
    expect(screen.getByText("المركز الأول")).toBeInTheDocument();
    expect(screen.getByText("المركز الثاني")).toBeInTheDocument();
    expect(screen.getByText("المركز الثالث")).toBeInTheDocument();
    expect(screen.getByText("الصقور")).toBeInTheDocument();
    expect(screen.getByText("الذئاب")).toBeInTheDocument();
    expect(screen.getByText("لم يُحدد بعد")).toBeInTheDocument();

    expect(screen.queryByText(/ريال|جائزة|قسيمة|مكافأة|أفضل لاعب سري/)).not.toBeInTheDocument();
  });
});
