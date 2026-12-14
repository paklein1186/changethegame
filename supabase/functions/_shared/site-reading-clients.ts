/**
 * Les clients dont authorizeSiteReading (site-reading-auth.ts) a besoin dans une fonction : le service
 * d'authentification pour vérifier le jeton (getUser) et la clé de service pour tenir le quota.
 */
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import type { QuotaDb } from "./site-reading-auth.ts";

export function siteReadingDeps(): { getUser: (token: string) => Promise<string | null>; db: QuotaDb } {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  return {
    getUser: async (token: string) => {
      const { data, error } = await anon.auth.getUser(token);
      return error ? null : data.user?.id ?? null;
    },
    db,
  };
}
