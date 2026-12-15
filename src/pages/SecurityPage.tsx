import { ContentPageShell, ContentSection, ContentList } from "@/components/ContentPageShell";
import { useTranslation } from "react-i18next";
import { CONTACT_EMAIL, contactMailto } from "@/lib/contactMail";

export default function SecurityPage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  return (
    <ContentPageShell embedded={embedded} title={t("pages.security.title")} subtitle={t("pages.security.subtitle")}>
      <ContentSection title={t("uiSecurityPage.ourCommitment")}>
        <p>{t("uiSecurityPage.securityIsFoundationalToChangethegameWe")}</p>
      </ContentSection>

      <ContentSection title={t("uiSecurityPage.measuresInPlace")}>
        <ContentList items={[
          t("uiSecurityPage.encryptionInTransitTlsAndAt"),
          t("uiSecurityPage.rowLevelSecurityOnAllDatabase"),
          t("uiSecurityPage.rateLimitingOnAllSensitiveEndpoints"),
          t("uiSecurityPage.roleBasedAccessControlForGuilds"),
          t("uiSecurityPage.secureAuthenticationWithEmailVerification"),
          t("uiSecurityPage.sessionManagementWithAutomaticExpiry"),
          t("uiSecurityPage.softDeleteRestorable"),
        ]} />
      </ContentSection>

      <ContentSection title={t("uiSecurityPage.responsibleDisclosure")}>
        <p>
          {t("uiSecurityPage.ifYouDiscoverAVulnerabilityPlease")}{" "}
          <a href={contactMailto(t("uiSecurityPage.disclosureSubject"), "")} className="text-primary hover:underline">{CONTACT_EMAIL}</a>
          {t("uiSecurityPage.weTakeAllReportsSeriouslyAnd")}
        </p>
      </ContentSection>
    </ContentPageShell>
  );
}
