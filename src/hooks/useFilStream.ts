import { useMemo } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import i18n from "@/i18n/config";
import { supabase } from "@/integrations/supabase/client";
import type { FeedPostWithAttachments } from "@/hooks/useFeedPosts";
import {
  dedupeFilItems, fetchFilPage, filPlaceLink, nextFilCursor, type FilFilters, type FilItem,
} from "@/lib/filStream";

const POST_SELECT = "*, post_attachments(*), post_territories(territory_id, territories(id, name, slug)), post_topics(topic_id, topics(id, name, slug))";

const PLACE_SUFFIX: Record<string, string> = {
  GUILD_DISCUSSION: "fil.place.discussion",
  QUEST_DISCUSSION: "fil.place.discussion",
  GUILD_EVENT: "fil.place.event",
};

/**
 * Les publications d'une page, en une requête : pièces jointes, thèmes et territoires ; l'auteur et le lieu viennent
 * déjà du Fil (`fil_stream`), sans relecture des profils ni des guildes.
 */
async function hydratePosts(items: FilItem[]): Promise<Map<string, FeedPostWithAttachments>> {
  const postItems = items.filter((i) => i.kind === "post");
  const map = new Map<string, FeedPostWithAttachments>();
  if (!postItems.length) return map;
  const { data, error } = await supabase.from("feed_posts").select(POST_SELECT).in("id", postItems.map((i) => i.item_id));
  if (error) throw error;
  const byId = new Map(((data ?? []) as unknown as FeedPostWithAttachments[]).map((p) => [p.id, p]));
  for (const item of postItems) {
    const post = byId.get(item.item_id);
    if (!post) continue;
    // Un auteur sans nom n'a plus de profil (profiles.name est obligatoire) : l'écran affiche « Compte supprimé ».
    if (item.actor_id && item.actor_name != null) {
      post.author = { user_id: item.actor_id, name: item.actor_name, avatar_url: item.actor_avatar, email: "" };
    }
    if (item.place_name) {
      const suffix = item.action ? PLACE_SUFFIX[item.action] : undefined;
      (post as any).contextName = suffix ? `${item.place_name} › ${i18n.t(suffix)}` : item.place_name;
      (post as any).contextLink = filPlaceLink(item);
    }
    map.set(item.item_id, post);
  }
  return map;
}

interface FilPage { items: FilItem[]; posts: Map<string, FeedPostWithAttachments> }

/** Le Fil page par page (30 lignes), avec ses publications prêtes pour `PostCard`. */
export function useFilStream(filters: FilFilters) {
  const query = useInfiniteQuery({
    queryKey: ["fil-stream", filters],
    queryFn: async ({ pageParam }): Promise<FilPage> => {
      const items = await fetchFilPage(filters, pageParam);
      return { items, posts: await hydratePosts(items) };
    },
    initialPageParam: null as { before: string; beforeKey: string } | null,
    getNextPageParam: (last) => nextFilCursor(last.items) ?? undefined,
    staleTime: 30_000,
  });

  const { items, posts } = useMemo(() => {
    const pages = query.data?.pages ?? [];
    const all = dedupeFilItems(pages.flatMap((p) => p.items));
    const merged = new Map<string, FeedPostWithAttachments>();
    pages.forEach((p) => p.posts.forEach((post, id) => merged.set(id, post)));
    // Une publication que la page ne peut pas relire (supprimée entre-temps) ne laisse pas de ligne vide.
    return { items: all.filter((i) => i.kind !== "post" || merged.has(i.item_id)), posts: merged };
  }, [query.data]);

  return { ...query, items, posts };
}

/** Une publication visée par `?post=` qui n'est pas dans les pages chargées : lue seule, avec les mêmes règles. */
export function useLinkedPost(postId: string | null, loaded: boolean) {
  return useQuery({
    queryKey: ["fil-linked-post", postId],
    enabled: !!postId && loaded,
    staleTime: 60_000,
    queryFn: async (): Promise<FeedPostWithAttachments | null> => {
      const { data, error } = await supabase.from("feed_posts").select(POST_SELECT).eq("id", postId!).eq("is_deleted", false).maybeSingle();
      if (error || !data) return null;
      const post = data as unknown as FeedPostWithAttachments;
      const { data: author } = await supabase.from("profiles_public").select("user_id, name, avatar_url").eq("user_id", post.author_user_id).maybeSingle();
      if (author) post.author = { ...(author as any), email: "" };
      return post;
    },
  });
}
