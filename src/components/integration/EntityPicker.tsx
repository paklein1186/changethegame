import { useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/useDebounce";

export type PickKind = "guild" | "company" | "quest";

/** Une fiche trouvée par `search_integration_entities`, avec les droits de la personne. */
export interface PickedEntity {
  kind: PickKind;
  id: string;
  name: string;
  /** Territoire d'une guilde, statut d'une quête. */
  detail: string | null;
  i_am_admin: boolean;
  claimable: boolean;
}

/**
 * « Choisir une autre fiche » (décision de PA du 2026-12-13) : la personne cherche par son nom la guilde, l'organisation
 * ou la quête qu'elle reconnaît, quand celle trouvée n'est pas la bonne ou qu'aucune ne l'a été.
 */
export function EntityPicker({ kinds, onPick, excludeIds = [], label }: {
  kinds: PickKind[];
  onPick: (entity: PickedEntity) => void;
  excludeIds?: string[];
  label?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const query = useDebounce(text.trim(), 300);
  const { data = [], isFetching } = useQuery({
    queryKey: ["integration-entity-search", kinds.join(","), query],
    enabled: open && query.length >= 2,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("search_integration_entities", { p_query: query, p_kinds: kinds });
      if (error) throw error;
      return (data ?? []) as PickedEntity[];
    },
  });
  const results = data.filter((e) => !excludeIds.includes(e.id));

  if (!open) {
    return (
      <Button type="button" variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => setOpen(true)}>
        <Search className="mr-1 h-3.5 w-3.5" />{label ?? t("integrationReview.pick.open")}
      </Button>
    );
  }
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} className="h-8 pl-8 text-sm"
          placeholder={t("integrationReview.pick.placeholder")} aria-label={t("integrationReview.pick.placeholder")}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }} />
        {isFetching && <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />}
      </div>
      {query.length >= 2 && !isFetching && results.length === 0 && (
        <p className="text-xs text-muted-foreground">{t("integrationReview.pick.none")}</p>
      )}
      {results.length > 0 && (
        <ul className="max-h-56 overflow-y-auto rounded-lg border border-border bg-background">
          {results.map((e) => (
            <li key={e.id}>
              <button type="button" className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => { onPick(e); setOpen(false); setText(""); }}>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                {e.detail && <span className="shrink-0 text-xs text-muted-foreground">{e.kind === "quest" ? t(`integrationReview.pick.status.${e.detail}`, e.detail) : e.detail}</span>}
                {kinds.length > 1 && <Badge variant="outline" className="shrink-0 text-[10px]">{t(`integrationReview.pick.kind.${e.kind}`)}</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setOpen(false)}>{t("integrationReview.cancel")}</Button>
    </div>
  );
}
