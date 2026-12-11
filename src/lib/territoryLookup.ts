import { supabase } from "@/integrations/supabase/client";
import { ilikeExact, type Placement } from "@/lib/territoryPlacement";

export interface ExistingTerritory {
  id: string;
  name: string;
  name_i18n?: unknown;
  level: string;
}

/**
 * Territoire déjà présent pour ce lieu : même code officiel, sinon même niveau et même nom
 * (nom de référence ou une de ses traductions). On le propose au lieu d'en créer un second.
 */
export async function findExistingTerritory(p: Pick<Placement, "officialCode" | "level" | "name" | "names">): Promise<ExistingTerritory | null> {
  const db = supabase as any;
  if (p.officialCode) {
    const { data } = await db.from("territories").select("id, name, name_i18n, level")
      .eq("official_code", p.officialCode).eq("is_deleted", false).limit(1).maybeSingle();
    if (data) return data as ExistingTerritory;
  }
  const candidates = [p.name, p.names.fr, p.names.en].filter((n): n is string => !!n?.trim());
  for (const name of [...new Set(candidates)]) {
    const { data } = await db.from("territories").select("id, name, name_i18n, level")
      .eq("level", p.level).eq("is_deleted", false).ilike("name", ilikeExact(name.trim())).limit(1).maybeSingle();
    if (data) return data as ExistingTerritory;
  }
  return null;
}

/** Parent le plus proche qui existe déjà parmi les codes donnés (département, région, pays). */
export async function findParentTerritory(parentCodes: string[]): Promise<ExistingTerritory | null> {
  if (!parentCodes.length) return null;
  const { data } = await (supabase as any).from("territories").select("id, name, name_i18n, level, official_code")
    .in("official_code", parentCodes).eq("is_deleted", false);
  const rows = (data ?? []) as (ExistingTerritory & { official_code: string })[];
  for (const code of parentCodes) {
    const found = rows.find((r) => r.official_code === code);
    if (found) return found;
  }
  return null;
}
