import { Link } from "react-router-dom";
import { ContentPageShell, ContentSection } from "@/components/ContentPageShell";
import { CollegesNote } from "@/components/shares/CollegesNote";
import { useTranslation } from "react-i18next";
import { votesByClass } from "@/lib/shareClassFacts";

/**
 * Gouvernance de la coopérative (lot 2 de l'audit « À propos », décisions PA du 2026-12-15) : une voix par personne
 * en assemblée générale selon sa part agréée la plus haute, les maisons thématiques pour collèges, le cercle
 * restreint qui agrée les parts. L'XP mesure la réputation et ne donne aucun droit de gouvernance.
 */
export default function GovernancePage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();

  return (
    <ContentPageShell embedded={embedded} title={t("governancePage.title")} subtitle={t("governancePage.subtitle")}>
      <ContentSection title={t("governancePage.assembly")}>
        <p className="text-muted-foreground mb-3">{t("governancePage.assemblyP", votesByClass())}</p>
        <Link to="/vision?tab=cooperative" className="text-sm text-primary hover:underline">{t("governancePage.shareClassesLink")}</Link>
      </ContentSection>

      <ContentSection title={t("governancePage.colleges")}>
        <CollegesNote />
      </ContentSection>

      <ContentSection title={t("governancePage.circle")}>
        <p className="text-muted-foreground">{t("governancePage.circleP")}</p>
      </ContentSection>

      <ContentSection title={t("governancePage.xp")}>
        <p className="text-muted-foreground">{t("governancePage.xpP")}</p>
      </ContentSection>

      <ContentSection title={t("governancePage.guildGov")}>
        <p className="text-muted-foreground">{t("governancePage.guildGovP")}</p>
      </ContentSection>

      <ContentSection title={t("governancePage.territorialActivation")}>
        <p className="text-muted-foreground">{t("governancePage.territorialActivationP")}</p>
      </ContentSection>

      <ContentSection title={t("governancePage.designPrinciples")}>
        <p className="text-muted-foreground">{t("governancePage.designPrinciplesP")}</p>
      </ContentSection>
    </ContentPageShell>
  );
}
