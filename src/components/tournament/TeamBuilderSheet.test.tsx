import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import TeamBuilderSheet from "./TeamBuilderSheet";

const { createCaptainTeamMock } = vi.hoisted(() => ({ createCaptainTeamMock: vi.fn() }));
vi.mock("@/features/tournament/teamCreation", () => ({ createCaptainTeam: createCaptainTeamMock }));
vi.mock("@/features/tournament/api/registrationQueries", () => ({ fetchFootballRosterCandidates: vi.fn().mockResolvedValue([]) }));
vi.mock("@/features/tournament/api/registrationCommands", () => ({ createRegistrationCommands: () => ({ registerFootballTeam: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

function renderSheet(tournament: Record<string, unknown>, onCreated = vi.fn().mockResolvedValue(undefined)) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><LanguageProvider><TeamBuilderSheet open onOpenChange={vi.fn()} tournament={tournament} onCreated={onCreated} /></LanguageProvider></QueryClientProvider>);
}

describe("TeamBuilderSheet registration policy", () => {
  beforeEach(() => {
    createCaptainTeamMock.mockReset().mockResolvedValue({ id: "30000000-0000-4000-8000-000000000001" });
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } });
  });

  it("creates a non-football captain as a starter without requiring a sport profile", async () => {
    const onCreated = vi.fn().mockResolvedValue(undefined);
    renderSheet({ id: "20000000-0000-4000-8000-000000000001", sport: { key: "padel" }, squad_min: 2, squad_max: 2 }, onCreated);

    expect(screen.getByText(/create the team, then invite eligible athletes/i)).toBeInTheDocument();
    expect(screen.queryByText(/free.agent market/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /coach/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Your position")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Padel Club" } });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    await waitFor(() => expect(createCaptainTeamMock).toHaveBeenCalledWith(expect.anything(), {
      tournamentId: "20000000-0000-4000-8000-000000000001",
      name: "Padel Club",
      position: null,
    }));
  });

  it("routes Football to the complete roster flow without changing generic sports", () => {
    renderSheet({ id: "20000000-0000-4000-8000-000000000001", sport: { key: "football" }, squad_min: 14, squad_max: 16 });
    expect(screen.getByRole("heading", { name: "Team and your role" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Player" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Coach" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Manager" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create team" })).not.toBeInTheDocument();
  });
});
