import { supabase } from "@/integrations/supabase/client";

/**
 * Soldes d'un profil. Les colonnes credits_balance, coins_balance, ctg_balance et biopoints_balance
 * de `profiles` ne sont lisibles que par le serveur (migration 20270114180000) : chacun lit les siens
 * par `my_profile_balances()`, jamais ceux d'un autre.
 */
export type ProfileBalances = {
  credits_balance: number;
  coins_balance: number;
  ctg_balance: number;
  biopoints_balance: number;
};

export const EMPTY_BALANCES: ProfileBalances = {
  credits_balance: 0,
  coins_balance: 0,
  ctg_balance: 0,
  biopoints_balance: 0,
};

export function toBalances(raw: unknown): ProfileBalances {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    credits_balance: n(r.credits_balance),
    coins_balance: n(r.coins_balance),
    ctg_balance: n(r.ctg_balance),
    biopoints_balance: n(r.biopoints_balance),
  };
}

/** Soldes de la personne connectée (zéros sans session). */
export async function fetchMyBalances(): Promise<ProfileBalances> {
  const { data, error } = await supabase.rpc("my_profile_balances" as never);
  if (error) throw error;
  return toBalances(data);
}

/**
 * Soldes de `userId` s'il s'agit de la personne connectée, sinon `null` :
 * les soldes des autres ne sont pas lisibles.
 */
export async function fetchBalancesIfMine(userId: string | null | undefined): Promise<ProfileBalances | null> {
  if (!userId) return null;
  const { data } = await supabase.auth.getSession();
  if (data.session?.user?.id !== userId) return null;
  return fetchMyBalances();
}
