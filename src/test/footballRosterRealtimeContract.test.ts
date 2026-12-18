import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(resolve("supabase/migrations/20260718210000_football_complete_roster_registration.sql"), "utf8");

describe("Football reservation realtime contract", () => {
  it("keeps raw reservations unpublished and unreadable to authenticated clients", () => {
    expect(migration).not.toMatch(/publication\s+supabase_realtime\s+add\s+table\s+public\.tournament_roster_reservations/i);
    expect(migration).not.toMatch(/grant\s+select\s+on\s+(?:table\s+)?public\.tournament_roster_reservations\s+to\s+authenticated/i);
    expect(migration).toMatch(/revoke all on public\.tournament_roster_reservations[\s\S]*from public,anon,authenticated/i);
  });

  it("emits one safe team version event after an activation conflict is persisted", () => {
    const claim = migration.match(/create or replace function private\.claim_roster_reservations\([\s\S]*?revoke all on function private\.claim_roster_reservations/)?.[0] ?? "";
    expect(claim).toMatch(/exception when others then\s+perform private\.lock_tournament\(v_pending\.tournament_id\);\s+update public\.tournament_roster_reservations[\s\S]*link_status='conflict'[\s\S]*if found then[\s\S]*from public\.tournament_teams team[\s\S]*for update;[\s\S]*update public\.tournament_teams[\s\S]*set version=version\+1/);
  });
});
