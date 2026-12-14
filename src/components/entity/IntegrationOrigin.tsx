import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Sparkles, UserCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { SuggestionEntityType } from "@/lib/entityEditSuggestions";

interface Origin { entity_type: string; entity_id: string; awaiting_confirmation: boolean }

/**
 * Fiche créée par un dossier d'intégration (20270117170000) : la mention « Préparé avec un assistant IA » et, pour une
 * guilde, « intégrée par un membre, à confirmer » jusqu'à ce qu'une deuxième personne confirme (décision de PA du
 * 2026-12-10). La guilde reste visible et ouverte pendant ce temps. `integration_origins` ne donne que le type, l'id et
 * l'attente, lisibles par qui voit la fiche ; `confirm_integrated_guild` vérifie qui peut confirmer.
 */
export function IntegrationOrigin({ entityType, entityId, canConfirm = false }: {
  entityType: SuggestionEntityType;
  entityId: string;
  /** Membre de la guilde (ou admin de la plateforme) qui ne l'a pas intégrée lui-même ; la base revérifie. */
  canConfirm?: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const queryKey = ["integration-origin", entityType, entityId];

  const { data: origin } = useQuery({
    queryKey,
    enabled: !!entityId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Origin | null> => {
      const { data, error } = await (supabase as any).from("integration_origins")
        .select("entity_type, entity_id, awaiting_confirmation")
        .eq("entity_type", entityType).eq("entity_id", entityId).maybeSingle();
      // Une base sans la table (migration pas encore appliquée) ne casse pas la page : pas de mention.
      if (error) return null;
      return (data ?? null) as Origin | null;
    },
  });

  if (!origin) return null;
  const awaiting = entityType === "GUILD" && origin.awaiting_confirmation;

  const confirm = async () => {
    setBusy(true);
    const { error } = await (supabase as any).rpc("confirm_integrated_guild", { p_guild_id: entityId });
    setBusy(false);
    if (error) {
      toast.error(t("integrationOrigin.confirmFailed"), { description: error.message });
      return;
    }
    toast.success(t("integrationOrigin.confirmed"));
    qc.invalidateQueries({ queryKey });
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1" title={t("integrationOrigin.aiHint")}>
        <Sparkles className="h-3.5 w-3.5" /> {t("integrationOrigin.ai")}
      </span>
      {awaiting && (
        <span className="inline-flex flex-wrap items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1">
          <UserCheck className="h-3.5 w-3.5" />
          <span>{t("integrationOrigin.awaiting")}</span>
          {canConfirm && (
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={confirm} disabled={busy}>
              {t("integrationOrigin.confirm")}
            </Button>
          )}
        </span>
      )}
    </div>
  );
}
