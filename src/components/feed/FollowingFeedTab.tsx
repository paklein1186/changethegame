import i18n from "@/i18n/config";
import { useState, useMemo, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Rss } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePersona } from "@/hooks/usePersona";
import { EmptyHint, HINTS } from "@/components/onboarding/ContextualHint";
import { useFollowingFeed } from "@/hooks/useFollowingFeed";
import { PostCard } from "@/components/feed/PostCard";
import { PostTile } from "@/components/feed/PostTile";
import { FeedDisplayToggle, type FeedDisplayMode } from "@/components/feed/FeedDisplayToggle";
import { FeedSortControl, type FeedSortMode } from "@/components/feed/FeedSortControl";
import { usePostUpvotes } from "@/hooks/usePostUpvote";
import { sortPosts } from "@/lib/feedSort";

// ─── Following Feed Tab ──────────────────────────────────────
const FEED_FILTERS = [
  { key: "ALL", get label() { return i18n.t("uiNetworkHub.all"); } },
  { key: "USER", get label() { return i18n.t("uiNetworkHub.people"); } },
  { key: "GUILD", get label() { return i18n.t("uiNetworkHub.guilds"); } },
  { key: "COMPANY", get label() { return i18n.t("uiNetworkHub.statCompanies"); } },
  { key: "QUEST", get label() { return i18n.t("uiNetworkHub.quests"); } },
  { key: "SERVICE", get label() { return i18n.t("uiNetworkHub.services"); } },
  { key: "POD", get label() { return i18n.t("uiNetworkHub.pods"); } },
  { key: "COURSE", get label() { return i18n.t("uiNetworkHub.courses"); } },
  { key: "EVENT", get label() { return i18n.t("uiNetworkHub.events"); } },
  { key: "TERRITORY", get label() { return i18n.t("uiNetworkHub.territories"); } },
] as const;

/** Publications des personnes et entités suivies (ancien onglet « Suivis » du Réseau, désormais dans le Fil). */
export function FollowingFeedTab() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("ALL");
  const [sortMode, setSortMode] = useState<FeedSortMode>("recent");
  const currentUser = useCurrentUser();
  const { persona } = usePersona();

  // Per-user display mode persistence
  const storageKey = currentUser?.id ? `following_display_${currentUser.id}` : null;
  const [displayMode, setDisplayMode] = useState<FeedDisplayMode>(() => {
    if (!storageKey) return "large";
    return (localStorage.getItem(storageKey) as FeedDisplayMode) || "large";
  });

  const handleDisplayChange = useCallback((mode: FeedDisplayMode) => {
    setDisplayMode(mode);
    if (storageKey) localStorage.setItem(storageKey, mode);
  }, [storageKey]);

  // Sync when user changes
  useEffect(() => {
    if (storageKey) {
      const saved = localStorage.getItem(storageKey) as FeedDisplayMode | null;
      if (saved) setDisplayMode(saved);
    }
  }, [storageKey]);

  const { data: posts = [], isLoading } = useFollowingFeed(filter);

  const postIds = useMemo(() => posts.map((p) => p.id), [posts]);
  const { data: myUpvotes = [] } = usePostUpvotes(postIds);
  const upvotedSet = useMemo(() => new Set(myUpvotes.map((u) => u.post_id)), [myUpvotes]);
  const sortedPosts = useMemo(() => sortPosts(posts, sortMode), [posts, sortMode]);

  const gridClass =
    displayMode === "list" ? "space-y-3" :
    displayMode === "small" ? "grid grid-cols-3 gap-2" :
    displayMode === "medium" ? "grid grid-cols-2 md:grid-cols-3 gap-3" :
    "grid grid-cols-2 gap-3";

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold flex items-center gap-2">
            <Rss className="h-5 w-5 text-primary" /> {t("uiNetworkHub.yourNetworkFeed")}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            {t("uiNetworkHub.postsAndUpdatesFromPeopleAnd")}
          </p>
        </div>
        <FeedDisplayToggle value={displayMode} onChange={handleDisplayChange} />
      </div>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-1.5">
        {FEED_FILTERS.map((f) => (
          <Button
            key={f.key}
            size="sm"
            variant={filter === f.key ? "default" : "outline"}
            className="text-xs h-7"
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {/* Sort control */}
      {posts.length > 0 && (
        <div className="flex justify-end">
          <FeedSortControl value={sortMode} onChange={setSortMode} />
        </div>
      )}

      {/* Posts */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : sortedPosts.length === 0 ? (
        <EmptyHint {...HINTS.empty.networkFeed} persona={persona} />
      ) : (
        <div className={gridClass}>
          {sortedPosts.map((post) =>
            displayMode === "list" ? (
              <PostCard key={post.id} post={post} hasUpvoted={upvotedSet.has(post.id)} />
            ) : (
              <PostTile key={post.id} post={post} hasUpvoted={upvotedSet.has(post.id)} size={displayMode} />
            )
          )}
        </div>
      )}
    </div>
  );
}
