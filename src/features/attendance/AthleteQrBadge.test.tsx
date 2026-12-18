import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AthleteQrBadge } from "./AthleteQrBadge";

const hook = vi.fn();
vi.mock("./useQrToken", () => ({ useQrToken: () => hook() }));

describe("AthleteQrBadge", () => {
  beforeEach(() => Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: () => "en", setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } }));
  it("never renders a permanent identifier when issuance fails", () => {
    hook.mockReturnValue({ token: null, expiresAt: null, error: true, loading: false, retry: vi.fn() });
    const { container } = render(<LanguageProvider><AthleteQrBadge name="Athlete" /></LanguageProvider>);
    expect(screen.getByText(/temporarily unavailable/i)).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("esg:user:");
    expect(container.querySelector("svg")).toBeTruthy();
  });
  it("renders only the issued short-lived token as QR data", () => {
    hook.mockReturnValue({ token: "signed.short-lived.token", expiresAt: Date.now() + 60_000, error: false, loading: false, retry: vi.fn() });
    const { container } = render(<LanguageProvider><AthleteQrBadge name="Athlete" /></LanguageProvider>);
    expect(container.innerHTML).not.toContain("esg:user:");
    expect(screen.getByText(/refreshes automatically/i)).toBeInTheDocument();
  });
});
