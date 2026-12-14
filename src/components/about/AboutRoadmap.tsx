import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ContentPageShell } from "@/components/ContentPageShell";
import { IdeaBox } from "@/components/about/IdeaBox";
import { ROADMAP_SECTIONS, roadmapMonthLabel, type RoadmapItem } from "@/lib/roadmap";

function Item({ item, language }: { item: RoadmapItem; language: string }) {
  const { t } = useTranslation();
  return (
    <li className="space-y-1">
      {item.date && (
        <time dateTime={item.date} className="block text-xs font-semibold uppercase tracking-wide text-primary">
          {roadmapMonthLabel(item.date, language)}
        </time>
      )}
      <h3 className="font-display text-base font-semibold text-foreground">{t(`roadmap.items.${item.key}.title`)}</h3>
      <p className="text-muted-foreground leading-relaxed">{t(`roadmap.items.${item.key}.text`)}</p>
      {item.to && (
        <Link to={item.to} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          {t("roadmap.see")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </li>
  );
}

/**
 * À propos › Feuille de route (lot 7 de l'audit « À propos ») : Récemment (daté), En cours, Ensuite (sans date),
 * lus dans `src/lib/roadmap.ts`, puis la boîte à idées réservée aux comptes. Remplace « Feuille de route » et
 * « Et après ? ».
 */
export default function AboutRoadmap({ embedded }: { embedded?: boolean }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.startsWith("fr") ? "fr" : "en";

  return (
    <ContentPageShell embedded={embedded} title={t("roadmap.title")} subtitle={t("roadmap.subtitle")}>
      {ROADMAP_SECTIONS.map((section) => (
        <section key={section.key} aria-labelledby={`roadmap-${section.key}`} className="space-y-4">
          <h2 id={`roadmap-${section.key}`} className="font-display text-xl font-semibold">
            {t(`roadmap.sections.${section.key}`)}
          </h2>
          {section.key === "next" && <p className="text-sm text-muted-foreground">{t("roadmap.nextNote")}</p>}
          <ul className="space-y-5 border-l border-border pl-4">
            {section.items.map((item) => <Item key={item.key} item={item} language={language} />)}
          </ul>
        </section>
      ))}
      <IdeaBox />
    </ContentPageShell>
  );
}
