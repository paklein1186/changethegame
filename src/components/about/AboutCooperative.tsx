/**
 * À propos › Coopérative : le seul texte qui fait foi pour le futur sociétaire (lot 5 de l'audit « À propos »,
 * décisions PA du 2026-12-15). Il remplace la page Coopérative, l'onglet coopérative de l'équipe, l'assemblée générale
 * de la page Gouvernance, la partie publique de /shares et l'actionnariat de la page Revenus.
 *
 * 1. Entité et documents : l'émetteur est Poiethic tant que la coopérative n'est pas constituée ; statuts et
 *    règlement d'ordre intérieur publiés à la constitution.
 * 2. Les trois parts (`ShareClassCards`, chiffres de SHARE_CLASSES).
 * 3. Gouvernance (`CooperativeGovernance`, texte partagé).
 * 4. Surplus et dividendes : 40/30/20/10 (TREASURY_ALLOCATION) et tout dividende sont une proposition soumise à
 *    l'assemblée générale, jamais un engagement.
 * 5. Sociétaires : un nombre par classe, sans nom (`cooperative_shareholder_counts`).
 * 6. FAQ de l'investisseur.
 * 7. « Manifester mon intérêt » (l'achat est fermé, `SHARE_PURCHASE_OPEN`) et /shares pour le détail.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ShareClassCards } from "@/components/shares/ShareClassCards";
import { CooperativeGovernance } from "@/components/shares/CooperativeGovernance";
import { ShareholderCounts } from "@/components/shares/ShareholderCounts";
import { ShareInterestButton, SharePurchaseClosedNote } from "@/components/shares/ShareInterestButton";
import { COOPERATIVE_DOCUMENTS, COOPERATIVE_ISSUER } from "@/lib/cooperativeEntity";
import { SHARE_PURCHASE_OPEN } from "@/lib/shareClassFacts";
import { TREASURY_ALLOCATION, TREASURY_POOLS } from "@/lib/xpCreditsConfig";

type FaqItem = { q: string; a: string };

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={`cooperative-${id}`} aria-labelledby={`cooperative-${id}-title`} className="space-y-5 scroll-mt-24">
      <div>
        <h2 id={`cooperative-${id}-title`} className="text-2xl font-display font-semibold text-foreground">{title}</h2>
        {intro && <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function SurplusProposal() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-400">{t("cooperativeSurplus.proposal")}</Badge>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {TREASURY_POOLS.map((pool) => (
          <div key={pool} className="rounded-xl border border-border bg-card p-4 space-y-1" data-testid={`surplus-${pool}`}>
            <p className="text-2xl font-display font-bold text-foreground">{TREASURY_ALLOCATION[pool].percent} %</p>
            <p className="text-sm font-semibold text-foreground">{t(TREASURY_ALLOCATION[pool].labelKey)}</p>
            <p className="text-xs text-muted-foreground">{t(`aboutCooperative.surplus.pools.${pool}`)}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">{t("aboutCooperative.surplus.dividend")}</p>
    </div>
  );
}

export function AboutCooperative() {
  const { t } = useTranslation();
  const faq = t("aboutCooperative.faq.items", { returnObjects: true });
  const faqItems: FaqItem[] = Array.isArray(faq) ? (faq as FaqItem[]) : [];

  return (
    <div className="max-w-3xl mx-auto px-4 space-y-14">
      <header className="space-y-4">
        <Badge variant="outline" className="text-xs tracking-widest uppercase font-mono">{t("aboutCooperative.badge")}</Badge>
        <h2 className="text-3xl font-display font-bold leading-tight text-foreground">{t("aboutCooperative.title")}</h2>
        <p className="text-muted-foreground leading-relaxed">{t("aboutCooperative.lead")}</p>
        {!SHARE_PURCHASE_OPEN && <SharePurchaseClosedNote />}
      </header>

      <Section id="entity" title={t("aboutCooperative.entity.title")}>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {t("aboutCooperative.entity.issuer", { issuer: COOPERATIVE_ISSUER.name })}{" "}
          <Link to={COOPERATIVE_ISSUER.path} className="text-primary hover:underline">{t("aboutCooperative.entity.issuerLink", { issuer: COOPERATIVE_ISSUER.name })}</Link>
        </p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {COOPERATIVE_DOCUMENTS.map((doc) => (
            <li key={doc} className="rounded-xl border border-border bg-card p-4 flex gap-3">
              <FileText className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-foreground">{t(`aboutCooperative.entity.documents.${doc}`)}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{t("aboutCooperative.entity.atConstitution")}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="shares" title={t("aboutCooperative.shares.title")} intro={t("aboutCooperative.shares.intro")}>
        <ShareClassCards />
      </Section>

      <Section id="governance" title={t("aboutCooperative.governance.title")}>
        <CooperativeGovernance />
      </Section>

      <Section id="surplus" title={t("aboutCooperative.surplus.title")} intro={t("aboutCooperative.surplus.intro")}>
        <SurplusProposal />
      </Section>

      <Section id="shareholders" title={t("aboutCooperative.shareholders.title")} intro={t("aboutCooperative.shareholders.intro")}>
        <ShareholderCounts />
      </Section>

      <Section id="faq" title={t("aboutCooperative.faq.title")}>
        <Accordion type="multiple" className="rounded-xl border border-border bg-card px-4">
          {faqItems.map((item, i) => (
            <AccordionItem key={i} value={`faq-${i}`} className={i === faqItems.length - 1 ? "border-b-0" : undefined}>
              <AccordionTrigger className="text-left text-sm font-semibold">{item.q}</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground leading-relaxed">{item.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>

      <section id="cooperative-interest" className="rounded-2xl border border-primary/20 bg-primary/5 p-8 text-center space-y-4">
        <h2 className="text-xl font-display font-bold text-foreground">{t("aboutCooperative.cta.title")}</h2>
        <p className="text-muted-foreground text-sm max-w-md mx-auto">
          {t(SHARE_PURCHASE_OPEN ? "aboutCooperative.cta.descOpen" : "aboutCooperative.cta.descClosed")}
        </p>
        <div className="flex flex-wrap gap-3 justify-center pt-2">
          {SHARE_PURCHASE_OPEN ? (
            <Button asChild className="gap-2">
              <Link to="/shares">{t("shareClasses.B.cta")} <ArrowRight className="h-4 w-4" /></Link>
            </Button>
          ) : (
            <ShareInterestButton />
          )}
          <Button variant="outline" asChild className="gap-2">
            <Link to="/shares">{t("aboutCooperative.cta.details")} <ArrowRight className="h-4 w-4" /></Link>
          </Button>
        </div>
      </section>
    </div>
  );
}

export default AboutCooperative;
