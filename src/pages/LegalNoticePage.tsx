import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ContentPageShell, ContentSection } from "@/components/ContentPageShell";
import { LEGAL_ENTITY, editorRows, type LegalEntity } from "@/lib/legalEntity";

/**
 * Mentions légales : l'éditeur, les adresses de contact, la coopérative en constitution et les prestataires.
 * Tout vient de `LEGAL_ENTITY` (src/lib/legalEntity.ts) ; un champ vide n'est pas rendu.
 */
export default function LegalNoticePage({ embedded, entity = LEGAL_ENTITY }: { embedded?: boolean; entity?: LegalEntity }) {
  const { t } = useTranslation();
  const rows = editorRows(entity);

  return (
    <ContentPageShell embedded={embedded} title={t("legalNotice.title")} subtitle={t("legalNotice.subtitle")}>
      <ContentSection title={t("legalNotice.editorTitle")}>
        <dl className="grid grid-cols-1 sm:grid-cols-[minmax(0,14rem)_1fr] gap-x-6 gap-y-2" data-testid="legal-editor">
          {rows.map((row) => (
            <div key={row.field} className="contents">
              <dt className="font-medium text-foreground">{t(row.labelKey)}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </ContentSection>

      <ContentSection title={t("legalNotice.cooperativeTitle")}>
        <p>{t("legalNotice.cooperativeP", { name: entity.name })}</p>
        <p>
          <Link to="/about?tab=cooperative" className="text-primary hover:underline">{t("legalNotice.cooperativeLink")}</Link>
        </p>
      </ContentSection>

      <ContentSection title={t("legalNotice.contactTitle")}>
        <p>
          {t("legalNotice.contactGeneral")}{" "}
          <a href={`mailto:${entity.contactEmail}`} className="text-primary hover:underline">{entity.contactEmail}</a>
        </p>
        <p>
          {t("legalNotice.contactPrivacy")}{" "}
          <a href={`mailto:${entity.privacyEmail}`} className="text-primary hover:underline">{entity.privacyEmail}</a>
        </p>
      </ContentSection>

      <ContentSection title={t("legalNotice.processorsTitle")}>
        <p>{t("legalNotice.processorsLead")}</p>
        <ul className="space-y-1.5">
          {entity.processors.map((p) => (
            <li key={p.id}>
              <span className="font-medium text-foreground">{p.name}</span> — {t(`legalNotice.processors.${p.id}`)}
            </li>
          ))}
        </ul>
      </ContentSection>
    </ContentPageShell>
  );
}
