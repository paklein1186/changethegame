import { Link } from "react-router-dom";
import { ArrowRight, Bot, Euro } from "lucide-react";
import { ContentPageShell, ContentCTA } from "@/components/ContentPageShell";
import { useTranslation } from "react-i18next";
import { CURRENCIES, ECONOMY_PATH, HOW_IT_WORKS_STEPS } from "@/lib/aboutContent";

function Box({ icon: Icon, title, children }: { icon: typeof Bot; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold mb-3 flex items-center gap-2">
        <Icon className="h-5 w-5 text-primary" /> {title}
      </h2>
      <div className="text-muted-foreground leading-relaxed space-y-3">{children}</div>
    </section>
  );
}

/**
 * « Comment ça marche » (audit À propos, lot 4) : six étapes sur les objets réels (portes, guildes, quêtes et
 * besoins, compétences devenues services, méthodologies, contribution et clôture), puis « Votre assistant IA »
 * et « Qui paie quoi » avec le tableau des monnaies, l'euro d'abord. `embedded` pour l'onglet du hub `/about`.
 */
export default function HowItWorksPage({ embedded }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const h = (key: string) => t(`howItWorksV2.${key}`);

  return (
    <ContentPageShell embedded={embedded} title={h("title")} subtitle={h("subtitle")}>
      <ol className="space-y-6">
        {HOW_IT_WORKS_STEPS.map((step, i) => (
          <li key={step} className="flex gap-4">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
            >
              {i + 1}
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold leading-snug">{h(`steps.${step}.title`)}</h2>
              <p className="text-muted-foreground leading-relaxed mt-1">{h(`steps.${step}.text`)}</p>
            </div>
          </li>
        ))}
      </ol>

      <Box icon={Bot} title={h("assistant.title")}>
        <p>{h("assistant.connector")}</p>
        <p>{h("assistant.dossier")}</p>
        <p>{h("assistant.update")}</p>
        <Link to="/integrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          {h("assistant.cta")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </Box>

      <Box icon={Euro} title={h("pay.title")}>
        <ul className="list-disc pl-5 space-y-1">
          <li>{h("pay.free")}</li>
          <li>{h("pay.commission")}</li>
          <li>{h("pay.memberships")}</li>
        </ul>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <caption className="text-left font-semibold text-foreground mb-2">{h("pay.tableTitle")}</caption>
            <thead>
              <tr className="border-b border-border text-left text-foreground">
                <th scope="col" className="py-2 pr-3 font-semibold">{h("pay.columns.currency")}</th>
                <th scope="col" className="py-2 pr-3 font-semibold">{h("pay.columns.use")}</th>
                <th scope="col" className="py-2 font-semibold">{h("pay.columns.note")}</th>
              </tr>
            </thead>
            <tbody>
              {CURRENCIES.map((c) => (
                <tr key={c} className="border-b border-border/60 align-top">
                  <th scope="row" className="py-2 pr-3 text-left font-semibold text-foreground whitespace-nowrap">
                    {h(`pay.currencies.${c}.name`)}
                  </th>
                  <td className="py-2 pr-3">{h(`pay.currencies.${c}.use`)}</td>
                  <td className="py-2">{h(`pay.currencies.${c}.note`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>{h("pay.votes")}</p>
        <Link to={ECONOMY_PATH} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          {h("pay.economyCta")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </Box>

      <ContentCTA links={[
        { label: h("cta.guilds"), href: "/explore?tab=guilds" },
        { label: h("cta.quest"), href: "/quests/new" },
        { label: h("cta.integrate"), href: "/integrer" },
      ]} />
    </ContentPageShell>
  );
}
