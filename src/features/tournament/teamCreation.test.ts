import { describe, expect, it, vi } from "vitest";
import { createCaptainTeam } from "./teamCreation";

const tournamentId = "11111111-1111-4111-8111-111111111111";

describe("captain team creation", () => {
  it("creates the captain and team atomically without a free-agent pre-step", async () => {
    const registerForTournament = vi.fn().mockResolvedValue({ id: "participant" });
    const createTeam = vi.fn().mockResolvedValue({ id: "team" });

    await createCaptainTeam(
      { registerForTournament, createTeam },
      { tournamentId, name: "River Paddlers", position: "SINGLES" },
    );

    expect(registerForTournament).not.toHaveBeenCalled();
    expect(createTeam).toHaveBeenCalledWith({
      tournamentId,
      name: "River Paddlers",
      crestUrl: null,
      clubCode: null,
      role: "starter",
      position: "SINGLES",
    });
  });

});
