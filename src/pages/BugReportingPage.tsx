import { useEffect } from "react";
import { Bug } from "lucide-react";
import { ContentPageShell, ContentSection } from "@/components/ContentPageShell";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { OPEN_BUG_REPORT_EVENT } from "@/lib/contactMail";

/**
 * `/bugs` : l'ancien formulaire remerciait sans rien transmettre (audit « À propos », 2026-12-14). La page ouvre la
 * bulle de signalement, qui envoie vraiment le rapport (avec la page et une capture), et garde un bouton pour la rouvrir.
 */
export default function BugReportingPage() {
  const { t } = useTranslation();
  const open = () => window.dispatchEvent(new Event(OPEN_BUG_REPORT_EVENT));
  useEffect(() => { open(); }, []);

  return (
    <ContentPageShell title={t("pages.bugReport.title")} subtitle={t("pages.bugReport.subtitle")}>
      <ContentSection title={t("uiBugReportingPage.reportABug")}>
        <p>{t("uiBugReportingPage.useTheBubble")}</p>
      </ContentSection>
      <Button type="button" onClick={open}><Bug className="h-4 w-4 mr-1.5" /> {t("uiBugReportingPage.openTheBubble")}</Button>
    </ContentPageShell>
  );
}
