import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, X, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";

export interface ChoosableTerritory { id: string; name: string }

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Les territoires d'une liste qui correspondent à une recherche, sans ceux déjà choisis (au plus `limit`). */
export function searchTerritories(all: ChoosableTerritory[], query: string, chosen: string[], limit = 8): ChoosableTerritory[] {
  const q = fold(query.trim());
  if (!q) return [];
  const taken = new Set(chosen);
  return all
    .filter((t) => !taken.has(t.id) && fold(t.name).includes(q))
    .sort((a, b) => Number(!fold(a.name).startsWith(q)) - Number(!fold(b.name).startsWith(q)) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * Choix de territoires : ceux retenus en pastilles (retirables), et une recherche pour en ajouter. Remplace la
 * liste de tous les territoires de la plateforme, illisible depuis qu'il y en a plusieurs centaines.
 */
export function TerritoryChooser({ territories, selected, onChange, hint }: {
  territories: ChoosableTerritory[];
  selected: string[];
  onChange: (ids: string[]) => void;
  hint?: string;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(territories.map((x) => [x.id, x])), [territories]);
  const found = searchTerritories(territories, query, selected);
  return (
    <div className="space-y-2">
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selected.map((id) => (
            <span key={id} className="flex items-center gap-1.5 rounded-full border border-primary bg-primary px-3 py-1.5 text-sm text-primary-foreground">
              {byId.get(id)?.name ?? "…"}
              <button type="button" onClick={() => onChange(selected.filter((x) => x !== id))} aria-label={t("territoryChooser.remove", { name: byId.get(id)?.name ?? "" })}>
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("territoryChooser.none")}</p>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("territoryChooser.search")} className="pl-9" aria-label={t("territoryChooser.search")} />
      </div>
      {found.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {found.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => { onChange([...selected, x.id]); setQuery(""); }}
                className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:border-foreground/50">
                <Plus className="h-3.5 w-3.5" />{x.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {query.trim() && found.length === 0 && <p className="text-xs text-muted-foreground">{t("territoryChooser.noMatch")}</p>}
    </div>
  );
}
