/**
 * « Manifester mon intérêt » : tant que l'achat de parts est fermé (`SHARE_PURCHASE_OPEN`), ce lien prépare un e-mail
 * vers l'adresse de contact, avec la classe et le nombre de parts choisis. Rien n'est écrit en base, rien n'est encaissé.
 */
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { shareInterestMailto, type ShareInterestChoice } from "@/lib/shareClassFacts";

type Props = ShareInterestChoice & Pick<ButtonProps, "variant" | "size" | "className">;

export function ShareInterestButton({ shareClass, quantity, variant, size, className }: Props) {
  const { t } = useTranslation();
  return (
    <Button asChild variant={variant} size={size} className={`gap-2 ${className ?? ""}`}>
      <a href={shareInterestMailto(t, { shareClass, quantity })}>
        <Mail className="h-4 w-4" /> {t("shareInterest.cta")}
      </a>
    </Button>
  );
}

/** Pourquoi l'achat est fermé : la coopérative est en constitution, l'achat ouvrira après la validation juridique. */
export function SharePurchaseClosedNote({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={`rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm ${className}`} role="note">
      <p className="font-semibold text-foreground">{t("shareInterest.closedTitle")}</p>
      <p className="text-muted-foreground mt-1">{t("shareInterest.closedBody")}</p>
    </div>
  );
}
