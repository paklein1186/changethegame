/**
 * Bouton de la part B sur /shares : la personne choisit un nombre de parts, puis
 * - achat fermé (`SHARE_PURCHASE_OPEN = false`, décision PA du 2026-12-15) : « Manifester mon intérêt », un e-mail
 *   préparé qui porte la classe et le nombre, sans rien écrire en base ;
 * - achat ouvert : le paiement par `create-checkout` (le serveur fixe le prix ; seul stripe-webhook écrit la part),
 *   après connexion pour un visiteur.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Loader2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ShareClass } from "@/lib/colleges";
import { formatEuros, sharesTotal } from "@/lib/shareClassFacts";
import { ShareInterestButton } from "@/components/shares/ShareInterestButton";

export const MAX_SHARES_PER_ORDER = 100;

type Props = {
  shareClass: ShareClass;
  purchaseOpen: boolean;
  signedIn: boolean;
  purchasing?: boolean;
  onPurchase?: (quantity: number) => void;
  /** Formulaire d'achat déplié (achat ouvert seulement) ; la page peut le déplier depuis un autre bouton. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
};

function QuantityPicker({ shareClass, quantity, onChange }: { shareClass: ShareClass; quantity: number; onChange: (n: number) => void }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 justify-center">
        <Button type="button" variant="outline" size="sm" aria-label={t("shareInterest.fewer")}
          onClick={() => onChange(Math.max(1, quantity - 1))} disabled={quantity <= 1}>
          <Minus className="h-4 w-4" />
        </Button>
        <span className="font-display text-2xl font-bold w-12 text-center" data-testid="share-quantity">{quantity}</span>
        <Button type="button" variant="outline" size="sm" aria-label={t("shareInterest.more")}
          onClick={() => onChange(Math.min(MAX_SHARES_PER_ORDER, quantity + 1))} disabled={quantity >= MAX_SHARES_PER_ORDER}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {t("uiSharesPage.total")} <strong>{formatEuros(sharesTotal(shareClass, quantity), i18n.language ?? "fr")}</strong>
      </p>
    </div>
  );
}

export function ShareOrderAction({ shareClass, purchaseOpen, signedIn, purchasing = false, onPurchase, expanded, onExpandedChange }: Props) {
  const { t } = useTranslation();
  const [quantity, setQuantity] = useState(1);
  const [ownExpanded, setOwnExpanded] = useState(false);
  const isExpanded = expanded ?? ownExpanded;
  const setExpanded = (v: boolean) => (onExpandedChange ? onExpandedChange(v) : setOwnExpanded(v));

  if (!purchaseOpen) {
    return (
      <div className="space-y-3 pt-2">
        <QuantityPicker shareClass={shareClass} quantity={quantity} onChange={setQuantity} />
        <div className="flex justify-center">
          <ShareInterestButton shareClass={shareClass} quantity={quantity} />
        </div>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <Button asChild variant="secondary" className="w-full sm:w-auto">
        <Link to={`/login?redirect=${encodeURIComponent("/shares")}`}>{t("shareInterest.signInToBuy")} <ArrowRight className="ml-2 h-4 w-4" /></Link>
      </Button>
    );
  }

  if (!isExpanded) {
    return (
      <Button className="w-full sm:w-auto" variant="secondary" onClick={() => setExpanded(true)}>
        {t("uiSharesPage.buyClassBShares")} <ArrowRight className="ml-2 h-4 w-4" />
      </Button>
    );
  }

  return (
    <div className="space-y-3 pt-2">
      <QuantityPicker shareClass={shareClass} quantity={quantity} onChange={setQuantity} />
      <div className="flex gap-2">
        <Button className="flex-1" variant="secondary" onClick={() => onPurchase?.(quantity)} disabled={purchasing}>
          {purchasing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          {t("uiSharesPage.confirmPurchase")}
        </Button>
        <Button variant="ghost" onClick={() => { setExpanded(false); setQuantity(1); }}>{t("uiSharesPage.cancel")}</Button>
      </div>
    </div>
  );
}
