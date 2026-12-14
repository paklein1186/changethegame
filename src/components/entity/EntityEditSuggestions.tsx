import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bot, Check, Lightbulb, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  SUGGESTION_FIELDS, suggestionChanges,
  type EntityEditSuggestion, type SuggestionEntityType,
} from "@/lib/entityEditSuggestions";

type Row = EntityEditSuggestion & { name?: string | null };

/**
 * Suggestions de modification en attente sur une fiche, pour ses responsables (20270117170000) : la valeur actuelle à
 * côté de la valeur proposée, puis « Accepter » (écrit avec les droits de la personne, `decide_entity_edit`) ou
 * « Refuser ». La base ne montre ces suggestions qu'à leur autrice et aux responsables de la fiche ; « À traiter »
 * mène ici par `#suggestions`.
 */
export function EntityEditSuggestions({ entityType, entityId, current, canDecide, entityQueryKey }: {
  entityType: SuggestionEntityType;
  entityId: string;
  current: Record<string, unknown>;
  canDecide: boolean;
  entityQueryKey: unknown[];
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { session } = useAuth();
  const me = session?.user?.id;
  const { hash } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fromPending = hash === "#suggestions";
  const queryKey = ["entity-edit-suggestions", entityType, entityId, me];

  // Lue pour qui gère la fiche, ou qui arrive depuis « À traiter » (admins d'une entité qui administre la guilde).
  const { data: rows = [] } = useQuery({
    queryKey,
    enabled: !!me && (canDecide || fromPending),
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await (supabase as any).from("entity_edit_suggestions")
        .select("id, entity_type, entity_id, suggested_by, changes, reason, assistant, created_at")
        .eq("entity_type", entityType).eq("entity_id", entityId).eq("status", "pending").neq("suggested_by", me)
        .order("created_at");
      if (error) throw error;
      const list = (data ?? []) as Row[];
      if (!list.length) return list;
      const { data: people } = await supabase.from("profiles").select("user_id, name").in("user_id", [...new Set(list.map((r) => r.suggested_by))]);
      return list.map((r) => ({ ...r, name: people?.find((p) => p.user_id === r.suggested_by)?.name }));
    },
  });

  useEffect(() => {
    if (fromPending && rows.length) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [fromPending, rows.length]);

  if (!rows.length) return null;

  const decide = async (id: string, accept: boolean) => {
    setBusy(id);
    const { error } = await (supabase as any).rpc("decide_entity_edit", { p_suggestion_id: id, p_accept: accept });
    setBusy(null);
    if (error) {
      toast.error(t("entityEdit.decideFailed"), { description: error.message });
      return;
    }
    toast.success(t(accept ? "entityEdit.accepted" : "entityEdit.declined"));
    qc.invalidateQueries({ queryKey: ["entity-edit-suggestions", entityType, entityId] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
    if (accept) qc.invalidateQueries({ queryKey: entityQueryKey });
  };
  const label = (field: string) =>
    (SUGGESTION_FIELDS as readonly string[]).includes(field) ? t(`entityEdit.fields.${field}`) : field;
  const when = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "long" });

  return (
    <section id="suggestions" ref={ref} className="mb-4 scroll-mt-20 rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3"
      aria-labelledby="entity-edit-suggestions-title">
      <h2 id="entity-edit-suggestions-title" className="flex items-center gap-2 text-sm font-semibold">
        <Lightbulb className="h-4 w-4 text-primary" /> {t("entityEdit.title", { count: rows.length })}
      </h2>
      <p className="text-xs text-muted-foreground">{t("entityEdit.intro")}</p>
      {rows.map((r) => {
        const changes = suggestionChanges(r.changes, current);
        return (
          <article key={r.id} className="rounded-lg border border-border bg-card p-3 space-y-2 text-sm">
            <p className="text-xs text-muted-foreground">
              <Link to={`/users/${r.suggested_by}`} className="font-medium text-foreground hover:underline">{r.name || t("entityEdit.someone")}</Link>
              {" · "}{when(r.created_at)}
              {r.assistant && <span className="ml-1 inline-flex items-center gap-1"><Bot className="h-3 w-3" />{t("entityEdit.viaAssistant", { assistant: r.assistant })}</span>}
            </p>
            {r.reason && <p className="break-words italic">{t("entityEdit.reason", { reason: r.reason })}</p>}
            {changes.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("entityEdit.alreadyApplied")}</p>
            ) : (
              <dl className="space-y-2">
                {changes.map((c) => (
                  <div key={c.field}>
                    <dt className="text-xs font-medium">{label(c.field)}</dt>
                    <dd className="grid gap-1 sm:grid-cols-2">
                      <span className="rounded bg-muted/60 px-2 py-1 text-xs whitespace-pre-wrap break-words">
                        <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">{t("entityEdit.current")}</span>
                        {c.before ?? <em className="text-muted-foreground">{t("entityEdit.empty")}</em>}
                      </span>
                      <span className="rounded bg-primary/10 px-2 py-1 text-xs whitespace-pre-wrap break-words">
                        <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">{t("entityEdit.proposed")}</span>
                        {c.after ?? <em className="text-muted-foreground">{t("entityEdit.empty")}</em>}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => decide(r.id, true)} disabled={busy !== null}>
                <Check className="h-4 w-4 mr-1" /> {t("entityEdit.accept")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => decide(r.id, false)} disabled={busy !== null}>
                <X className="h-4 w-4 mr-1" /> {t("entityEdit.decline")}
              </Button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
