import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RegistrationSummary } from "./RegistrationSummary";

describe("RegistrationSummary", () => {
  it("keeps a registered state visible after registration closes", () => {
    render(<RegistrationSummary lang="en" invites={[]} state={{ registered: true, participantId: null, mode: "free_agent", teamId: null, managedTeamId: null, genderDivision: "female", registrationPolicy: "team_or_free_agent", eligible: false, allowedActions: [], blockingCodes: ["REGISTRATION_CLOSED"], primaryBlockingCode: "REGISTRATION_CLOSED" }} />);
    expect(screen.getByText("You’re registered")).toBeInTheDocument();
    expect(screen.getByText("Free agent")).toBeInTheDocument();
    expect(screen.getByText("Women")).toBeInTheDocument();
    expect(screen.getByText("Registration is currently closed.")).toBeInTheDocument();
  });

  it("distinguishes retained team ownership from roster membership", () => {
    render(<RegistrationSummary lang="en" invites={[]} state={{ registered: true, participantId: "10000000-0000-4000-8000-000000000001", mode: "free_agent", teamId: null, managedTeamId: "20000000-0000-4000-8000-000000000001", genderDivision: "male", registrationPolicy: "team_or_free_agent", eligible: true, allowedActions: ["manage_roster"], blockingCodes: [], primaryBlockingCode: null }} />);
    expect(screen.getByText("Free agent")).toBeVisible();
    expect(screen.getByText("Team owner · not on roster")).toBeVisible();
  });
});
