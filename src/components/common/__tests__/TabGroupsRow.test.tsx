import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { TabGroupsRow } from "@/components/common/TabGroupsRow";

const groups = [
  { key: "tasks", label: "Tâches", tabs: ["tasks"] },
  { key: "more", label: "Plus", tabs: ["starred", "assistant"] },
];

function setup(active: string, onSelect = vi.fn()) {
  render(
    <Tabs value={active} onValueChange={onSelect}>
      <TabGroupsRow groups={groups} subLabels={{ tasks: "Tâches", starred: "Favoris", assistant: "Mon assistant" }} active={active} onSelect={onSelect} ariaLabel="Mon espace" />
      <TabsContent value={active}>contenu</TabsContent>
    </Tabs>,
  );
  return onSelect;
}

describe("TabGroupsRow", () => {
  it("rend les groupes en vrais onglets et relie le panneau au groupe choisi", () => {
    setup("assistant");
    const tab = screen.getByRole("tab", { name: "Plus" });
    expect(tab).toHaveAttribute("aria-selected", "true");
    const panel = screen.getByRole("tabpanel");
    expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
  });

  it("dit le sous-onglet choisi autrement que par la couleur", () => {
    const onSelect = setup("assistant");
    expect(screen.getByRole("button", { name: "Mon assistant" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Favoris" }));
    expect(onSelect).toHaveBeenCalledWith("starred");
  });
});
