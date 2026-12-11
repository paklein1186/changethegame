import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

/** Bandeau d'une guilde ou d'une quête supprimée, vu seulement par un admin de la plateforme, qui peut la restaurer. */
export function DeletedEntityBanner({ table, id, queryKey }: { table: "guilds" | "quests"; id: string; queryKey: unknown[] }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const restore = async () => {
    setBusy(true);
    const { data, error } = await supabase.from(table).update({ is_deleted: false, deleted_at: null }).eq("id", id).select("id");
    setBusy(false);
    if (error || !data?.length) {
      toast({ title: t("deletedEntity.restoreFailed"), description: error?.message, variant: "destructive" });
      return;
    }
    toast({ title: t("deletedEntity.restored") });
    qc.invalidateQueries({ queryKey });
  };

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
      <span>{t(table === "guilds" ? "deletedEntity.guild" : "deletedEntity.quest")}</span>
      <Button size="sm" variant="outline" disabled={busy} onClick={restore}>
        <RotateCcw className="h-4 w-4 mr-1" /> {t("deletedEntity.restore")}
      </Button>
    </div>
  );
}
