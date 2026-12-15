/**
 * Gouvernance de la coopérative, en un seul texte (lot 2 de l'audit « À propos », repris au lot 5) : une voix par
 * personne en assemblée générale selon sa part agréée la plus haute, les maisons thématiques pour collèges (trois
 * sièges au plus), le cercle restreint qui agrée les parts et rembourse en cas de refus, l'XP sans aucun droit.
 * Voix et sièges viennent de SHARE_CLASSES et MAX_COLLEGE_SEATS (CollegesNote) ; le nombre de collèges est celui des
 * maisons, compté en base.
 */
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { CollegesNote } from "@/components/shares/CollegesNote";
import { votesByClass } from "@/lib/shareClassFacts";

/** Nombre de maisons thématiques (non supprimées), donc de collèges ; null tant qu'il n'est pas connu. */
function useCollegeCount(): number | null {
  const { data } = useQuery({
    queryKey: ["college-houses-count"],
    staleTime: 300_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("topics").select("id", { count: "exact", head: true }).eq("is_deleted", false);
      if (error) throw error;
      return count ?? null;
    },
  });
  return typeof data === "number" && data > 0 ? data : null;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="font-display font-semibold text-foreground">{title}</h3>
      {children}
    </div>
  );
}

export function CooperativeGovernance() {
  const { t } = useTranslation();
  const colleges = useCollegeCount();

  return (
    <div className="space-y-6">
      <Block title={t("cooperativeGovernance.assembly")}>
        <p className="text-sm text-muted-foreground leading-relaxed">{t("cooperativeGovernance.assemblyP", votesByClass())}</p>
      </Block>

      <Block title={t("cooperativeGovernance.colleges")}>
        {colleges !== null && (
          <p className="text-sm text-muted-foreground leading-relaxed">{t("cooperativeGovernance.collegesCount", { count: colleges })}</p>
        )}
        <CollegesNote />
      </Block>

      <Block title={t("cooperativeGovernance.circle")}>
        <p className="text-sm text-muted-foreground leading-relaxed">{t("cooperativeGovernance.circleP")}</p>
      </Block>

      <Block title={t("cooperativeGovernance.xp")}>
        <p className="text-sm text-muted-foreground leading-relaxed">{t("cooperativeGovernance.xpP")}</p>
      </Block>
    </div>
  );
}
