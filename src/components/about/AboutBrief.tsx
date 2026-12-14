import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight, Sprout, Landmark, HandHelping, Building2, Compass,
  Users, Target, Wrench, BookOpen, MapPin, Bot,
} from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { LandingStatBar } from "@/components/landing/LandingStatBar";
import { HOME_DOORS, type HomeDoorKey } from "@/lib/homeDoors";
import { ABOUT_OFFERINGS, ABOUT_CARRIER_LINKS, TROIS_TIERS_PATH, type AboutOfferingKey } from "@/lib/aboutContent";
import { USE_CASES } from "@/lib/useCases";
import { setPosture } from "@/lib/posture";

const DOOR_ICONS: Record<HomeDoorKey, typeof Sprout> = {
  initiative: Sprout,
  territory: Landmark,
  contributor: HandHelping,
  organization: Building2,
  explorer: Compass,
};

const OFFERING_ICONS: Record<AboutOfferingKey, typeof Sprout> = {
  guilds: Users,
  quests: Target,
  services: Wrench,
  methodologies: BookOpen,
  territories: MapPin,
  assistant: Bot,
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/**
 * « À propos › En bref » : ce qu'est changethegame, pour qui (les cinq portes de la home), ce qu'on y trouve
 * aujourd'hui, la preuve (Trois-Tiers et les chiffres en direct) et qui la porte. Fait pour un onglet du hub
 * `/about` ; avec `embedded={false}`, il s'affiche seul dans la page.
 * Les deux phrases de tête sont celles de `purposePage` : un seul texte de référence.
 */
export function AboutBrief({ embedded = true }: { embedded?: boolean }) {
  const { t } = useTranslation();

  const content = (
    <article className="max-w-3xl mx-auto space-y-12">
      <header>
        <h1 className={embedded ? "font-display text-2xl font-bold mb-2" : "font-display text-3xl font-bold mb-2"}>
          {t("aboutBrief.title")}
        </h1>
        <p className="text-muted-foreground">{t("aboutBrief.subtitle")}</p>
      </header>

      <Section title={t("aboutBrief.whatTitle")}>
        <div className="space-y-3 text-lg leading-relaxed">
          <p>{t("purposePage.vision")}</p>
          <p className="font-medium">{t("purposePage.purpose")}</p>
        </div>
      </Section>

      <Section title={t("aboutBrief.forWhomTitle")}>
        <p className="text-muted-foreground">{t("aboutBrief.forWhomLead")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {HOME_DOORS.map((d) => {
            const Icon = DOOR_ICONS[d.key];
            return (
              <Link
                key={d.key}
                to={d.to}
                onClick={() => setPosture(d.posture)}
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <span className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-semibold leading-snug">
                    {t(`metaHome.doors.${d.key}.title`)}
                    <ArrowRight className="h-3.5 w-3.5 text-primary transition-transform group-hover:translate-x-0.5" />
                  </span>
                  <span className="block text-sm text-muted-foreground mt-1">{t(`metaHome.doors.${d.key}.desc`)}</span>
                </span>
              </Link>
            );
          })}
        </div>
        <div className="pt-2">
          <p className="text-sm font-medium mb-2">{t("aboutBrief.useCasesLabel")}</p>
          <ul className="flex flex-wrap gap-2">
            {USE_CASES.map((c) => (
              <li key={c.code}>
                {c.door ? (
                  <Link
                    to={c.door}
                    className="inline-block rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-xs text-primary hover:bg-primary/10"
                  >
                    {t(`useCases.cases.${c.code}`)}
                  </Link>
                ) : (
                  <span className="inline-block rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                    {t(`useCases.cases.${c.code}`)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground mt-2">{t("aboutBrief.useCasesNote")}</p>
        </div>
      </Section>

      <Section title={t("aboutBrief.offeringsTitle")}>
        <div className="grid gap-3 sm:grid-cols-2">
          {ABOUT_OFFERINGS.map((o) => {
            const Icon = OFFERING_ICONS[o.key];
            return (
              <Link
                key={o.key}
                to={o.to}
                className="group flex items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <Icon className="h-5 w-5 shrink-0 text-primary mt-0.5" />
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug">{t(`aboutBrief.offerings.${o.key}.title`)}</span>
                  <span className="block text-sm text-muted-foreground mt-1">{t(`aboutBrief.offerings.${o.key}.desc`)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </Section>

      <Section title={t("aboutBrief.proofTitle")}>
        <p className="text-muted-foreground leading-relaxed">{t("metaHome.storyShort")}</p>
        <Link to={TROIS_TIERS_PATH} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          {t("aboutBrief.proofCta")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <div className="rounded-xl border border-border bg-muted/30 px-4 pt-4">
          <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("aboutBrief.liveTitle")}</p>
          <LandingStatBar />
        </div>
      </Section>

      <Section title={t("aboutBrief.carrierTitle")}>
        <p className="text-muted-foreground">{t("aboutBrief.carrierText")}</p>
        <div className="flex flex-wrap gap-4">
          {ABOUT_CARRIER_LINKS.map((l) => (
            <Link key={l.key} to={l.to} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              {t(`aboutBrief.carrierLinks.${l.key}`)} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ))}
        </div>
      </Section>
    </article>
  );

  if (embedded) return content;
  return (
    <PageShell>
      <div className="py-8 px-4">{content}</div>
    </PageShell>
  );
}

export default AboutBrief;
