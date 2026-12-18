import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import type { AdminMatchWorkspace } from "@/features/tournament/api/contracts";
import { FixtureControls } from "./FixtureControls";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

const workspace = {
  tournament: { id: "10000000-0000-4000-8000-000000000001", name_ar: "بطولة", name_en: "Tournament", status: "upcoming", rules_code: "generic_league", rules_version: 1, version: 1 },
  capabilities: { groups: false, pots: false, automatic_draw: false, manual_fixtures: true, ranked_event: false, can_update_settings: true, can_start: false, can_finalize: false },
  teams: [], participants: [], pending_invites: 0, unassigned_free_agents: 0, readiness: [], groups: [], fixture_draws: [], matches: [], standings: [], rankings: [],
} as unknown as AdminMatchWorkspace;

function renderControl(value: AdminMatchWorkspace) { const client = new QueryClient(); return render(<QueryClientProvider client={client}><LanguageProvider><FixtureControls workspace={value} /></LanguageProvider></QueryClientProvider>); }

describe("fixture capabilities", () => {
  beforeEach(() => Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } }));
  it("shows manual controls and hides server-disabled draw controls", () => {
    renderControl(workspace);
    expect(screen.getByText("Add manual match")).toBeInTheDocument();
    expect(screen.queryByText("Generate & publish fixtures")).not.toBeInTheDocument();
    expect(screen.queryByText("Pot assignment")).not.toBeInTheDocument();
  });
});
