import { useState } from "react";
import { Mail } from "lucide-react";
import { ContentPageShell, ContentSection } from "@/components/ContentPageShell";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { CONTACT_EMAIL, CONTACT_TYPES, contactMailto, OPEN_BUG_REPORT_EVENT, type ContactType } from "@/lib/contactMail";

/**
 * Contact : le message est préparé dans la messagerie de la personne, qui l'envoie elle-même (l'ancien formulaire
 * remerciait sans rien transmettre). Un bug passe par la bulle de signalement, qui part vraiment.
 */
export default function ContactPage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  useDocumentTitle(embedded ? null : t("pages.contact.title"));
  const [type, setType] = useState<ContactType>("support");
  const [message, setMessage] = useState("");
  const subject = `changethegame — ${t(`contactPage.types.${type}`)}`;

  return (
    <ContentPageShell embedded={embedded} title={t("pages.contact.title")} subtitle={t("pages.contact.subtitle")}>
      <ContentSection title={t("contactPage.reachOut")}>
        <p>{t("contactPage.reachOutP")}</p>
      </ContentSection>

      <div className="space-y-4 max-w-lg">
        <Select value={type} onValueChange={(v) => setType(v as ContactType)}>
          <SelectTrigger aria-label={t("contactPage.typePlaceholder")}><SelectValue /></SelectTrigger>
          <SelectContent>
            {CONTACT_TYPES.map((k) => <SelectItem key={k} value={k}>{t(`contactPage.types.${k}`)}</SelectItem>)}
          </SelectContent>
        </Select>
        {type === "bug" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t("contactPage.bugHint")}</p>
            <Button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_BUG_REPORT_EVENT))}>
              {t("contactPage.openBugReport")}
            </Button>
          </div>
        ) : (
          <>
            <Textarea placeholder={t("contactPage.messagePlaceholder")} value={message} onChange={(e) => setMessage(e.target.value)} rows={5} />
            <Button asChild>
              <a href={contactMailto(subject, message)}><Mail className="h-4 w-4 mr-1.5" /> {t("contactPage.openMail")}</a>
            </Button>
            <p className="text-xs text-muted-foreground">{t("contactPage.mailNote", { email: CONTACT_EMAIL })}</p>
          </>
        )}
      </div>

      <ContentSection title={t("contactPage.otherChannels")}>
        <p>{t("uiContactPage.email")} <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary hover:underline">{CONTACT_EMAIL}</a></p>
      </ContentSection>
    </ContentPageShell>
  );
}
