import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Mail } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { contactMailto } from "@/lib/contactMail";

/**
 * Équipe et réseaux, deux sections de l'onglet « Équipe & réseaux » d'À propos (`/about?tab=team`) : qui fait
 * changethegame et les réseaux avec qui elle grandit. Les listes vivent ici comme données : ajouter une personne ou
 * une organisation, c'est ajouter une entrée (et ses textes sous `teamHub.*` en fr et en). La coopérative a son
 * propre onglet (lot 5 de l'audit « À propos », `src/components/about/AboutCooperative.tsx`).
 */

const TEAM = [
  { key: "pa", name: "Pierre-Alexandre Klein", initials: "PA" },
  { key: "emelie", name: "Emelie Bergius", initials: "EB" },
  { key: "jeanPhilippe", name: "Jean-Philippe Vaudet", initials: "JV" },
] as const;

/** Networks and partner entities, linked to their page on the platform when they have one. */
const NETWORKS = [
  { key: "troisTiers", name: "Trois-Tiers", to: "/guilds/4964c699-4684-43a9-b508-cee21c77e24e" },
  { key: "poiethic", name: "Poiethic", to: "/companies/e786a8cc-6e46-4fed-ae25-0e5fed5f7f90" },
] as const;

export function TeamTab() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {TEAM.map((p) => (
        <article key={p.key} className="rounded-2xl border border-border bg-card p-6 flex gap-4">
          <Avatar className="h-14 w-14 shrink-0">
            <AvatarFallback className="bg-primary/10 text-primary font-display font-bold">{p.initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-lg leading-tight">{p.name}</h3>
            <p className="text-xs uppercase tracking-wider text-primary mt-1">{t(`teamHub.team.${p.key}.role`)}</p>
            <p className="text-sm text-muted-foreground leading-relaxed mt-2">{t(`teamHub.team.${p.key}.bio`)}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

export function NetworksTab() {
  const { t } = useTranslation();
  return (
    <div className="space-y-8">
      <p className="text-muted-foreground leading-relaxed max-w-2xl">{t("teamHub.networks.lead")}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        {NETWORKS.map((n) => (
          <Link
            key={n.key}
            to={n.to}
            className="group block rounded-2xl border border-border bg-card p-6 transition-all hover:border-primary/40 hover:shadow-md"
          >
            <h3 className="font-display font-semibold text-lg">{n.name}</h3>
            <p className="text-sm text-muted-foreground leading-relaxed mt-1.5">{t(`teamHub.networks.items.${n.key}`)}</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
              {t("teamHub.networks.see")} <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        ))}
      </div>

      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-7">
        <h3 className="font-display font-semibold">{t("teamHub.networks.joinTitle")}</h3>
        <p className="text-sm text-muted-foreground leading-relaxed mt-1.5 max-w-2xl">{t("teamHub.networks.joinDesc")}</p>
        <Button className="mt-4 gap-2" asChild>
          <a href={contactMailto(t("teamHub.networks.joinTitle"), "")}>
            <Mail className="h-4 w-4" /> {t("teamHub.networks.joinCta")}
          </a>
        </Button>
      </div>
    </div>
  );
}
