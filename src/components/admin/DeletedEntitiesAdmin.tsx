import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

/**
 * Guildes et quêtes supprimées, pour les admins de la plateforme : une guilde supprimée n'est plus lisible par
 * personne, sa page ne s'ouvre plus ; on la retrouve et on la restaure ici (deleted_entities, set_entity_deleted).
 */
export function DeletedEntitiesAdmin() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-deleted-entities"],
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc("deleted_entities");
      if (error) throw error;
      return rows ?? [];
    },
  });

  const restore = async (kind: string, id: string) => {
    setBusy(id);
    const { error } = await supabase.rpc("set_entity_deleted", { p_kind: kind, p_id: id, p_deleted: false });
    setBusy(null);
    if (error) { toast({ title: t("deletedEntity.restoreFailed"), description: error.message, variant: "destructive" }); return; }
    toast({ title: t("deletedEntity.restored") });
    qc.invalidateQueries({ queryKey: ["admin-deleted-entities"] });
    qc.invalidateQueries({ queryKey: ["admin-guilds"] });
  };

  if (isLoading) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!data.length) return null;
  return (
    <section className="rounded-xl border border-border p-4 space-y-2">
      <h3 className="text-sm font-semibold">{t("deletedEntity.adminTitle")}</h3>
      <ul className="divide-y divide-border">
        {data.map((e) => (
          <li key={`${e.kind}:${e.id}`} className="flex items-center gap-2 py-2 text-sm">
            <Badge variant="outline" className="text-[11px]">{t(e.kind === "guild" ? "deletedEntity.kindGuild" : "deletedEntity.kindQuest")}</Badge>
            {e.kind === "quest"
              ? <Link to={`/quests/${e.id}`} className="flex-1 min-w-0 truncate hover:underline">{e.name}</Link>
              : <span className="flex-1 min-w-0 truncate">{e.name}</span>}
            {e.deleted_at && <span className="text-xs text-muted-foreground">{new Date(e.deleted_at).toLocaleDateString(i18n.language)}</span>}
            <Button size="sm" variant="outline" className="h-8" disabled={!!busy} onClick={() => restore(e.kind, e.id)}>
              {busy === e.id ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5 mr-1" />}
              {t("deletedEntity.restore")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
