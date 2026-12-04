import i18n from "@/i18n/config";

/**
 * Rituels : textes enregistrés à la création à partir d'un modèle (titre, description, étapes du programme), dans la
 * langue de l'écran d'alors. Un texte encore identique au modèle, dans l'une des langues de l'application, s'affiche
 * dans la langue actuelle ; un texte modifié par la guilde reste tel quel.
 */
let templateKeys: Map<string, string> | null = null;
function keysByText(): Map<string, string> {
  if (templateKeys) return templateKeys;
  templateKeys = new Map();
  for (const lng of Object.keys(i18n.options.resources ?? {})) {
    const bundle = i18n.getResourceBundle(lng, "translation")?.uiRitualConfig as Record<string, unknown> | undefined;
    for (const [key, value] of Object.entries(bundle ?? {})) {
      if (typeof value === "string" && value.trim()) templateKeys.set(value.trim().toLowerCase(), key);
    }
  }
  return templateKeys;
}

export function ritualText(text: string | null | undefined): string {
  if (!text) return "";
  const key = keysByText().get(text.trim().toLowerCase());
  return key ? i18n.t(`uiRitualConfig.${key}`) : text;
}

export interface Occurrence { status: string; scheduled_at: string }

// Au-delà, une séance « en cours » oubliée n'est plus en cours.
const IN_PROGRESS_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * « À venir » : séances programmées dont la fin n'est pas passée, ou en cours depuis moins d'un jour.
 * Une séance programmée passée sans être clôturée part dans les archives comme « passée » (missed).
 */
export function splitOccurrences<T extends Occurrence>(occurrences: T[], durationMinutes: (o: T) => number, now = Date.now()) {
  const upcoming: T[] = [];
  const past: (T & { displayStatus: string })[] = [];
  for (const o of occurrences) {
    const start = Date.parse(o.scheduled_at);
    const end = start + Math.max(durationMinutes(o) || 0, 0) * 60_000;
    const live = (o.status === "scheduled" && end > now) || (o.status === "in_progress" && start + IN_PROGRESS_GRACE_MS > now);
    if (live) upcoming.push(o);
    else if (["scheduled", "in_progress", "completed", "cancelled"].includes(o.status)) {
      past.push({ ...o, displayStatus: o.status === "scheduled" || o.status === "in_progress" ? "missed" : o.status });
    }
  }
  upcoming.sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  past.sort((a, b) => Date.parse(b.scheduled_at) - Date.parse(a.scheduled_at));
  return { upcoming, past };
}
