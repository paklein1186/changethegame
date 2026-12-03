import { useTranslation } from "react-i18next";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_PLACES, minPlaces, packHasPlaces, packQuote, payerTakesPlace, type PackPricing } from "@/lib/membershipPacks";
import { formatPlanPrice } from "@/lib/portal";
import { cn } from "@/lib/utils";

export interface PickablePlan extends Omit<PackPricing, "pack_type"> {
  code: string;
  label: string;
  description?: string | null;
  billing_interval: "month" | "year";
  pack_type: PackPricing["pack_type"] | null;
}

const asPack = (p: PickablePlan | undefined): (PickablePlan & PackPricing) | null =>
  p?.pack_type ? (p as PickablePlan & PackPricing) : null;

/** Choix du pack puis, s'il en comporte, du nombre de places. Le total affiché est recalculé par le serveur. */
export function MembershipPackPicker({ plans, planCode, onPlan, places, onPlaces }: {
  plans: PickablePlan[];
  planCode: string;
  onPlan: (code: string) => void;
  places: number;
  onPlaces: (n: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language || "fr";
  const price = (p: PickablePlan, cents: number) =>
    formatPlanPrice({ base_amount_cents: cents, currency: "eur", billing_interval: p.billing_interval }, locale);
  const startingPrice = (p: PickablePlan) => {
    const pack = asPack(p);
    if (!pack) return price(p, p.base_amount_cents);
    const cents = packQuote(pack, minPlaces(pack))?.amountCents ?? p.base_amount_cents;
    return packHasPlaces(pack.pack_type) ? t("membershipPacks.from", { price: price(p, cents) }) : price(p, cents);
  };
  const chosen = asPack(plans.find((p) => p.code === planCode));
  const withPlaces = chosen && packHasPlaces(chosen.pack_type) ? chosen : null;
  const min = withPlaces ? minPlaces(withPlaces) : 1;
  const setPlaces = (n: number) => onPlaces(Math.max(min, Math.min(MAX_PLACES, Math.floor(n) || min)));
  const quote = withPlaces ? packQuote(withPlaces, places) : null;

  return (
    <div className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-xs font-medium">{t("membershipPacks.choose")}</legend>
        {plans.map((p) => (
          <label key={p.code} className={cn("flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-sm transition-colors", p.code === planCode ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}>
            <input type="radio" name="membership-pack" className="mt-1 accent-[hsl(var(--primary))]" checked={p.code === planCode} onChange={() => onPlan(p.code)} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-medium">{p.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{startingPrice(p)}</span>
              </span>
              {p.description && <span className="block text-xs text-muted-foreground">{p.description}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      {withPlaces && (
        <div className="space-y-1">
          <Label htmlFor="pack-places" className="text-xs">
            {t(withPlaces.pack_type === "reseau" ? "membershipPacks.placesNetwork" : "membershipPacks.places")}
          </Label>
          <div className="flex items-center gap-2">
            <Button type="button" size="icon" variant="outline" className="h-9 w-9" aria-label={t("membershipPacks.less")} disabled={places <= min} onClick={() => setPlaces(places - 1)}><Minus className="h-4 w-4" /></Button>
            <Input id="pack-places" type="number" className="w-20 text-center" min={min} max={MAX_PLACES} value={places || ""} onChange={(e) => onPlaces(Math.floor(Number(e.target.value)) || 0)} onBlur={() => setPlaces(places)} />
            <Button type="button" size="icon" variant="outline" className="h-9 w-9" aria-label={t("membershipPacks.more")} disabled={places >= MAX_PLACES} onClick={() => setPlaces(places + 1)}><Plus className="h-4 w-4" /></Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {withPlaces.included_places > 0 && `${t("membershipPacks.included", { count: withPlaces.included_places })} `}
            {t("membershipPacks.extra", { price: price(withPlaces, withPlaces.per_extra_person_cents) })}
            {payerTakesPlace(withPlaces.pack_type) && ` ${t("membershipPacks.firstIsYours")}`}
            {quote && quote.codes > 0 && ` ${t("membershipPacks.codes", { count: quote.codes })}`}
          </p>
        </div>
      )}
    </div>
  );
}
