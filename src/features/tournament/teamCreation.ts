import type { TeamRole } from "./api/contracts";

type CaptainTeamCommands = {
  registerForTournament?: (input: { tournamentId: string; mode: "free_agent" }) => Promise<unknown>;
  createTeam(input: {
    tournamentId: string;
    name: string;
    crestUrl: null;
    clubCode: null;
    role: TeamRole;
    position: string | null;
  }): Promise<unknown>;
};

export async function createCaptainTeam(
  commands: CaptainTeamCommands,
  input: {
    tournamentId: string;
    name: string;
    position: string | null;
  },
) {
  return commands.createTeam({
    tournamentId: input.tournamentId,
    name: input.name,
    crestUrl: null,
    clubCode: null,
    role: "starter",
    position: input.position,
  });
}
