import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ContentSection } from "@/components/ContentPageShell";

/**
 * Une section d'un texte légal : titre et paragraphes viennent de `<ns>.sections.<id>.title` et `.body` (une liste de
 * phrases courtes) dans src/i18n ; le code n'ajoute que l'adresse à écrire et les liens internes, jamais du HTML venu
 * d'une traduction.
 */
export interface LegalSectionSpec {
  id: string;
  /** Ancre de la section, quand un autre texte y renvoie. */
  anchor?: string;
  email?: string;
  links?: { to: string; labelKey: string }[];
}

export function LegalSections({ ns, sections }: { ns: string; sections: readonly LegalSectionSpec[] }) {
  const { t } = useTranslation();
  return (
    <>
      {sections.map((s) => {
        const body = t(`${ns}.sections.${s.id}.body`, { returnObjects: true });
        const paragraphs = Array.isArray(body) ? (body as string[]) : [String(body)];
        return (
          <div key={s.id} id={s.anchor} className={s.anchor ? "scroll-mt-24" : undefined}>
            <ContentSection title={t(`${ns}.sections.${s.id}.title`)}>
              {paragraphs.map((p) => <p key={p}>{p}</p>)}
              {s.email && (
                <p>
                  {t("legalTexts.writeTo")}{" "}
                  <a href={`mailto:${s.email}`} className="text-primary hover:underline">{s.email}</a>
                </p>
              )}
              {s.links && s.links.length > 0 && (
                <p className="flex flex-wrap gap-x-4 gap-y-1">
                  {s.links.map((l) => (
                    <Link key={l.to} to={l.to} className="text-primary hover:underline">{t(l.labelKey)}</Link>
                  ))}
                </p>
              )}
            </ContentSection>
          </div>
        );
      })}
    </>
  );
}
