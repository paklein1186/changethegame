import { useState, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSearchParams } from "react-router-dom";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageShell } from "@/components/PageShell";
import { DestinationPostComposer } from "@/components/feed/DestinationPostComposer";
import { PostComposerSheet } from "@/components/feed/PostComposerSheet";
import { PostCard } from "@/components/feed/PostCard";
import { FeedSortControl, type FeedSortMode } from "@/components/feed/FeedSortControl";
import { FeedDisplayToggle, type FeedDisplayMode } from "@/components/feed/FeedDisplayToggle";
import { PostTile } from "@/components/feed/PostTile";
import { QuestNewsCard } from "@/components/feed/QuestNewsCard";
import { FilGroupRow, FilInteractionRow, FilNewEntityCard, FilNewQuestCard } from "@/components/feed/FilEntries";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePostUpvotes } from "@/hooks/usePostUpvote";
import { useFilStream, useLinkedPost } from "@/hooks/useFilStream";
import { sortPosts } from "@/lib/feedSort";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import type { FeedPostWithAttachments } from "@/hooks/useFeedPosts";
import type { NewsItem } from "@/lib/networkNews";
import {
  FIL_KIND_FILTERS, countFilFilters, filSearchFromState, filStateFromSearch, groupFilItems, onlyPosts, toggleFilKind,
  type FilFilters, type FilItem, type FilKindFilter, type FilScope,
} from "@/lib/filStream";
import { ChevronDown, Loader2, SlidersHorizontal, Hash, MapPin, Rss, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** Une nouvelle de quête du Fil, sous la forme que lit `QuestNewsCard`. */
const asNews = (item: FilItem): NewsItem => ({
  kind: "quest_update", item_id: item.item_id, created_at: item.created_at,
  author_id: item.actor_id, author_name: item.actor_name, author_avatar: item.actor_avatar,
  title: item.title, content: item.excerpt, image_url: item.image_url,
  quest_id: item.target_id, quest_title: item.target_name, guild_id: null, guild_name: null,
});

/**
 * Le Fil (PA, 2026-12-14) : publications, interactions, nouvelles quêtes et nouvelles structures dans un seul fil
 * chronologique, lu par `fil_stream` page par page ; filtres de portée (Partout / Mes suivis), de sorte, de source,
 * de thèmes, de territoires et recherche. Les anciennes vues (`?view=following|activity`) mènent aux filtres
 * correspondants, `?post=` à la publication.
 * Sur téléphone, l'écran va aux contenus (PA, 2026-12-16) : « Poster » et l'icône des filtres ouvrent des panneaux.
 */
export default function FeedHub() {
  const { t } = useTranslation();
  useDocumentTitle(t("pageTitles.feed"));
  const { session } = useAuth();
  const isLoggedIn = !!session;
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const { scope: urlScope, kinds } = filStateFromSearch(searchParams);
  // « Mes suivis » demande un compte.
  const scope: FilScope = isLoggedIn ? urlScope : "all";
  const postId = searchParams.get("post");
  const setState = (next: { scope?: FilScope; kinds?: FilKindFilter[] }) =>
    setSearchParams(filSearchFromState({ scope: next.scope ?? scope, kinds: next.kinds ?? kinds }, searchParams), { replace: true });

  const SOURCE_OPTIONS = [
    { value: "all", label: t("filters.allSources") },
    { value: "USER", label: t("filters.profileWalls") },
    { value: "GUILD", label: t("filters.guilds") },
    { value: "COMPANY", label: t("filters.organizations") },
    { value: "TERRITORY", label: t("filters.territories") },
    { value: "QUEST", label: t("filters.quests") },
  ];
  const CONTENT_TYPE_OPTIONS = [
    { value: "all", label: t("filters.allContentTypes") },
    { value: "text", label: t("filters.textOnly") },
    { value: "image", label: t("filters.withImages") },
    { value: "video", label: t("filters.withVideos") },
    { value: "link", label: t("filters.withLinks") },
    { value: "document", label: t("filters.withDocuments") },
  ];

  const [sortMode, setSortMode] = useState<FeedSortMode>("recent");
  const [displayMode, setDisplayMode] = useState<FeedDisplayMode>("list");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sourceFilter, setSourceFilter] = useState("all");
  const [contentTypeFilter, setContentTypeFilter] = useState("all");
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [selectedTerritoryIds, setSelectedTerritoryIds] = useState<string[]>([]);

  // Une requête quand la saisie s'arrête, pas à chaque lettre.
  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(id);
  }, [searchInput]);

  const { data: topics = [] } = useTopics();
  const { data: territories = [] } = useTerritories();

  const postsOnly = onlyPosts(kinds);
  const filters: FilFilters = useMemo(() => ({
    scope, kinds, search,
    source: sourceFilter === "all" ? null : sourceFilter,
    topicIds: selectedTopicIds,
    territoryIds: selectedTerritoryIds,
    // Le type de contenu ne concerne que les publications : la base ne garde alors qu'elles.
    media: contentTypeFilter === "all" ? null : contentTypeFilter,
  }), [scope, kinds, search, sourceFilter, selectedTopicIds, selectedTerritoryIds, contentTypeFilter]);

  const { items, posts, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useFilStream(filters);

  const linkedMissing = !!postId && !isLoading && !posts.has(postId);
  const { data: linkedPost } = useLinkedPost(postId, linkedMissing);

  const postIds = useMemo(() => [...posts.keys(), ...(linkedPost ? [linkedPost.id] : [])], [posts, linkedPost]);
  const { data: myUpvotes = [] } = usePostUpvotes(postIds);
  const upvotedSet = useMemo(() => new Set(myUpvotes.map((u) => u.post_id)), [myUpvotes]);

  // Publications seules : on garde les tris et l'affichage en grille d'avant ; les nouvelles de quête suivent.
  const ordered = useMemo(() => {
    if (!postsOnly || sortMode === "recent") return items;
    const sorted = sortPosts(items.filter((i) => i.kind === "post").map((i) => posts.get(i.item_id)!).filter(Boolean), sortMode);
    const byPostId = new Map(items.filter((i) => i.kind === "post").map((i) => [i.item_id, i]));
    return [...sorted.map((p) => byPostId.get(p.id)!), ...items.filter((i) => i.kind !== "post")];
  }, [items, posts, postsOnly, sortMode]);
  const entries = useMemo(() => groupFilItems(ordered), [ordered]);

  // Lien vers une publication : on la fait défiler jusqu'à elle (dans le Fil ou épinglée en haut).
  useEffect(() => {
    if (!postId || isLoading) return;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tryScroll = () => {
      const el = document.getElementById(`post-${postId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ring-2", "ring-primary/50");
        timer = setTimeout(() => el.classList.remove("ring-2", "ring-primary/50"), 3000);
      } else if (attempts < 10) {
        attempts++;
        timer = setTimeout(tryScroll, 300);
      }
    };
    timer = setTimeout(tryScroll, 300);
    return () => clearTimeout(timer);
  }, [postId, isLoading, linkedPost]);

  const activeFilterCount =
    (sourceFilter !== "all" ? 1 : 0) + (contentTypeFilter !== "all" ? 1 : 0) + selectedTopicIds.length + selectedTerritoryIds.length;
  const toggle = (setter: (fn: (prev: string[]) => string[]) => void, id: string) =>
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const clearFilters = () => {
    setSourceFilter("all");
    setContentTypeFilter("all");
    setSelectedTopicIds([]);
    setSelectedTerritoryIds([]);
    setSearchInput("");
  };

  // Sur téléphone la portée, les sortes et la recherche sont aussi dans le panneau : on les compte et on les efface.
  const filterCount = countFilFilters({ ...filters, search: searchInput });
  const clearEverything = () => {
    clearFilters();
    setState({ scope: "all", kinds: [...FIL_KIND_FILTERS] });
  };

  const gridMode = postsOnly && displayMode !== "list";
  const gridClasses: Record<Exclude<FeedDisplayMode, "list">, string> = {
    small: "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3",
    medium: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4",
    large: "grid grid-cols-1 sm:grid-cols-2 gap-5",
  };

  const renderPost = (post: FeedPostWithAttachments) =>
    gridMode
      ? <PostTile key={post.id} post={post} hasUpvoted={upvotedSet.has(post.id)} size={displayMode as Exclude<FeedDisplayMode, "list">} />
      : <PostCard key={post.id} post={post} hasUpvoted={upvotedSet.has(post.id)} />;

  const renderItem = (item: FilItem): JSX.Element => {
    switch (item.kind) {
      case "post": {
        const post = posts.get(item.item_id);
        return post ? renderPost(post) : <></>;
      }
      case "quest_update":
        return <QuestNewsCard key={item.item_key} item={asNews(item)} compact={gridMode} />;
      case "new_quest":
        return <FilNewQuestCard key={item.item_key} item={item} />;
      case "new_entity":
        return <FilNewEntityCard key={item.item_key} item={item} />;
      default:
        return <FilInteractionRow key={item.item_key} item={item} />;
    }
  };

  // Les mêmes réglages servent la page sur ordinateur et le panneau « Filtres » sur téléphone.
  const scopeAndKinds = (
    <div className="flex flex-wrap items-center gap-2">
      {isLoggedIn && (
        <ToggleGroup type="single" value={scope} onValueChange={(v) => v && setState({ scope: v as FilScope })}
          className="justify-start" aria-label={t("fil.scope.label")}>
          <ToggleGroupItem value="all" size="sm">{t("fil.scope.all")}</ToggleGroupItem>
          <ToggleGroupItem value="following" size="sm">{t("fil.scope.following")}</ToggleGroupItem>
        </ToggleGroup>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("fil.kinds.label")}>
        {FIL_KIND_FILTERS.map((kind) => (
          <Button key={kind} size="sm" variant={kinds.includes(kind) ? "default" : "outline"} className="h-7 text-xs"
            aria-pressed={kinds.includes(kind)} onClick={() => setState({ kinds: toggleFilKind(kinds, kind) })}>
            {t(`fil.kinds.${kind}`)}
          </Button>
        ))}
      </div>
    </div>
  );
  const searchField = (
    <div className="relative flex-1 min-w-[200px]">
      <Input placeholder={t("fil.search")} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="h-9 text-sm pl-3 pr-8" />
      {searchInput && (
        <button className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setSearchInput("")} aria-label={t("filters.clear")}>
          <X className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      )}
    </div>
  );
  const detailedFilters = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium mb-1.5 text-muted-foreground">{t("fil.filters.where")}</p>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SOURCE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="text-xs font-medium mb-1.5 text-muted-foreground">{t("filters.contentType")}</p>
          <Select value={contentTypeFilter} onValueChange={setContentTypeFilter}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CONTENT_TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {contentTypeFilter !== "all" && <p className="mt-1 text-[11px] text-muted-foreground">{t("fil.filters.mediaPostsOnly")}</p>}
        </div>
      </div>

      {topics.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Hash className="h-3 w-3" /> {t("filters.topics")}</p>
            {selectedTopicIds.length > 0 && (
              <Button variant="ghost" size="sm" className="h-5 text-[10px] px-2" onClick={() => setSelectedTopicIds([])}>{t("filters.clear")}</Button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {topics.map((topic) => (
              <Badge key={topic.id} variant={selectedTopicIds.includes(topic.id) ? "default" : "outline"} className="cursor-pointer text-xs"
                onClick={() => toggle(setSelectedTopicIds, topic.id)}>
                {topic.name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {territories.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><MapPin className="h-3 w-3" /> {t("filters.territories")}</p>
            {selectedTerritoryIds.length > 0 && (
              <Button variant="ghost" size="sm" className="h-5 text-[10px] px-2" onClick={() => setSelectedTerritoryIds([])}>{t("filters.clear")}</Button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {territories.map((territory) => (
              <Badge key={territory.id} variant={selectedTerritoryIds.includes(territory.id) ? "default" : "outline"} className="cursor-pointer text-xs"
                onClick={() => toggle(setSelectedTerritoryIds, territory.id)}>
                {territory.name}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </>
  );

  return (
    <PageShell>
      <div className="max-w-3xl mx-auto space-y-3 md:space-y-6">
        {isMobile ? (
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-bold">{t("feed.title")}</h1>
            <div className="flex items-center gap-2">
              {isLoggedIn && <PostComposerSheet />}
              <Button
                variant="outline" size="icon" className="relative h-9 w-9" onClick={() => setFiltersOpen(true)}
                aria-label={filterCount > 0 ? t("fil.filters.openActive", { count: filterCount }) : t("fil.filters.open")}
              >
                <SlidersHorizontal className="h-4 w-4" />
                {filterCount > 0 && (
                  <Badge className="absolute -right-1.5 -top-1.5 h-4 min-w-4 justify-center px-1 py-0 text-[10px]">{filterCount}</Badge>
                )}
              </Button>
            </div>
            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              {/* Sans focus automatique : le clavier ne doit pas s'ouvrir sur la recherche. */}
              <SheetContent side="bottom" className="flex max-h-[85dvh] flex-col gap-0 rounded-t-xl p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
                <SheetHeader className="px-4 pb-3 pt-4 text-left">
                  <SheetTitle>{t("filters.filters")}</SheetTitle>
                  <SheetDescription className="sr-only">{t("fil.filters.description")}</SheetDescription>
                </SheetHeader>
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
                  {searchField}
                  {scopeAndKinds}
                  {postsOnly && (
                    <div className="flex flex-wrap items-center gap-2">
                      <FeedDisplayToggle value={displayMode} onChange={setDisplayMode} />
                      <FeedSortControl value={sortMode} onChange={setSortMode} />
                    </div>
                  )}
                  {detailedFilters}
                </div>
                <div className="flex gap-2 border-t border-border p-4">
                  <Button variant="outline" className="flex-1" onClick={clearEverything} disabled={filterCount === 0}>{t("filters.clearAll")}</Button>
                  <Button className="flex-1" onClick={() => setFiltersOpen(false)}>{t("fil.filters.show")}</Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl gradient-primary shadow-playful">
                <Rss className="h-5 w-5 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-xl font-bold">{t("feed.title")}</h1>
                <p className="text-sm text-muted-foreground">{t("fil.subtitle")}</p>
              </div>
            </div>

            {isLoggedIn && <DestinationPostComposer />}

            <div className="space-y-3">
              {scopeAndKinds}

              <div className="flex flex-wrap items-center gap-2">
                {searchField}
                <Button variant="outline" size="sm" onClick={() => setFiltersOpen(!filtersOpen)} className={cn(filtersOpen && "bg-muted")}>
                  <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5" />
                  {t("filters.filters")}
                  {activeFilterCount > 0 && <Badge variant="secondary" className="ml-1.5 text-[10px] px-1.5 py-0 h-4">{activeFilterCount}</Badge>}
                </Button>
                {activeFilterCount > 0 && (
                  <Button variant="ghost" size="sm" className="text-xs h-7" onClick={clearFilters}>{t("filters.clearAll")}</Button>
                )}
                {postsOnly && <FeedDisplayToggle value={displayMode} onChange={setDisplayMode} />}
                {postsOnly && <FeedSortControl value={sortMode} onChange={setSortMode} />}
              </div>

              <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
                <CollapsibleContent className="rounded-lg border border-border bg-muted/30 p-4 space-y-4">
                  {detailedFilters}
                </CollapsibleContent>
              </Collapsible>
            </div>
          </>
        )}

        {linkedPost && !posts.has(linkedPost.id) && <div className="space-y-4">{renderPost(linkedPost)}</div>}

        <div>
          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : isError ? (
            <div className="text-center py-16 rounded-xl border border-dashed border-border">
              <p className="text-muted-foreground">{t("fil.error")}</p>
            </div>
          ) : entries.length === 0 ? (
            <div className="text-center py-16 rounded-xl border border-dashed border-border">
              <Rss className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-muted-foreground mb-1">{scope === "following" ? t("fil.emptyFollowing") : t("fil.empty")}</p>
              <p className="text-xs text-muted-foreground">{t("feed.tryAdjusting")}</p>
              {isMobile && filterCount > 0 && (
                <Button variant="outline" size="sm" className="mt-3" onClick={clearEverything}>{t("filters.clearAll")}</Button>
              )}
            </div>
          ) : (
            <div className={gridMode ? gridClasses[displayMode as Exclude<FeedDisplayMode, "list">] : "space-y-3"}>
              {entries.map((entry) =>
                entry.type === "group"
                  ? <FilGroupRow key={entry.id} groupKind={entry.groupKind} items={entry.items} renderItem={renderItem} />
                  : <div key={entry.item.item_key}>{renderItem(entry.item)}</div>,
              )}
            </div>
          )}
          {hasNextPage && !isLoading && (
            <div className="flex justify-center pt-4">
              <Button variant="outline" size="sm" className="text-xs" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                {isFetchingNextPage ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <ChevronDown className="h-3.5 w-3.5 mr-1" />}
                {t("fil.more")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
