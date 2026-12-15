import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, UserMinus, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import type { StructurePayer } from "@/lib/subscriptionPlans";

interface SeatMember {
  user_id: string;
  name: string | null;
  avatar_url: string | null;
  has_seat: boolean;
  has_other_plan: boolean;
}

/**
 * Les sièges d'un abonnement Structure, pour les admins de l'organisation ou de la guilde : la base décide qui peut en
 * recevoir un (membre, sur la base gratuite, dans la limite des sièges ; assign_structure_seat / release_structure_seat).
 */
export function StructureSeatsCard({ payer, onChange }: { payer: StructurePayer; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const key = ["structure-seat-members", payer.subscription_id];

  const { data: members = [], isLoading } = useQuery({
    queryKey: key,
    enabled: !!payer.subscription_id,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("structure_seat_members", { p_entity_subscription_id: payer.subscription_id });
      if (error) throw error;
      return (data ?? []) as SeatMember[];
    },
  });

  const used = members.filter((m) => m.has_seat).length;
  const seats = payer.seats ?? 0;

  const act = async (member: SeatMember, assign: boolean) => {
    setBusy(member.user_id);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase.rpc as any)(assign ? "assign_structure_seat" : "release_structure_seat", {
        p_entity_subscription_id: payer.subscription_id, p_user_id: member.user_id,
      });
      if (error) {
        toast({
          title: t("plansOffer.error"),
          description: t(`plansOffer.seatErrors.${error.message}`, { defaultValue: t("plansOffer.errors.unknown") }),
          variant: "destructive",
        });
        return;
      }
      qc.invalidateQueries({ queryKey: key });
      onChange();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-primary" />
          <h3 className="font-semibold">{payer.name}</h3>
          {payer.member_discount && <Badge variant="outline" className="text-[10px]">{t("plansOffer.memberPriceShort")}</Badge>}
        </div>
        <span className="text-sm text-muted-foreground">
          {t("plansOffer.seatsUsed", { used, count: seats })}
          {payer.valid_until && ` · ${t("plansOffer.until", { date: new Date(payer.valid_until).toLocaleDateString(i18n.language) })}`}
        </span>
      </div>
      {isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <ul className="divide-y divide-border">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center justify-between py-2 text-sm">
              <span>{m.name ?? t("plansOffer.unnamed")}</span>
              {m.has_seat ? (
                <Button size="sm" variant="outline" onClick={() => act(m, false)} disabled={busy === m.user_id}>
                  <UserMinus className="h-3.5 w-3.5 mr-1" /> {t("plansOffer.releaseSeat")}
                </Button>
              ) : m.has_other_plan ? (
                <span className="text-xs text-muted-foreground">{t("plansOffer.hasOwnPlan")}</span>
              ) : (
                <Button size="sm" onClick={() => act(m, true)} disabled={busy === m.user_id || used >= seats}>
                  <UserPlus className="h-3.5 w-3.5 mr-1" /> {t("plansOffer.assignSeat")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground mt-3">{t("plansOffer.seatsHint")}</p>
    </div>
  );
}
