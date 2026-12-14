import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { arrangeProfileOffers, formatPrice, type ProfileService } from "@/lib/profileOffers";

/**
 * Aperçu du profil (PA, 2026-12-14) : ce qu'on peut réserver avec la personne, à côté du « À propos » et des
 * secteurs phares ; l'onglet Compétences et services garde le détail et les offres à part.
 */
export function ProfileOffersPreview({ services, name, isOwner, onSeeAll }: {
  services: ProfileService[];
  name: string;
  isOwner: boolean;
  onSeeAll: () => void;
}) {
  const { t, i18n } = useTranslation();
  // Dans l'aperçu, la personne voit ce que voient les autres : les offres qui se réservent.
  const { formats, others } = arrangeProfileOffers(services, false);
  if (!formats.length && !others.length) return null;
  const shown = [...formats, ...others].slice(0, 3);
  const rest = formats.length + others.length - shown.length;

  return (
    <section aria-labelledby="profile-offers-preview">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="profile-offers-preview" className="font-display font-semibold">
          {isOwner ? t("profileOffers.formatsOwn") : t("profileOffers.formats", { name })}
        </h3>
        <Button size="sm" variant="ghost" className="gap-1 text-xs" onClick={onSeeAll}>
          {t("profileOffers.seeAll")}<ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        {shown.map(({ service: s }) => {
          const p = formatPrice(s.price_amount, s.price_currency, i18n.language);
          const price = p === "free" ? t("profileOffers.free") : p;
          return (
            <li key={s.id} className="flex flex-col rounded-xl border border-border bg-card p-4">
              <h4 className="font-display text-sm font-semibold leading-snug">{s.title}</h4>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {s.duration_minutes ? <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden />{t("profileOffers.minutes", { count: s.duration_minutes })}</span> : null}
                {price && <span className="font-medium text-foreground">{price}</span>}
              </p>
              {!isOwner && (
                <Button size="sm" className="mt-3 self-start" asChild>
                  <Link to={`/services/${s.id}`}><CalendarCheck className="mr-1 h-3.5 w-3.5" />{t("profileOffers.book")}</Link>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {rest > 0 && <p className="mt-2 text-xs text-muted-foreground">{t("profileOffers.moreOffers", { count: rest })}</p>}
    </section>
  );
}
