import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowRight, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

/**
 * Suite sur changethegame après une adhésion venue d'un site sœur : compléter son profil (l'onboarding reprend nom,
 * territoires, lieux et organisations déjà donnés), puis découvrir d'autres initiatives et territoires.
 */
export function DiscoverCtg({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) return null;
  const done = user.hasCompletedOnboarding;
  const to = done ? "/explore" : "/onboarding";
  const label = t(done ? "joinGuild.discover.explore" : "joinGuild.discover.complete");
  if (compact) {
    return (
      <Link to={to} className="inline-flex items-center gap-1 text-sm text-primary underline-offset-2 hover:underline">
        <Compass className="h-4 w-4" />{label}
      </Link>
    );
  }
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <header className="space-y-1">
        <h2 className="font-display text-lg font-semibold">{t("joinGuild.discover.title")}</h2>
        <p className="text-sm text-muted-foreground">{t(done ? "joinGuild.discover.hintDone" : "joinGuild.discover.hint")}</p>
      </header>
      <Button size="sm" variant="outline" asChild>
        <Link to={to}><Compass className="mr-1.5 h-4 w-4" />{label}<ArrowRight className="ml-1.5 h-4 w-4" /></Link>
      </Button>
    </section>
  );
}
