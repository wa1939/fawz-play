import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TournamentError } from "../api/errors";
import { AsyncContent } from "./AsyncContent";

describe("AsyncContent", () => {
  it("distinguishes loading, error, forbidden, empty and populated", () => {
    const { rerender } = render(<AsyncContent loading data={undefined}>{() => "ready"}</AsyncContent>);
    expect(screen.getByLabelText ? document.querySelector('[aria-busy="true"]') : null).toBeTruthy();
    const retry = vi.fn();
    rerender(<AsyncContent loading={false} error={new Error("offline")} data={undefined} onRetry={retry}>{() => "ready"}</AsyncContent>);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
    rerender(<AsyncContent loading={false} error={new TournamentError("FORBIDDEN", "x", false)} data={undefined}>{() => "ready"}</AsyncContent>);
    expect(screen.getByText(/don’t have access/)).toBeInTheDocument();
    rerender(<AsyncContent loading={false} data={[]} isEmpty={(v) => v.length === 0} emptyView={<p>No matches yet</p>}>{() => "ready"}</AsyncContent>);
    expect(screen.getByText("No matches yet")).toBeInTheDocument();
    rerender(<AsyncContent loading={false} data={[1]} isEmpty={(v) => v.length === 0}>{() => <p>ready</p>}</AsyncContent>);
    expect(screen.getByText("ready")).toBeInTheDocument();
  });
});
