import { Link } from "react-router-dom";
import { ContentPageShell, ContentSection } from "@/components/ContentPageShell";
import { useTranslation } from "react-i18next";

/**
 * Gouvernance, onglet de l'Économie (/ecosystem?tab=governance) : celle des guildes et des territoires. La gouvernance
 * de la coopérative (assemblée générale, collèges, cercle restreint, XP) a un seul texte, `CooperativeGovernance`,
 * dans À propos › Coopérative (lot 5 de l'audit « À propos ») : cette page y renvoie sans le recopier.
 */
export default function GovernancePage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();

  return (
    <ContentPageShell embedded={embedded} title={t("governancePage.title")} subtitle={t("governancePage.subtitle")}>
      <ContentSection title={t("governancePage.cooperative")}>
        <p className="text-muted-foreground mb-3">{t("governancePage.cooperativeP")}</p>
        <Link to="/about?tab=cooperative" className="text-sm text-primary hover:underline">{t("governancePage.cooperativeLink")}</Link>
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
