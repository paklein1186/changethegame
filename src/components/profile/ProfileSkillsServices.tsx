import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Briefcase, CalendarCheck, Clock, Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CapabilitiesPanel } from "@/components/opportunities/CapabilitiesPanel";
import { arrangeProfileOffers, formatPrice, topicBookingHref, type Offer, type ProfileService } from "@/lib/profileOffers";

/**
 * Onglet « Compétences et services » du profil (décision de PA, 2026-12-13) : les deux formats à réserver, les
 * compétences par secteur (un visiteur clique une compétence pour réserver sur ce sujet), puis les offres à part.
 * La personne voit aussi l'état de chaque offre et où la régler (Mon espace › Services).
 */
export function ProfileSkillsServices({ userId, name, isOwner, showSkills, services }: {
  userId: string;
  name: string;
  isOwner: boolean;
  /** Les compétences ne se lisent qu'avec un compte. */
  showSkills: boolean;
  services: ProfileService[];
}) {
  const { t, i18n } = useTranslation();
  const { formats, others } = arrangeProfileOffers(services, isOwner);
  const priceLabel = (s: ProfileService) => {
    const p = formatPrice(s.price_amount, s.price_currency, i18n.language);
    return p === "free" ? t("profileOffers.free") : p;
  };
  const stateBadge = (o: Offer) => !isOwner || o.state === "bookable" ? null : (
    <Badge variant="outline" className="shrink-0 border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400">
      {t(`profileOffers.state.${o.state}`)}
    </Badge>
  );

  const formatCard = (o: Offer) => {
    const s = o.service;
    const price = priceLabel(s);
    return (
      <li key={s.id} className="flex flex-col rounded-xl border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-2">
          <h4 className="font-display font-semibold leading-snug">{s.title}</h4>
          {stateBadge(o)}
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {s.duration_minutes ? <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden />{t("profileOffers.minutes", { count: s.duration_minutes })}</span> : null}
          {price && <span className="font-medium text-foreground">{price}</span>}
        </p>
        <p className="mt-2 flex-1 text-sm text-muted-foreground line-clamp-3">{t(`profileOffers.formatHint.${o.format}`, { name })}</p>
        <div className="mt-3">
          {isOwner ? (
            <Button size="sm" variant="outline" asChild>
              <Link to="/work?tab=services"><Settings2 className="mr-1 h-3.5 w-3.5" />{t("profileOffers.manage")}</Link>
            </Button>
          ) : (
            <Button size="sm" asChild>
              <Link to={`/services/${s.id}`}><CalendarCheck className="mr-1 h-3.5 w-3.5" />{t("profileOffers.book")}</Link>
            </Button>
          )}
        </div>
      </li>
    );
  };

  const otherCard = (o: Offer) => {
    const s = o.service;
    const price = priceLabel(s);
    return (
      <li key={s.id}>
        <Link to={`/services/${s.id}`} className="block h-full overflow-hidden rounded-xl border border-border bg-card transition-all hover:border-primary/30">
          {s.image_url ? (
            <div className="h-28 bg-muted"><img src={s.image_url} alt="" className="h-full w-full object-cover" /></div>
          ) : null}
          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-display font-semibold leading-snug">{s.title}</h4>
              {stateBadge(o) ?? (price && <Badge className="shrink-0 border-0 bg-primary/10 text-xs text-primary">{price}</Badge>)}
            </div>
            {s.description && <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{s.description}</p>}
          </div>
        </Link>
      </li>
    );
  };

  const nothing = !formats.length && !others.length && !showSkills;

  return (
    <div className="space-y-6">
      {formats.length > 0 && (
        <section aria-labelledby="profile-book-title">
          <h3 id="profile-book-title" className="mb-3 font-display font-semibold">
            {isOwner ? t("profileOffers.formatsOwn") : t("profileOffers.formats", { name })}
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2">{formats.map(formatCard)}</ul>
        </section>
      )}

      {showSkills && (
        <CapabilitiesPanel ownerType="profile" ownerId={userId} canManage={isOwner}
          bookTopicHref={(id) => topicBookingHref(formats, id)} />
      )}

      {(others.length > 0 || isOwner) && (
        <section aria-labelledby="profile-others-title">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="profile-others-title" className="font-display font-semibold">{t("profileOffers.others")}</h3>
              {isOwner && <p className="mt-0.5 text-xs text-muted-foreground">{t("profileOffers.othersHint")}</p>}
            </div>
            {isOwner && (
              <Button size="sm" variant="outline" asChild>
                <Link to="/services/new"><Plus className="mr-1 h-4 w-4" />{t("profileOffers.create")}</Link>
              </Button>
            )}
          </div>
          {others.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{others.map(otherCard)}</ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("profileOffers.othersEmpty")}</p>
          )}
        </section>
      )}

      {nothing && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
          <Briefcase className="h-6 w-6 opacity-40" aria-hidden />
          {t("profileOffers.empty", { name })}
        </div>
      )}
    </div>
  );
}
