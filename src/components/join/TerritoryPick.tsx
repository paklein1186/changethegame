import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { MapPin, X } from "lucide-react";
import { AddTerritoryDialog } from "@/components/AddTerritoryDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDebounce } from "@/hooks/useDebounce";
import { supabase } from "@/integrations/supabase/client";
import { searchPattern } from "@/lib/searchText";

export interface PickedTerritory { id: string; name: string }

/** Choisir un territoire, toujours facultatif : chercher par nom, ou l'ajouter s'il manque. */
export function TerritoryPick({ id, value, onChange, label }: { id: string; value: PickedTerritory | null; onChange: (t: PickedTerritory | null) => void; label?: string }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const term = useDebounce(search.trim(), 300);
  const { data: found = [] } = useQuery({
    queryKey: ["join-territories", term],
    enabled: !value && term.length >= 2,
    queryFn: async () => {
      const { data } = await (supabase as any).from("territories").select("id, name").filter("name", "imatch", searchPattern(term)).eq("is_deleted", false).order("name").limit(8);
      return (data ?? []) as PickedTerritory[];
    },
  });
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label ?? t("joinGuild.territory.label")}</Label>
      {value ? (
        <div className="flex items-center gap-2 text-sm">
          <MapPin className="h-4 w-4 text-primary" /><span className="font-medium">{value.name}</span>
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={t("joinGuild.territory.remove")} onClick={() => onChange(null)}><X className="h-3.5 w-3.5" /></Button>
        </div>
      ) : (
        <>
          <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" placeholder={t("joinGuild.territory.search")} />
          {term.length >= 2 && (
            <div className="flex flex-wrap gap-1.5">
              {found.map((x) => <Button key={x.id} type="button" size="sm" variant="outline" onClick={() => onChange({ id: x.id, name: x.name })}>{x.name}</Button>)}
              <AddTerritoryDialog onCreated={async (newId) => {
                const { data } = await supabase.from("territories").select("id, name").eq("id", newId).maybeSingle();
                if (data) onChange(data);
              }} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
