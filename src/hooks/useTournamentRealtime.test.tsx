import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tournamentKeys } from "@/features/tournament/api/queryKeys";
import { useTournamentRealtime } from "./useTournamentRealtime";

const { subscriptions, callbacks, removeChannelMock } = vi.hoisted(() => ({
  subscriptions: [] as string[],
  callbacks: new Map<string, () => void>(),
  removeChannelMock: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: () => {
      const channel = {
        on: (_event: string, config: { table: string }, callback: () => void) => {
          subscriptions.push(config.table);
          callbacks.set(config.table, callback);
          return channel;
        },
        subscribe: vi.fn(),
      };
      return channel;
    },
    removeChannel: removeChannelMock,
  },
}));

const tournamentId = "11111111-1111-4111-8111-111111111111";

function RealtimeHarness() {
  useTournamentRealtime({ tournamentId });
  return null;
}

describe("useTournamentRealtime safe roster events", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    subscriptions.length = 0;
    callbacks.clear();
    removeChannelMock.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("never subscribes to raw reservations and invalidates roster consumers from a safe team event", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    render(<QueryClientProvider client={client}><RealtimeHarness /></QueryClientProvider>);

    expect(subscriptions).toContain("tournament_teams");
    expect(subscriptions).toContain("tournament_participants");
    expect(subscriptions).not.toContain("tournament_roster_reservations");

    await act(async () => {
      callbacks.get("tournament_teams")?.();
      vi.advanceTimersByTime(500);
    });
    for (const queryKey of [
      tournamentKeys.roster(tournamentId),
      tournamentKeys.teams(tournamentId),
      tournamentKeys.registration(tournamentId),
      tournamentKeys.readiness(tournamentId),
      tournamentKeys.freeAgents(tournamentId),
      tournamentKeys.adminWorkspace(tournamentId),
    ]) expect(invalidate).toHaveBeenCalledWith({ queryKey });
  });
});
