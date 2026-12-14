import { useTranslation } from "react-i18next";
import { ContentList, ContentSection } from "@/components/ContentPageShell";

/**
 * Les six valeurs de l'ancien « À propos », placées sous le Manifeste dans le hub `/about` (audit « À propos »,
 * 2026-12-14) : l'ancienne page n'est plus affichée, ses autres sections sont reprises par « En bref ».
 */
export function AboutValues(_props: { embedded?: boolean }) {
  const { t } = useTranslation();
  const values = t("aboutPage.valuesList", { returnObjects: true });
  if (!Array.isArray(values) || values.length === 0) return null;
  return (
    <ContentSection title={t("aboutPage.values")}>
      <ContentList items={values as string[]} />
    </ContentSection>
  );
}

export default AboutValues;
