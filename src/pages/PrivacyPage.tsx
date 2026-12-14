import { useTranslation } from "react-i18next";
import { ContentPageShell } from "@/components/ContentPageShell";
import { LegalSections, type LegalSectionSpec } from "@/components/legal/LegalSections";
import { PRIVACY_EMAIL } from "@/lib/legalEntity";
import { PRIVACY_COOKIES_ANCHOR } from "@/lib/legalRedirects";

/**
 * Politique de confidentialité (mise à jour au lot 6 de l'audit « À propos ») : ce que changethegame garde, qui le
 * voit, combien de temps et comment l'effacer, vérifié dans le code et les migrations le 2026-12-14.
 */
export const PRIVACY_SECTIONS: readonly LegalSectionSpec[] = [
  { id: "who", email: PRIVACY_EMAIL, links: [{ to: "/legal?tab=mentions", labelKey: "legalHub.tabs.mentions" }] },
  { id: "data" },
  { id: "visibility" },
  { id: "assistant", links: [{ to: "/integrer", labelKey: "privacyPage.integrateLink" }] },
  { id: "signals", links: [{ to: "/me?tab=privacy", labelKey: "privacyPage.signalsLink" }] },
  { id: "skills" },
  { id: "ai" },
  { id: "payments" },
  { id: "notifications", links: [{ to: "/me?tab=notifications", labelKey: "privacyPage.notificationsLink" }] },
  { id: "processors", links: [{ to: "/legal?tab=mentions", labelKey: "privacyPage.processorsLink" }] },
  { id: "retention" },
  { id: "cookies", anchor: PRIVACY_COOKIES_ANCHOR, links: [{ to: "/legal?tab=cookies", labelKey: "legalHub.tabs.cookies" }] },
  { id: "rights", email: PRIVACY_EMAIL, links: [{ to: "/me?tab=account", labelKey: "privacyPage.accountLink" }] },
];

export default function PrivacyPage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  return (
    <ContentPageShell embedded={embedded} title={t("pages.privacy.title")} subtitle={t("pages.privacy.subtitle")}>
      <p className="text-muted-foreground leading-relaxed">{t("privacyPage.intro")}</p>
      <LegalSections ns="privacyPage" sections={PRIVACY_SECTIONS} />
    </ContentPageShell>
  );
}
