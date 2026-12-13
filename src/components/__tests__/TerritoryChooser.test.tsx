import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { searchTerritories, TerritoryChooser } from "../TerritoryChooser";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const all = [
  { id: "1", name: "Joigny" }, { id: "2", name: "Bourgogne-Franche-Comté" }, { id: "3", name: "Liège" },
  { id: "4", name: "Côte-d'Or" }, { id: "5", name: "Saint-Julien-du-Sault" },
];

describe("TerritoryChooser", () => {
  it("cherche sans accents ni casse, sans reproposer ceux déjà choisis, en commençant par les débuts de nom", () => {
    expect(searchTerritories(all, "liege", []).map((t) => t.id)).toEqual(["3"]);
    expect(searchTerritories(all, "jo", ["1"])).toEqual([]);
    expect(searchTerritories(all, "co", []).map((t) => t.name)).toEqual(["Côte-d'Or", "Bourgogne-Franche-Comté"]);
    expect(searchTerritories(all, "  ", [])).toEqual([]);
  });

  it("montre les territoires retenus, en retire un et en ajoute un par la recherche", () => {
    const onChange = vi.fn();
    render(<TerritoryChooser territories={all} selected={["1", "2"]} onChange={onChange} />);
    expect(screen.getByText("Joigny")).toBeTruthy();
    expect(screen.queryByText("Liège")).toBeNull();
    fireEvent.click(screen.getAllByLabelText("territoryChooser.remove")[0]);
    expect(onChange).toHaveBeenLastCalledWith(["2"]);
    fireEvent.change(screen.getByLabelText("territoryChooser.search"), { target: { value: "lie" } });
    fireEvent.click(screen.getByText("Liège"));
    expect(onChange).toHaveBeenLastCalledWith(["1", "2", "3"]);
  });
});
