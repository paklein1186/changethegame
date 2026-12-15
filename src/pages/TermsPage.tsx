import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ContentPageShell } from "@/components/ContentPageShell";
import { LegalSections, type LegalSectionSpec } from "@/components/legal/LegalSections";
import { CONTACT_EMAIL } from "@/lib/contactMail";
import { PRIVACY_EMAIL } from "@/lib/legalEntity";

/**
 * Conditions d'utilisation (mises à jour au lot 6 de l'audit « À propos ») : chaque phrase décrit ce que le produit
 * fait aujourd'hui (AGENTS.md, src/lib/mcp, migrations) ; aucune promesse que le code ne tient pas.
 */
export const TERMS_SECTIONS: readonly LegalSectionSpec[] = [
  { id: "about", links: [{ to: "/legal?tab=mentions", labelKey: "legalHub.tabs.mentions" }] },
  { id: "account" },
  { id: "content", links: [{ to: "/legal?tab=rules", labelKey: "legalHub.tabs.rules" }] },
  { id: "assistant", links: [{ to: "/integrer", labelKey: "termsPage.integrateLink" }] },
  { id: "ai" },
  { id: "services" },
  { id: "payments", links: [{ to: "/about?tab=cooperative", labelKey: "termsPage.cooperativeLink" }] },
  { id: "collectives" },
  { id: "liability" },
  { id: "suspension", email: PRIVACY_EMAIL, links: [{ to: "/me?tab=account", labelKey: "privacyPage.accountLink" }] },
  { id: "changes" },
  { id: "contact", email: CONTACT_EMAIL },
];

export default function TermsPage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  return (
    <ContentPageShell embedded={embedded} title={t("pages.terms.title")} subtitle={t("pages.terms.subtitle")}>
      <p className="text-muted-foreground leading-relaxed">
        {t("termsPage.intro")}{" "}
        <Link to="/about?tab=manifesto" className="text-primary hover:underline">{t("termsPage.manifestoLink")}</Link>
      </p>
      <LegalSections ns="termsPage" sections={TERMS_SECTIONS} />
    </ContentPageShell>
  );
}
