import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MapPin, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTerritories } from "@/hooks/useSupabaseData";
import { matchesSearch } from "@/lib/searchText";

export type PickedPlace = { id: string; name: string } | null;

/** Un territoire facultatif, cherché parmi ceux du site (lisibles sans compte). */
export function TerritoryPick({ value, onChange, label, missing }: {
  value: PickedPlace;
  onChange: (v: PickedPlace) => void;
  label?: string;
  /** Montré sous la recherche, pour ajouter un territoire absent (il faut un compte). */
  missing?: ReactNode;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const { data: territories = [] } = useTerritories();
  const matches = useMemo(() => {
    const q = search.trim();
    return q ? territories.filter((tr) => matchesSearch(tr.name, q)).slice(0, 6) : [];
  }, [territories, search]);
  return (
    <div className="space-y-2">
      <Label htmlFor="start-territory">{label ?? t("initiativeStart.territoryLabel")}</Label>
      {value ? (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-sm">
          <MapPin className="h-3.5 w-3.5 text-primary" />{value.name}
          <button type="button" onClick={() => onChange(null)} aria-label={t("initiativeStart.removeTerritory")}><X className="h-3.5 w-3.5" /></button>
        </span>
      ) : (
        <>
          <Input id="start-territory" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("initiativeStart.territoryPlaceholder")} autoComplete="off" />
          {matches.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {matches.map((tr) => (
                <li key={tr.id}>
                  <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted/50" onClick={() => { onChange({ id: tr.id, name: tr.name }); setSearch(""); }}>
                    {tr.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {search.trim().length >= 2 && missing}
        </>
      )}
    </div>
  );
}
