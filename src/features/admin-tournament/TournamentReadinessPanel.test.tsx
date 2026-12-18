import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TournamentReadinessPanel } from "./TournamentReadinessPanel";

const language = vi.hoisted(() => ({ current: "en" as "ar" | "en" }));

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (ar: string, en: string) => language.current === "ar" ? ar : en }) }));

describe("TournamentReadinessPanel", () => {
  beforeEach(() => { language.current = "en"; });

  it("puts blocking server checks first and reports their count", () => {
    render(<TournamentReadinessPanel items={[
      { code: "FIXTURE_LOGISTICS_MISSING", severity: "warning", entity_type: "match", entity_id: "10000000-0000-4000-8000-000000000001", details: {} },
      { code: "REGISTRATION_STILL_OPEN", severity: "blocker", entity_type: "tournament", entity_id: null, details: {} },
    ]} />);
    expect(screen.getByText("1 blockers")).toBeInTheDocument();
    const messages = screen.getAllByText(/Close registration before starting|A match needs a time and venue/);
    expect(messages[0]).toHaveTextContent("Close registration before starting");
  });

  it("shows a clear ready state when the server reports no issues", () => {
    render(<TournamentReadinessPanel items={[]} />);
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("No readiness blockers reported")).toBeInTheDocument();
  });

  it("renders structured Football composition values in English and Arabic", () => {
    const item = {
      code: "FOOTBALL_ROSTER_COMPOSITION",
      severity: "blocker" as const,
      entity_type: "team",
      entity_id: "10000000-0000-4000-8000-000000000002",
      details: { players: 12, players_required: 14, coaches: 1, coaches_required: 1, managers: 0, managers_required: 1, total: 13, total_required: 16 },
    };
    const { rerender } = render(<TournamentReadinessPanel items={[item]} />);
    expect(screen.getByText("Players 12/14 · Coach 1/1 · Manager 0/1")).toBeInTheDocument();

    language.current = "ar";
    rerender(<TournamentReadinessPanel items={[item]} />);
    expect(screen.getByText("اللاعبون 12/14 · المدرب 1/1 · المدير 0/1")).toBeInTheDocument();
  });

  it("uses safe fallback copy instead of exposing an unknown backend message", () => {
    render(<TournamentReadinessPanel items={[{
      code: "relation tournament_participants does not exist",
      severity: "blocker",
      entity_type: "team",
      entity_id: null,
      details: { message: "permission denied for table profiles" },
    }]} />);

    expect(screen.getByText("Readiness check requires attention")).toBeInTheDocument();
    expect(screen.queryByText(/relation tournament_participants|permission denied/)).not.toBeInTheDocument();
  });
});
