import { supabase } from "@/integrations/supabase/client";

/**
 * Nouvelles des quêtes et publications, lues par `network_news` (PA, 2026-12-14) : Fil › Suivis, « Nouvelles de mon
 * réseau » sur la home, aperçus et Activité › Nouvelles d'une guilde, Explorer d'une quête. Les politiques de
 * `quest_updates` et `feed_posts` décident de ce que la personne voit.
 */
export type NewsScope = "me" | "guild" | "quest";
export type NewsKind = "quest_update" | "post";

export interface NewsItem {
  kind: NewsKind;
  item_id: string;
  created_at: string;
  author_id: string | null;
  author_name: string | null;
  author_avatar: string | null;
  title: string | null;
  content: string | null;
  image_url: string | null;
  quest_id: string | null;
  quest_title: string | null;
  guild_id: string | null;
  guild_name: string | null;
}

export async function fetchNetworkNews(scope: NewsScope, opts: { id?: string; limit?: number; kinds?: NewsKind[]; before?: string } = {}): Promise<NewsItem[]> {
  const { data, error } = await (supabase as any).rpc("network_news", {
    p_scope: scope,
    p_id: opts.id ?? null,
    p_limit: opts.limit ?? 20,
    p_before: opts.before ?? null,
    p_kinds: opts.kinds ?? null,
  });
  // Base pas encore migrée : rien plutôt qu'une erreur à l'écran.
  if (error) return [];
  return (data ?? []) as NewsItem[];
}

/** Où mène une nouvelle : l'onglet Nouvelles de sa quête ; une publication, là où elle a été écrite. */
export function newsLink(item: Pick<NewsItem, "kind" | "quest_id" | "guild_id" | "author_id">): string {
  if (item.kind === "quest_update" && item.quest_id) return `/quests/${item.quest_id}?tab=updates`;
  if (item.quest_id) return `/quests/${item.quest_id}?tab=activity`;
  if (item.guild_id) return `/guilds/${item.guild_id}?tab=discussions`;
  if (item.author_id) return `/users/${item.author_id}`;
  return "/feed?view=following";
}

/** Où elle a été écrite : « quête · guilde », la guilde seule, ou rien pour un mur personnel. */
export function newsPlace(item: Pick<NewsItem, "quest_title" | "guild_name">): string | null {
  return [item.quest_title, item.guild_name].filter(Boolean).join(" · ") || null;
}

/** Les nouvelles de moins de `days` jours (la liste arrive déjà triée de la plus récente à la plus ancienne). */
export function freshNews<T extends Pick<NewsItem, "created_at">>(items: T[], days: number, now: number = Date.now()): T[] {
  const since = now - days * 86_400_000;
  return items.filter((i) => new Date(i.created_at).getTime() >= since);
}
