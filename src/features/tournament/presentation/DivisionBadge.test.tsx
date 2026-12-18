import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DivisionBadge } from "./DivisionBadge";

describe("DivisionBadge", () => {
  it.each([
    ["male", "en", "Men"],
    ["female", "en", "Women"],
    ["male", "ar", "رجال"],
    ["female", "ar", "سيدات"],
  ] as const)("renders %s in %s with a text label", (division, lang, label) => {
    render(<DivisionBadge division={division} lang={lang} />);
    expect(screen.getByText(label)).toBeVisible();
  });
});
