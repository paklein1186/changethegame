import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2, MapPin, Plus, Sparkles, Star, UserPlus, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTerritoryLeaderboard } from "@/hooks/useNetworkLeaderboardData";
import { canAddGuildFavorite, isProfileSparse, rankHomeGuilds, rankHomeTerritories, rankRelatedGuilds, remainingGuildFavorites, sortOwnGuildOptions, type RelatedGuildCandidate } from "@/lib/homeOnboarding";
import { guildInitials, realLogo } from "@/lib/guildCard";
import { matchesSearch } from "@/lib/searchText";
import { translateTopicName } from "@/lib/entityLabels";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

interface Props {
  userId: string;
  guildsOnly?: boolean;
}

interface GuildCard {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  banner_url: string | null;
  topicIds: string[];
  territoryIds: string[];
  memberCount: number;
}

export function HomeOnboardingModules({ userId, guildsOnly = false }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [pendingGuildId, setPendingGuildId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["home-onboarding", userId],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async () => {
      const [profileResult, territoryResult, topicResult, followResult, memberResult, favoriteResult] = await Promise.all([
        supabase.from("profiles").select("bio, headline, location").eq("user_id", userId).maybeSingle(),
        supabase.from("user_territories").select("territory_id").eq("user_id", userId),
        supabase.from("user_topics").select("topic_id, topics(name)").eq("user_id", userId),
        supabase.from("follows").select("target_id").eq("follower_id", userId).eq("target_type", "GUILD"),
        supabase.from("guild_members").select("guild_id").eq("user_id", userId),
        supabase.from("user_guild_favorites").select("guild_id, created_at").eq("user_id", userId).order("created_at"),
      ]);
      const error = profileResult.error || territoryResult.error || topicResult.error || followResult.error || memberResult.error || favoriteResult.error;
      if (error) throw error;

      const memberIds = new Set((memberResult.data ?? []).map((row) => row.guild_id));
      const ownIds = Array.from(new Set([...memberIds, ...(followResult.data ?? []).map((row) => row.target_id)]));
      const favoriteIds = (favoriteResult.data ?? []).map((row) => row.guild_id);
      let ownGuilds: Array<{ id: string; name: string; logo_url: string | null; isMember: boolean }> = [];
      if (ownIds.length > 0) {
        const { data: guilds, error: guildError } = await supabase
          .from("guilds")
          .select("id, name, logo_url")
          .in("id", ownIds)
          .eq("is_deleted", false);
        if (guildError) throw guildError;
        ownGuilds = (guilds ?? []).map((guild) => ({ ...guild, isMember: memberIds.has(guild.id) }));
      }
      const guildById = new Map(ownGuilds.map((guild) => [guild.id, guild]));
      const missingFavorites = favoriteIds.filter((id) => !guildById.has(id));
      if (missingFavorites.length > 0) {
        const { data: extra } = await supabase.from("guilds").select("id, name, logo_url").in("id", missingFavorites).eq("is_deleted", false);
        (extra ?? []).forEach((guild) => guildById.set(guild.id, { ...guild, isMember: false }));
      }

      return {
        profileComplete: !isProfileSparse({
          headline: profileResult.data?.headline,
          bio: profileResult.data?.bio,
          topicCount: (topicResult.data ?? []).length,
        }),
        territoryIds: (territoryResult.data ?? []).map((row) => row.territory_id),
        location: profileResult.data?.location ?? "",
        topicIds: (topicResult.data ?? []).map((row) => row.topic_id),
        topicNames: (topicResult.data ?? []).map((row) => (row.topics as any)?.name).filter(Boolean) as string[],
        favoriteGuilds: favoriteIds.map((id) => guildById.get(id)).filter(Boolean) as typeof ownGuilds,
        ownGuilds,
      };
    },
  });

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const favoriteCount = data?.favoriteGuilds.length ?? 0;
  const favoriteIds = useMemo(() => new Set((data?.favoriteGuilds ?? []).map((guild) => guild.id)), [data]);
  const hasOwnGuilds = (data?.ownGuilds.length ?? 0) > 0;
  const favoritesNeeded = remainingGuildFavorites(favoriteCount);
  const pickerOptions = useMemo(() => sortOwnGuildOptions(data?.ownGuilds ?? [], pickerSearch), [data?.ownGuilds, pickerSearch]);
  const showTerritories = (data?.territoryIds.length ?? 0) < 3;

  const { data: territoryLeaderboard = [], isLoading: territoriesLoading } = useTerritoryLeaderboard(!guildsOnly && !!data && showTerritories);
  const territories = useMemo(() => {
    if (guildsOnly || !showTerritories) return [];
    return rankHomeTerritories(territoryLeaderboard, {
      topicNames: data?.topicNames ?? [],
      territoryIds: data?.territoryIds ?? [],
      location: data?.location ?? "",
    });
  }, [territoryLeaderboard, guildsOnly, showTerritories, data?.topicNames, data?.territoryIds, data?.location]);

  const { data: guildCandidates = [], isLoading: guildsLoading } = useQuery({
    queryKey: ["home-guild-candidates", userId],
    enabled: !!userId && !!data && !hasOwnGuilds && favoritesNeeded > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: guilds, error } = await supabase
        .from("guilds")
        .select("id, name, description, logo_url, banner_url, guild_topics(topic_id), guild_territories(territory_id), guild_members(id)")
        .eq("is_deleted", false)
        .eq("is_approved", true)
        .eq("is_draft", false)
        .order("updated_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (guilds ?? []).map((guild: any) => ({
        id: guild.id,
        name: guild.name,
        description: guild.description,
        logo_url: guild.logo_url,
        banner_url: guild.banner_url,
        topicIds: (guild.guild_topics ?? []).map((row: any) => row.topic_id),
        territoryIds: (guild.guild_territories ?? []).map((row: any) => row.territory_id),
        memberCount: (guild.guild_members ?? []).length,
      })) as GuildCard[];
    },
  });

  const suggestedGuilds = useMemo(() => {
    const candidates = guildCandidates.filter((guild) => !favoriteIds.has(guild.id));
    return rankHomeGuilds(candidates, {
      topicIds: data?.topicIds ?? [],
      territoryIds: data?.territoryIds ?? [],
    }).slice(0, Math.max(3, favoritesNeeded));
  }, [guildCandidates, favoriteIds, data?.topicIds, data?.territoryIds, favoritesNeeded]);

  const favoriteMutation = useMutation({
    mutationFn: async ({ guildId, follow }: { guildId: string; follow: boolean }) => {
      setPendingGuildId(guildId);
      if (follow) {
        const { error } = await supabase.from("user_guild_favorites").insert({ user_id: userId, guild_id: guildId });
        if (error && error.code !== "23505") throw error;
        // Pinning also follows the guild (no-op when already followed). Unpinning never unfollows.
        const { error: followError } = await supabase.from("follows").insert({ follower_id: userId, target_type: "GUILD", target_id: guildId });
        if (followError && followError.code !== "23505") throw followError;
      } else {
        const { error } = await supabase.from("user_guild_favorites").delete().eq("user_id", userId).eq("guild_id", guildId);
        if (error) throw error;
      }
    },
    onSuccess: (_result, variables) => {
      toast.success(variables.follow ? t("uiHomeOnboarding.guildAdded") : t("uiHomeOnboarding.guildRemoved"));
      queryClient.invalidateQueries({ queryKey: ["home-onboarding", userId] });
      queryClient.invalidateQueries({ queryKey: ["home-guild-candidates", userId] });
      queryClient.invalidateQueries({ queryKey: ["my-follows"] });
      queryClient.invalidateQueries({ queryKey: ["following-feed"] });
      queryClient.invalidateQueries({ queryKey: ["follow", userId, "GUILD", variables.guildId] });
    },
    onError: (error: any) => toast.error(String(error?.message ?? "").includes("favorite_limit_reached") ? t("uiHomeOnboarding.limitReached") : t("uiHomeOnboarding.favoriteError")),
    onSettled: () => setPendingGuildId(null),
  });

  // Moins de trois guildes à soi : la fenêtre de choix propose d'en suivre d'autres, proches sur le territoire
  // (territoires des guildes de la personne et de son profil) ou sur les thèmes.
  const ownGuildCount = data?.ownGuilds.length ?? 0;
  const wantsRelated = pickerOpen && !!data && ownGuildCount < 3;
  const { data: relatedGuilds = [], isLoading: relatedLoading } = useQuery({
    queryKey: ["home-related-guilds", userId, (data?.ownGuilds ?? []).map((g) => g.id).sort().join(",")],
    enabled: wantsRelated,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [guildsResult, myTerritoriesResult] = await Promise.all([
        supabase.from("guilds")
          .select("id, name, logo_url, description, auto_created_by_agent_id, claimed_at, guild_topics(topics(id, name)), guild_territories(territories(id, name, level, latitude, longitude)), guild_members(id)")
          .eq("is_deleted", false).eq("is_approved", true).eq("is_draft", false)
          .order("updated_at", { ascending: false }).limit(400),
        (data?.territoryIds.length ?? 0) > 0
          ? supabase.from("territories").select("id, name, level, latitude, longitude").in("id", data!.territoryIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (guildsResult.error) throw guildsResult.error;
      const all = (guildsResult.data ?? []).map((g: any) => ({
        id: g.id as string,
        name: g.name as string,
        logo_url: g.logo_url as string | null,
        // Fiche importée jamais remplie ni revendiquée : rien à montrer, on ne la propose pas.
        empty: !!g.auto_created_by_agent_id && !g.claimed_at && !g.description,
        topics: (g.guild_topics ?? []).map((r: any) => r.topics).filter(Boolean),
        territories: (g.guild_territories ?? []).map((r: any) => r.territories).filter(Boolean),
        memberCount: (g.guild_members ?? []).length,
      })) as (RelatedGuildCandidate & { logo_url: string | null; empty: boolean })[];
      const ownIds = new Set((data?.ownGuilds ?? []).map((g) => g.id));
      const own = all.filter((g) => ownIds.has(g.id));
      return rankRelatedGuilds(all.filter((g) => !g.empty), {
        territories: [...own.flatMap((g) => g.territories), ...((myTerritoriesResult.data ?? []) as any[])],
        topicIds: [...own.flatMap((g) => g.topics.map((t) => t.id)), ...(data?.topicIds ?? [])],
        excludeIds: ownIds,
      }, 6);
    },
  });
  const shownRelated = useMemo(
    () => relatedGuilds.filter((r) => !pickerSearch.trim() || matchesSearch(r.guild.name, pickerSearch)),
    [relatedGuilds, pickerSearch],
  );

  const followMutation = useMutation({
    mutationFn: async (guildId: string) => {
      setPendingGuildId(guildId);
      const { error } = await supabase.from("follows").insert({ follower_id: userId, target_type: "GUILD", target_id: guildId });
      if (error && error.code !== "23505") throw error;
    },
    onSuccess: (_result, guildId) => {
      toast.success(t("uiHomeOnboarding.relatedFollowed"));
      queryClient.invalidateQueries({ queryKey: ["home-onboarding", userId] });
      queryClient.invalidateQueries({ queryKey: ["home-related-guilds", userId] });
      queryClient.invalidateQueries({ queryKey: ["my-follows"] });
      queryClient.invalidateQueries({ queryKey: ["following-feed"] });
      queryClient.invalidateQueries({ queryKey: ["follow", userId, "GUILD", guildId] });
    },
    onError: () => toast.error(t("uiHomeOnboarding.favoriteError")),
    onSettled: () => setPendingGuildId(null),
  });

  if (!userId || isLoading || !data) return null;
  // Les numéros 01-03 décrivent une suite : sans les étapes 01 et 02, le « 03 » des guildes resterait seul.
  const showTerritoryStep = showTerritories && (territoriesLoading || territories.length > 0);
  const numbered = !guildsOnly && (!data.profileComplete || showTerritoryStep);

  return (
    <div className={guildsOnly ? undefined : "max-w-[960px] mx-auto px-3 sm:px-4 pt-4 space-y-5 sm:space-y-6"}>
      {!guildsOnly && !data.profileComplete && (
        <section className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">01</p>
                <h2 className="font-display text-lg font-semibold text-foreground">{t("uiHomeOnboarding.enrichTitle")}</h2>
                <p className="text-sm text-muted-foreground mt-1">{t("uiHomeOnboarding.enrichDescription")}</p>
              </div>
            </div>
            <Button asChild className="shrink-0">
              <Link to="/profile/enrich">
                {t("uiHomeOnboarding.enrichAction")} <ArrowRight className="h-4 w-4 ml-1.5" />
              </Link>
            </Button>
          </div>
        </section>
      )}

      {!guildsOnly && showTerritoryStep && (
        <section>
          <div className="flex items-end justify-between gap-3 mb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">02</p>
              <h2 className="font-display text-base font-semibold text-foreground flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" /> {t("uiHomeOnboarding.territoriesTitle")}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">{t("uiHomeOnboarding.territoriesDescription")}</p>
            </div>
            <Button variant="ghost" size="sm" asChild className="shrink-0 text-xs">
              <Link to="/explore?tab=territories">{t("uiHomeOnboarding.viewAll")}</Link>
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {territoriesLoading
              ? Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-28 rounded-xl" />)
              : territories.map((territory) => (
                  <Link
                    key={territory.id}
                    to={`/territories/${territory.id}`}
                    className="group rounded-xl border border-border bg-card overflow-hidden hover:border-primary/40 transition-colors"
                  >
                    <div className="h-12 bg-muted/50 relative overflow-hidden">
                      {(territory.cover_url || territory.logo_url) && (
                        <img src={territory.cover_url || territory.logo_url || ""} alt="" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="p-3">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                        <h3 className="text-sm font-medium truncate group-hover:text-primary transition-colors">{territory.name}</h3>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1.5 truncate">
                        {territory.parent_name || territory.level || t("uiHomeOnboarding.territory")}
                      </p>
                      <div className="flex items-center gap-2 mt-2 text-[10px] text-muted-foreground">
                        <span>{territory.quests} {t("uiHomeOnboarding.quests")}</span>
                        <span>·</span>
                        <span>{territory.entities} {t("uiHomeOnboarding.collectives")}</span>
                      </div>
                    </div>
                  </Link>
                ))}
          </div>
        </section>
      )}

      {(
        <section>
          <div className="flex items-end justify-between gap-3 mb-3">
            <div>
              {numbered && <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">03</p>}
              <h2 className="font-display text-base font-semibold text-foreground flex items-center gap-2">
                <Star className="h-4 w-4 text-primary" /> {t("uiHomeOnboarding.guildsTitle")}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {favoritesNeeded > 0
                  ? t("uiHomeOnboarding.guildsDescription", { count: favoritesNeeded })
                  : t("uiHomeOnboarding.guildsReady")}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Badge variant="secondary">{favoriteCount}/3</Badge>
              {hasOwnGuilds && (
                <Button size="sm" variant="outline" onClick={() => setPickerOpen(true)}>
                  {t("uiHomeOnboarding.chooseFavorites")}
                </Button>
              )}
            </div>
          </div>

          {data.favoriteGuilds.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
              {data.favoriteGuilds.map((guild) => (
                <div key={guild.id} className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 p-2.5">
                  <Avatar className="h-8 w-8 rounded-md shrink-0">
                    <AvatarImage src={guild.logo_url ?? undefined} />
                    <AvatarFallback><Users className="h-4 w-4" /></AvatarFallback>
                  </Avatar>
                  <Link to={`/guilds/${guild.id}`} className="text-sm font-medium truncate flex-1 hover:text-primary">{guild.name}</Link>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-primary"
                    aria-label={t("uiHomeOnboarding.removeFavorite", { name: guild.name })}
                    disabled={pendingGuildId === guild.id}
                    onClick={() => favoriteMutation.mutate({ guildId: guild.id, follow: false })}
                  >
                    {pendingGuildId === guild.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Star className="h-3.5 w-3.5 fill-current" />}
                  </Button>
                </div>
              ))}
            </div>
          )}

          {favoritesNeeded > 0 && !hasOwnGuilds && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {guildsLoading
                ? Array.from({ length: favoritesNeeded }, (_, index) => <Skeleton key={index} className="h-24 rounded-xl" />)
                : suggestedGuilds.map((guild) => (
                    <div key={guild.id} className="rounded-xl border border-border bg-card p-3 flex flex-col gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar className="h-9 w-9 rounded-md shrink-0">
                          <AvatarImage src={guild.logo_url ?? undefined} />
                          <AvatarFallback><Users className="h-4 w-4" /></AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <Link to={`/guilds/${guild.id}`} className="text-sm font-medium truncate block hover:text-primary">{guild.name}</Link>
                          <span className="text-[10px] text-muted-foreground">{guild.memberCount} {t("uiHomeOnboarding.members")}</span>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full mt-auto"
                        disabled={pendingGuildId === guild.id}
                        onClick={() => favoriteMutation.mutate({ guildId: guild.id, follow: true })}
                      >
                        {pendingGuildId === guild.id ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                        {t("uiHomeOnboarding.addFavorite")}
                      </Button>
                    </div>
                  ))}
              {!guildsLoading && suggestedGuilds.length === 0 && (
                <div className="col-span-full rounded-lg border border-dashed border-border p-4 text-center">
                  <Check className="h-4 w-4 text-primary mx-auto mb-1" />
                  <Link to="/explore?tab=guilds" className="text-xs text-primary hover:underline">{t("uiHomeOnboarding.exploreGuilds")}</Link>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <Dialog open={pickerOpen} onOpenChange={(open) => { setPickerOpen(open); if (!open) setPickerSearch(""); }}>
        <DialogContent className="max-w-md max-h-[80vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>{t("uiHomeOnboarding.pickerTitle")} · {favoriteCount}/3</DialogTitle>
            <DialogDescription>{t("uiHomeOnboarding.pickerDescription")}</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={pickerSearch}
            onChange={(event) => setPickerSearch(event.target.value)}
            placeholder={t("uiHomeOnboarding.pickerSearch")}
            aria-label={t("uiHomeOnboarding.pickerSearch")}
          />
          <div className="flex-1 overflow-y-auto -mx-1 px-1 space-y-1">
            {pickerOptions.map((guild) => {
              const isFavorite = favoriteIds.has(guild.id);
              const blocked = !isFavorite && !canAddGuildFavorite(favoriteCount);
              return (
                <button
                  key={guild.id}
                  type="button"
                  disabled={pendingGuildId === guild.id}
                  onClick={() => {
                    if (blocked) { toast.info(t("uiHomeOnboarding.limitReached")); return; }
                    favoriteMutation.mutate({ guildId: guild.id, follow: !isFavorite });
                  }}
                  aria-pressed={isFavorite}
                  className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${isFavorite ? "bg-primary/10" : "hover:bg-accent/50"} ${blocked ? "opacity-50" : ""}`}
                >
                  <Avatar className="h-7 w-7 rounded-md shrink-0">
                    <AvatarImage src={guild.logo_url ?? undefined} />
                    <AvatarFallback><Users className="h-3.5 w-3.5" /></AvatarFallback>
                  </Avatar>
                  <span className="text-sm truncate flex-1">{guild.name}</span>
                  <span className="text-[10px] text-muted-foreground">{guild.isMember ? t("uiHomeOnboarding.member") : t("uiHomeOnboarding.following")}</span>
                  {pendingGuildId === guild.id
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Star className={`h-4 w-4 ${isFavorite ? "fill-current text-primary" : "text-muted-foreground"}`} />}
                </button>
              );
            })}
            {pickerOptions.length === 0 && <p className="text-xs text-muted-foreground text-center py-4">{t("uiHomeOnboarding.pickerEmpty")}</p>}

            {ownGuildCount < 3 && (relatedLoading || shownRelated.length > 0) && (
              <div className="pt-3">
                <p className="px-2 text-xs font-semibold text-foreground">{t("uiHomeOnboarding.relatedTitle")}</p>
                <p className="px-2 pb-1.5 text-[11px] text-muted-foreground">{t("uiHomeOnboarding.relatedDescription")}</p>
                {relatedLoading
                  ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="my-1 h-10 rounded-md" />)
                  : shownRelated.map(({ guild, km, nearTerritory, sharedTopics }) => {
                      const logo = realLogo(guild.logo_url);
                      const reasons = [
                        km !== null && nearTerritory ? (km === 0 ? t("uiHomeOnboarding.relatedSamePlace", { place: nearTerritory }) : t("uiHomeOnboarding.relatedNear", { km, place: nearTerritory })) : null,
                        sharedTopics.length > 0 ? t("uiHomeOnboarding.relatedTopics", { count: sharedTopics.length, topics: sharedTopics.slice(0, 2).map((name) => translateTopicName(name, t)).join(", ") }) : null,
                      ].filter(Boolean).join(" · ");
                      return (
                        <div key={guild.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40">
                          <Avatar className="h-7 w-7 rounded-md shrink-0">
                            {logo && <AvatarImage src={logo} />}
                            <AvatarFallback className="rounded-md text-[10px] font-semibold">{guildInitials(guild.name)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <Link to={`/guilds/${guild.id}`} className="block truncate text-sm hover:text-primary" onClick={() => setPickerOpen(false)}>{guild.name}</Link>
                            <p className="truncate text-[11px] text-muted-foreground">{reasons}</p>
                          </div>
                          <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" disabled={pendingGuildId === guild.id} onClick={() => followMutation.mutate(guild.id)}>
                            {pendingGuildId === guild.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="mr-1 h-3.5 w-3.5" />}
                            {t("uiHomeOnboarding.relatedFollow")}
                          </Button>
                        </div>
                      );
                    })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
