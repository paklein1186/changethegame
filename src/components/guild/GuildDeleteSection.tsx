import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

/**
 * Supprimer une guilde (ses administrateurs et les admins de la plateforme) : la fiche est retirée, pas effacée, et
 * un admin de la plateforme peut la restaurer depuis sa page. La base refuse tant que des adhésions ou des sièges
 * payés sont en cours (guard_guild_deletion), pour qu'aucun abonnement ne continue sur une guilde disparue.
 */
export function GuildDeleteSection({ guildId, guildName }: { guildId: string; guildName: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const confirmed = typed.trim() === guildName.trim();

  const remove = async () => {
    setBusy(true);
    const { data, error } = await supabase
      .from("guilds")
      .update({ is_deleted: true, deleted_at: new Date().toISOString() })
      .eq("id", guildId)
      .select("id");
    setBusy(false);
    if (error || !data?.length) {
      toast({ title: t("guildDelete.failed"), description: error?.message ?? t("guildDelete.notAllowed"), variant: "destructive" });
      return;
    }
    toast({ title: t("guildDelete.done") });
    navigate("/explore?tab=entities");
  };

  return (
    <section className="rounded-xl border border-destructive/30 p-4 space-y-3">
      <h3 className="font-display font-semibold text-destructive">{t("guildDelete.title")}</h3>
      <p className="text-sm text-muted-foreground">{t("guildDelete.explain")}</p>
      <label className="text-sm block">
        {t("guildDelete.typeName", { name: guildName })}
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1.5 max-w-sm" />
      </label>
      <Button variant="destructive" size="sm" disabled={!confirmed || busy} onClick={remove}>
        <Trash2 className="h-4 w-4 mr-1" /> {t("guildDelete.button")}
      </Button>
    </section>
  );
}
