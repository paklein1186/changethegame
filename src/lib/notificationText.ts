import i18n from "@/i18n/config";
import type { Json } from "@/integrations/supabase/types";

/**
 * Texte d'une notification (audit du 11/12). Une notification s'écrit pour quelqu'un d'autre, dont la langue n'est pas
 * celle de la personne qui agit : on enregistre la clé et ses paramètres dans `data.i18n`, et l'affichage la traduit
 * dans la langue de la personne qui lit (`localizeNotification`). Le titre et le corps stockés restent un texte de
 * secours en français, pour les e-mails, Pi et les lecteurs qui ne connaissent pas la clé.
 * Les clés vivent sous `notif.<clé>.title` / `notif.<clé>.body` dans src/i18n.
 */
export type NotifParams = Record<string, string | number>;
export interface NotifI18n { key: string; params: NotifParams }
export interface NotifText { title: string; body: string; i18n: NotifI18n }

const FALLBACK_LANGUAGE = "fr";

export function notifText(key: string, params: NotifParams = {}): NotifText {
  const t = i18n.getFixedT(FALLBACK_LANGUAGE);
  return {
    title: t(`notif.${key}.title`, params),
    body: i18n.exists(`notif.${key}.body`) ? t(`notif.${key}.body`, params) : "",
    i18n: { key, params },
  };
}

/** Les colonnes `title`, `body` et `data` d'une ligne de `notifications` pour ce texte. */
export function notifColumns(text: NotifText, data?: Record<string, unknown> | null) {
  return { title: text.title, body: text.body || null, data: { ...(data ?? {}), i18n: text.i18n } as unknown as Json };
}

function readSpec(data: unknown): NotifI18n | null {
  const spec = (data as { i18n?: unknown } | null | undefined)?.i18n as Partial<NotifI18n> | undefined;
  if (!spec || typeof spec.key !== "string") return null;
  return { key: spec.key, params: (spec.params && typeof spec.params === "object" ? spec.params : {}) as NotifParams };
}

/** Traduit une notification dans la langue de l'interface ; une notification sans clé connue garde son texte stocké. */
export function localizeNotification<T extends { title: string; body?: string; data?: Record<string, unknown> | null }>(
  n: T,
  language: string = i18n.language,
): T {
  const spec = readSpec(n.data);
  if (!spec || !i18n.exists(`notif.${spec.key}.title`)) return n;
  const t = i18n.getFixedT(language);
  return {
    ...n,
    title: t(`notif.${spec.key}.title`, spec.params),
    body: i18n.exists(`notif.${spec.key}.body`) ? t(`notif.${spec.key}.body`, spec.params) : n.body,
  };
}
