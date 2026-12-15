import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Search, UserPlus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { searchPattern } from "@/lib/searchText";

export interface PickedPerson { user_id: string; name: string | null; avatar_url: string | null }

/**
 * Choisir des co-répondants : n'importe quel compte (d'une structure ou freelance), cherché par son nom. Les comptes
 * d'agent n'apparaissent pas. Chaque personne choisie recevra une invitation qu'elle accepte ou refuse.
 */
export function CoResponderPicker({ selected, onAdd, onRemove, excludeIds = [], disabled = false }: {
  selected: PickedPerson[];
  onAdd: (person: PickedPerson) => void;
  onRemove?: (userId: string) => void;
  excludeIds?: string[];
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const term = search.trim();
  const { data: people = [] } = useQuery({
    queryKey: ["co-responder-search", term],
    enabled: term.length >= 2,
    queryFn: async () => {
      const { data } = await (supabase as any).from("profiles").select("user_id, name, avatar_url")
        .filter("name", "imatch", searchPattern(term)).eq("is_agent", false).limit(6);
      return (data ?? []) as PickedPerson[];
    },
  });
  const hidden = new Set([...excludeIds, ...selected.map((p) => p.user_id)]);
  const results = people.filter((p) => !hidden.has(p.user_id));

  return (
    <div className="space-y-2">
      {selected.length > 0 && onRemove && (
        <ul className="flex flex-wrap gap-1.5">
          {selected.map((p) => (
            <li key={p.user_id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 pl-1 pr-1.5 py-0.5 text-xs">
              <Avatar className="h-5 w-5"><AvatarImage src={p.avatar_url ?? undefined} /><AvatarFallback>{(p.name ?? "?").slice(0, 1)}</AvatarFallback></Avatar>
              {p.name}
              <button type="button" className="text-muted-foreground hover:text-foreground" disabled={disabled}
                onClick={() => onRemove(p.user_id)} aria-label={t("needResponse.removePerson", { name: p.name ?? "" })}>
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("needResponse.searchPerson")}
          className="pl-8" disabled={disabled} aria-label={t("needResponse.searchPerson")} />
      </div>
      {term.length >= 2 && (
        results.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("needResponse.noPersonFound")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {results.map((p) => (
              <li key={p.user_id} className="flex items-center gap-2 px-2 py-1.5">
                <Avatar className="h-7 w-7"><AvatarImage src={p.avatar_url ?? undefined} /><AvatarFallback>{(p.name ?? "?").slice(0, 1)}</AvatarFallback></Avatar>
                <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                <Button type="button" size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={disabled}
                  onClick={() => { onAdd(p); setSearch(""); }}>
                  <UserPlus className="h-3.5 w-3.5" /> {t("needResponse.addPerson")}
                </Button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
