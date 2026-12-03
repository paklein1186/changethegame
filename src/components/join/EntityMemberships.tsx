import { useTranslation } from "react-i18next";
import { SeatSpaces } from "@/components/join/SeatSpaces";
import { useAuth } from "@/hooks/useAuth";

/** Réglages d'une entité → Adhésions aux guildes : ses sièges et son référent, guilde par guilde. */
export function EntityMemberships({ entityType, entityId }: { entityType: "GUILD" | "COMPANY"; entityId: string }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  if (!session) return null;
  return (
    <div className="max-w-2xl space-y-8">
      <header className="space-y-1">
        <h2 className="font-display text-xl font-semibold">{t("seatSpaces.entityTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("seatSpaces.entityHint")}</p>
      </header>
      <SeatSpaces userId={session.user.id} entity={{ type: entityType, id: entityId }} />
    </div>
  );
}
