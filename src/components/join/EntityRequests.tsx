import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

interface Request { kind: "badge" | "details"; id: string; person: string | null; entity_name: string | null; territory_name: string | null; org_kind: string | null }

/** Badges demandés et fiches à compléter que la personne connectée peut décider : la base choisit lesquels. */
export function EntityRequests({ guildId, userId, onDecided }: { guildId: string; userId: string; onDecided?: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const db = supabase as any; // fonctions de l'étape 4, absentes des types générés
  const { data: requests = [], refetch } = useQuery({
    queryKey: ["entity-requests", guildId, userId],
    queryFn: async () => {
      const { data } = await db.rpc("entity_requests", { p_guild_id: guildId });
      return (data ?? []) as Request[];
    },
  });
  if (!requests.length) return null;

  const decide = async (r: Request, accept: boolean) => {
    setBusyId(r.id);
    const { error } = await db.rpc(r.kind === "badge" ? "decide_affiliation" : "decide_entity_suggestion", { p_id: r.id, p_accept: accept });
    setBusyId(null);
    toast(error ? { title: t("entityRequests.failed"), variant: "destructive" } : { title: t(accept ? "entityRequests.accepted" : "entityRequests.refused") });
    refetch();
    onDecided?.();
  };

  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-semibold">{t("entityRequests.title")}</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
            <p className="min-w-0 flex-1 basis-60 break-words">
              {t(`entityRequests.${r.kind}`, { person: r.person ?? t("entityRequests.someone"), entity: r.entity_name ?? "" })}
              {r.kind === "details" && <span className="block text-xs text-muted-foreground">{[r.org_kind && t(`joinGuild.kinds.${r.org_kind}`), r.territory_name].filter(Boolean).join(" · ")}</span>}
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => decide(r, false)}>{t("entityRequests.refuse")}</Button>
              <Button size="sm" disabled={busyId === r.id} onClick={() => decide(r, true)}>{t("entityRequests.accept")}</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
