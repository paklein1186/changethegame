/**
 * « À compléter » (PA, 2026-12-14) : sur la vue d'ensemble d'une initiative, ce qui manque encore (présentation,
 * image, premier besoin) avec une proposition à valider, au lieu d'envoyer vers des réglages où l'on ne sait plus
 * quoi faire. Les étapes de « Mes parcours » mènent ici (`?completer=<étape>`).
 */
export type CompletionEntity = "GUILD" | "QUEST" | "COMPANY";
export type CompletionStep = "presentation" | "picture" | "first_need";

export const COMPLETION_STEPS: CompletionStep[] = ["presentation", "picture", "first_need"];

/** La colonne d'image que montre la page (logo d'une guilde ou d'une organisation, couverture d'une quête). */
export function imageColumn(type: CompletionEntity = "GUILD"): "logo_url" | "cover_image_url" {
  return type === "QUEST" ? "cover_image_url" : "logo_url";
}

export function entityTable(type: CompletionEntity = "GUILD"): "guilds" | "quests" | "companies" {
  return type === "QUEST" ? "quests" : type === "COMPANY" ? "companies" : "guilds";
}

/** Les étapes qui manquent, dans l'ordre ; le besoin ne concerne pas les organisations. */
export function missingSteps(e: {
  type: CompletionEntity; description?: string | null; image?: string | null; openNeeds?: number | null;
}): CompletionStep[] {
  const out: CompletionStep[] = [];
  if (!(e.description ?? "").trim()) out.push("presentation");
  if (!(e.image ?? "").trim()) out.push("picture");
  if (e.type !== "COMPANY" && e.openNeeds === 0) out.push("first_need");
  return out;
}

/** La vue d'ensemble de l'entité, ouverte sur une étape. */
export function completionHref(type = "", id = "", step = ""): string | null {
  if (!id) return null;
  const q = step ? `completer=${encodeURIComponent(step)}` : "";
  switch (type) {
    case "QUEST": return `/quests/${id}?tab=explore${q ? `&${q}` : ""}`;
    case "GUILD": return `/guilds/${id}?tab=overview${q ? `&${q}` : ""}`;
    case "COMPANY": return `/companies/${id}${q ? `?${q}` : ""}`;
    default: return null;
  }
}

/** Une adresse de site utilisable (ajoute https:// à « monsite.fr »), sinon null. */
export function normalizeWebsite(raw = ""): string | null {
  const t = raw.trim();
  if (!t || /\s/.test(t)) return null;
  const withScheme = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
}

/** Les images proposées : https seulement, sans doublon, l'actuelle exclue. */
export function imageCandidates(images: unknown, current = ""): string[] {
  if (!Array.isArray(images)) return [];
  const out: string[] = [];
  for (const raw of images) {
    if (typeof raw !== "string") continue;
    const url = raw.replace(/^http:\/\//i, "https://");
    if (!/^https:\/\//i.test(url) || url === current || out.includes(url)) continue;
    out.push(url);
  }
  return out.slice(0, 8);
}
