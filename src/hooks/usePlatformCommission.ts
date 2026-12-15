import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseCommission, toCents, type CommissionResult, type CommissionSettings } from "@/lib/commissionCalc";

// Les fonctions de commission ne sont pas encore dans les types générés.
const rpc = (fn: string, args: Record<string, unknown>) =>
  (supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(fn, args);

/** La commission que le serveur appliquerait à la personne connectée, vendeuse de ce montant (en euros). */
export function useMyPlatformCommission(amountEuros: number, currency = "EUR", enabled = true) {
  const cents = toCents(amountEuros);
  return useQuery({
    queryKey: ["my-platform-commission", cents, currency],
    enabled: enabled && cents > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<CommissionResult | null> => {
      const { data, error } = await rpc("my_platform_commission", { p_amount_cents: cents, p_currency: currency });
      if (error) throw new Error(error.message);
      return parseCommission(data);
    },
  });
}

/** Simulateur des admins : réglages enregistrés, ou un brouillon par-dessus. */
export async function simulatePlatformCommission(
  amountEuros: number,
  opts: { planDiscountPercent?: number; isMember?: boolean; settings?: Partial<CommissionSettings> | null },
): Promise<CommissionResult | null> {
  const { data, error } = await rpc("simulate_platform_commission", {
    p_amount_cents: toCents(amountEuros),
    p_plan_discount_percent: opts.planDiscountPercent ?? 0,
    p_is_member: opts.isMember ?? false,
    p_settings: opts.settings ?? null,
  });
  if (error) throw new Error(error.message);
  return parseCommission(data);
}

/** Enregistre le réglage (superadmins : la base refuse tout autre compte). */
export async function savePlatformCommissionSettings(s: CommissionSettings) {
  const { data, error } = await rpc("set_platform_commission_settings", {
    p_commission_mode: s.commission_mode,
    p_flat_percent: s.flat_percent,
    p_apply_plan_discount: s.apply_plan_discount,
    p_member_discount_percent: s.member_discount_percent,
    p_discount_stacking: s.discount_stacking,
    p_floor_percent: s.floor_percent,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("not saved");
  return data;
}
