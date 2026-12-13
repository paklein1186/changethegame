import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ResponsiveSettingsNav } from "../ResponsiveSettingsNav";

describe("ResponsiveSettingsNav", () => {
  it("folds the list behind the current section on phones and closes once a section is chosen", () => {
    render(
      <ResponsiveSettingsNav current="Site web">
        <button type="button">Profil</button>
        <button type="button">Site web</button>
      </ResponsiveSettingsNav>,
    );
    const toggle = screen.getByRole("button", { expanded: false });
    const list = screen.getByText("Profil").parentElement!;
    expect(list.className).toContain("hidden");
    expect(list.className).toContain("md:block");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(list.className).not.toMatch(/(^| )hidden( |$)/);
    fireEvent.click(screen.getByText("Profil"));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});
