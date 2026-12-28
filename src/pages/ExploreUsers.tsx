import i18n from "i18next";
import { useTranslation } from "react-i18next";
import { useState, useMemo, lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Users, Search, ArrowUpDown, Sparkles, LayoutGrid, Map, Shield, Briefcase } from "lucide-react";
import { useExploreGridDensity } from "@/pages/ExploreHub";
import { supabase } from "@/integrations/supabase/client";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const ExploreUsersMap = lazy(() => import("@/components/explore/ExploreUsersMap").catch(() => window.location.reload() as never).then(m => ({ default: m.ExploreUsersMap })));
import type { MapUserEntry } from "@/components/explore/ExploreUsersMap";
import { PageShell } from "@/components/PageShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ExploreFilters, ExploreFilterValues, defaultFilters } from "@/components/ExploreFilters";
import { useHouseFilter, useHouseChoice, writeHouseChoice } from "@/hooks/useHouseFilter";
import { useAuth } from "@/hooks/useAuth";
import { PublicExploreCTA } from "@/components/PublicExploreCTA";
import { redactName } from "@/lib/publicMode";
import { XpLevelBadge } from "@/components/XpLevelBadge";
import { computeLevelFromXp } from "@/lib/xpCreditsConfig";
import { FollowOnHoverButton, useFollowedUserIds } from "@/components/FollowOnHoverButton";
import { useTrustSummaryBatch } from "@/hooks/useTrustSummary";
import { searchOr } from "@/lib/searchText";
import { featuredSkills } from "@/lib/capabilitySectors";
import { capabilityLabel } from "@/lib/capabilityText";
import { postExcerpt } from "@/lib/homeActivity";

// ─── Types ───────────────────────────────────────────────────
interface ExploreUser {
  id: string;
  user_id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  bio: string | null;
  role: string;
  xp: number;
  persona_type: string;
  created_at: string;
  topics: { id: string; name: string }[];
  territories: { id: string; name: string; latitude?: number; longitude?: number }[];
  /** Trois compétences confirmées, du secteur le plus fourni d'abord (lues avec un compte seulement). */
  skills: { id: string; label: string; label_i18n?: Record<string, string> | null }[];
  skillCount: number;
  /** Services qui se réservent. */
  serviceCount: number;
}

const PAGE_SIZE = 24;

const ROLE_LABELS: Record<string, string> = {
  get GAMECHANGER() { return i18n.t("commonText.label.gamechanger"); },
  get ECOSYSTEM_BUILDER() { return i18n.t("commonText.label.ecosystemBuilder"); },
  get BOTH() { return i18n.t("commonText.label.both"); },
};

const PERSONA_LABELS: Record<string, string> = {
  get IMPACT() { return i18n.t("commonText.label.impact"); },
  get CREATIVE() { return i18n.t("commonText.label.creative"); },
  get HYBRID() { return i18n.t("commonText.label.hybrid"); },
};

// ─── Data Fetching ───────────────────────────────────────────

function useExploreUsers(filters: {
  search: string;
  role: string;
  topicIds: string[];
  territoryIds: string[];
  sort: string;
  page: number;
}) {
  return useQuery({
    queryKey: ["explore-users", filters],
    queryFn: async () => {
      let topicUserIds: string[] | null = null;
      let territoryUserIds: string[] | null = null;

      if (filters.topicIds.length > 0) {
        const { data } = await supabase
          .from("user_topics")
          .select("user_id")
          .in("topic_id", filters.topicIds);
        topicUserIds = [...new Set((data ?? []).map((d) => d.user_id))];
        if (topicUserIds.length === 0) return { users: [], total: 0 };
      }

      if (filters.territoryIds.length > 0) {
        const { data } = await supabase
          .from("user_territories")
          .select("user_id")
          .in("territory_id", filters.territoryIds);
        territoryUserIds = [...new Set((data ?? []).map((d) => d.user_id))];
        if (territoryUserIds.length === 0) return { users: [], total: 0 };
      }

      let allowedUserIds: string[] | null = null;
      if (topicUserIds && territoryUserIds) {
        const set = new Set(territoryUserIds);
        allowedUserIds = topicUserIds.filter((id) => set.has(id));
        if (allowedUserIds.length === 0) return { users: [], total: 0 };
      } else {
        allowedUserIds = topicUserIds ?? territoryUserIds;
      }

      let query = supabase
        .from("profiles_public")
        .select("*", { count: "exact" })
        .not("name", "is", null);

      if (filters.search.trim()) {
        query = query.or(searchOr(["name", "headline"], filters.search.trim()));
      }

      if (filters.role && filters.role !== "all") {
        query = query.eq("role", filters.role);
      }

      if (allowedUserIds) {
        query = query.in("user_id", allowedUserIds);
      }

      if (filters.sort === "newest") {
        query = query.order("created_at", { ascending: false });
      } else if (filters.sort === "xp") {
        query = query.order("xp", { ascending: false });
      } else {
        query = query.order("name", { ascending: true });
      }

      const from = filters.page * PAGE_SIZE;
      query = query.range(from, from + PAGE_SIZE - 1);

      const { data: profiles, count } = await query;
      if (!profiles || profiles.length === 0) return { users: [], total: count ?? 0 };

      const userIds = profiles.map((p) => p.user_id).filter(Boolean) as string[];

      const [topicsRes, terrRes, skillsRes, servicesRes] = await Promise.all([
        supabase.from("user_topics").select("user_id, topic_id, topics(id, name)").in("user_id", userIds),
        supabase.from("user_territories").select("user_id, territory_id, territories(id, name, latitude, longitude)").in("user_id", userIds),
        // Compétences confirmées et services : ce que la personne apporte (PA, 2026-12-14). Sans compte, la base
        // refuse les compétences : la carte n'en montre pas.
        (supabase as any).from("capabilities").select("id, owner_id, label, label_i18n, status, is_domain, sector_topic_id, sector_confirmed")
          .eq("owner_type", "profile").eq("status", "confirmed").in("owner_id", userIds),
        supabase.from("services").select("id, provider_user_id").in("provider_user_id", userIds)
          .eq("is_active", true).eq("is_draft", false).eq("is_deleted", false),
      ]);

      // `Map` est ici l'icône de la carte (lucide).
      const skillRows = new globalThis.Map<string, any[]>();
      for (const c of ((skillsRes as any).data ?? []) as any[]) {
        if (c.is_domain) continue;
        skillRows.set(c.owner_id, [...(skillRows.get(c.owner_id) ?? []), c]);
      }
      const serviceCount = new globalThis.Map<string, number>();
      for (const s of (servicesRes.data ?? []) as any[]) serviceCount.set(s.provider_user_id, (serviceCount.get(s.provider_user_id) ?? 0) + 1);

      const topicMap: Record<string, { id: string; name: string }[]> = {};
      (topicsRes.data ?? []).forEach((row: any) => {
        const uid = row.user_id;
        if (!topicMap[uid]) topicMap[uid] = [];
        if (row.topics) topicMap[uid].push({ id: row.topics.id, name: row.topics.name });
      });

      const terrMap: Record<string, { id: string; name: string; latitude?: number; longitude?: number }[]> = {};
      (terrRes.data ?? []).forEach((row: any) => {
        const uid = row.user_id;
        if (!terrMap[uid]) terrMap[uid] = [];
        if (row.territories) terrMap[uid].push({
          id: row.territories.id,
          name: row.territories.name,
          latitude: row.territories.latitude ?? undefined,
          longitude: row.territories.longitude ?? undefined,
        });
      });

      const users: ExploreUser[] = profiles.map((p) => ({
        id: p.user_id ?? "",
        user_id: p.user_id ?? "",
        name: p.name ?? "Unknown",
        avatar_url: p.avatar_url,
        headline: p.headline,
        bio: p.bio,
        role: p.role ?? "GAMECHANGER",
        xp: p.xp ?? 0,
        persona_type: (p as any).persona_type ?? "UNSET",
        created_at: p.created_at ?? "",
        topics: topicMap[p.user_id ?? ""] ?? [],
        territories: terrMap[p.user_id ?? ""] ?? [],
        skills: featuredSkills(skillRows.get(p.user_id ?? "") ?? [], 3),
        skillCount: (skillRows.get(p.user_id ?? "") ?? []).length,
        serviceCount: serviceCount.get(p.user_id ?? "") ?? 0,
      }));

      return { users, total: count ?? 0 };
    },
    staleTime: 30_000,
  });
}

// Territory level priority — lower index = more local
const LEVEL_PRIORITY: Record<string, number> = {
  TOWN: 0, LOCALITY: 1, PROVINCE: 2, REGION: 3, NATIONAL: 4, OTHER: 5, CONTINENT: 6, GLOBAL: 7,
};

/** Fetch ALL users with their lowest-level territories for the map (unpaginated). */
function useExploreUsersMap(filters: {
  search: string;
  role: string;
  topicIds: string[];
  territoryIds: string[];
}, enabled: boolean) {
  return useQuery({
    queryKey: ["explore-users-map", filters],
    enabled,
    queryFn: async (): Promise<MapUserEntry[]> => {
      let topicUserIds: string[] | null = null;
      let territoryUserIds: string[] | null = null;

      if (filters.topicIds.length > 0) {
        const { data } = await supabase.from("user_topics").select("user_id").in("topic_id", filters.topicIds);
        topicUserIds = [...new Set((data ?? []).map(d => d.user_id))];
        if (topicUserIds.length === 0) return [];
      }
      if (filters.territoryIds.length > 0) {
        const { data } = await supabase.from("user_territories").select("user_id").in("territory_id", filters.territoryIds);
        territoryUserIds = [...new Set((data ?? []).map(d => d.user_id))];
        if (territoryUserIds.length === 0) return [];
      }

      let allowedUserIds: string[] | null = null;
      if (topicUserIds && territoryUserIds) {
        const set = new Set(territoryUserIds);
        allowedUserIds = topicUserIds.filter(id => set.has(id));
        if (allowedUserIds.length === 0) return [];
      } else {
        allowedUserIds = topicUserIds ?? territoryUserIds;
      }

      let query = supabase.from("profiles_public").select("user_id, name, avatar_url, headline, role").not("name", "is", null);
      if (filters.search.trim()) {
        query = query.or(searchOr(["name", "headline"], filters.search.trim()));
      }
      if (filters.role && filters.role !== "all") query = query.eq("role", filters.role);
      if (allowedUserIds) query = query.in("user_id", allowedUserIds);
      query = query.limit(1000);

      const { data: profiles } = await query;
      if (!profiles || profiles.length === 0) return [];

      const userIds = profiles.map(p => p.user_id).filter(Boolean) as string[];

      const { data: utRows } = await supabase
        .from("user_territories")
        .select("user_id, territory_id, territories(id, name, latitude, longitude, level)")
        .in("user_id", userIds);

      // Group territories per user
      const userTerritories: Record<string, { name: string; lat: number; lng: number; level: string }[]> = {};
      for (const row of (utRows ?? []) as any[]) {
        const t = row.territories;
        if (!t || t.latitude == null || t.longitude == null) continue;
        const uid = row.user_id as string;
        if (!userTerritories[uid]) userTerritories[uid] = [];
        userTerritories[uid].push({ name: t.name, lat: t.latitude, lng: t.longitude, level: t.level ?? "OTHER" });
      }

      // For each user, keep only the lowest-level territories
      const profileMap: Record<string, typeof profiles[0]> = {};
      for (const p of profiles) if (p.user_id) profileMap[p.user_id] = p;

      const entries: MapUserEntry[] = [];
      for (const [uid, terrs] of Object.entries(userTerritories)) {
        const minPriority = Math.min(...terrs.map(t => LEVEL_PRIORITY[t.level] ?? 5));
        const lowest = terrs.filter(t => (LEVEL_PRIORITY[t.level] ?? 5) === minPriority);
        const profile = profileMap[uid];
        if (!profile) continue;
        for (const t of lowest) {
          entries.push({
            user_id: uid,
            name: profile.name ?? "Unknown",
            avatar_url: profile.avatar_url ?? null,
            headline: profile.headline ?? null,
            territory_name: t.name,
            lat: t.lat,
            lng: t.lng,
          });
        }
      }

      return entries;
    },
    staleTime: 60_000,
  });
}

// ─── Component ───────────────────────────────────────────────

export default function ExploreUsers({ bare }: { bare?: boolean }) {
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<"grid" | "map">("grid");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState<ExploreFilterValues>(defaultFilters);
  const hf = useHouseFilter();
  const { session } = useAuth();
  const isLoggedIn = !!session;

  // « Mes thématiques uniquement » : éteint par défaut sur cette page, mais le choix de la personne vaut partout.
  const myTopicsOnly = useHouseChoice() ?? false;
  const setMyTopicsOnly = writeHouseChoice;

  // When "My topics only" is active and no manual topic filter set, inject user's topics
  const effectiveTopicIds =
    myTopicsOnly && hf.hasHouses && filters.topicIds.length === 0
      ? hf.expandedTopicIds
      : filters.topicIds;

  const { data, isLoading } = useExploreUsers({
    search,
    role: filters.role,
    topicIds: effectiveTopicIds,
    territoryIds: filters.territoryIds,
    sort,
    page,
  });

  // Map data — all users, lowest-level territories, only fetched when map is active
  const { data: mapEntries, isLoading: mapLoading } = useExploreUsersMap({
    search,
    role: filters.role,
    topicIds: effectiveTopicIds,
    territoryIds: filters.territoryIds,
  }, viewMode === "map");

  const users = data?.users ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const content = (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder={isLoggedIn ? t("uiExploreUsers.searchByNameHeadlineOrBio") : t("uiExploreUsers.searchByFirstName")}
            className="pl-9"
          />
        </div>
        <Select value={sort} onValueChange={(v) => { setSort(v); setPage(0); }}>
          <SelectTrigger className="w-[150px]">
            <ArrowUpDown className="h-3.5 w-3.5 mr-1.5" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="relevance">A–Z</SelectItem>
            <SelectItem value="xp">{t("uiExploreUsers.mostXp")}</SelectItem>
            <SelectItem value="newest">{t("uiExploreUsers.newest")}</SelectItem>
          </SelectContent>
        </Select>
        <ToggleGroup type="single" value={viewMode} onValueChange={(v) => v && setViewMode(v as "grid" | "map")} className="border rounded-md">
          <ToggleGroupItem value="grid" aria-label={t("uiExploreUsers.gridView")} className="px-2.5"><LayoutGrid className="h-4 w-4" /></ToggleGroupItem>
          <ToggleGroupItem value="map" aria-label={t("uiExploreUsers.mapView")} className="px-2.5"><Map className="h-4 w-4" /></ToggleGroupItem>
        </ToggleGroup>
      </div>

      <ExploreFilters
        filters={filters}
        onChange={(f: ExploreFilterValues) => { setFilters(f); setPage(0); }}
        config={{ showTopics: true, showTerritories: true, showRole: true }}
        universeMode={hf.universeMode}
        onUniverseModeChange={hf.setUniverseMode}
        houseFilter={isLoggedIn && hf.hasHouses ? {
          active: myTopicsOnly,
          onToggle: (val: boolean) => { setMyTopicsOnly(val); setPage(0); },
          hasHouses: hf.hasHouses,
          topicNames: hf.topicNames,
          myTopicIds: hf.myTopicIds,
        } : undefined}
      />

      {!isLoggedIn && (
        <PublicExploreCTA
          message={t("uiExploreUsers.youReSeeingAPreviewLog")}
          compact
        />
      )}

      <p className="text-sm text-muted-foreground">
        {isLoading ? t("uiExploreUsers.loading") : `${total} user${total !== 1 ? "s" : ""} found`}
      </p>

      {isLoading || (viewMode === "map" && mapLoading) ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className={viewMode === "map" ? "h-[500px] rounded-xl col-span-full" : "h-48 rounded-xl"} />
          ))}
        </div>
      ) : viewMode === "map" ? (
        <Suspense fallback={<Skeleton className="h-[500px] rounded-xl" />}>
          <ExploreUsersMap entries={mapEntries ?? []} isLoggedIn={isLoggedIn} />
        </Suspense>
      ) : users.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="font-medium">{t("uiExploreUsers.noHumansFound")}</p>
          <p className="text-sm mt-1">{t("uiExploreUsers.tryAdjustingYourFiltersOrSearch")}</p>
        </div>
      ) : (
        <UserCardGrid users={users} isLoggedIn={isLoggedIn} />
      )}

      {viewMode === "grid" && totalPages > 1 && (
        <div className="flex justify-center gap-2 pt-4">
          <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>{t("uiExploreUsers.previous")}</Button>
          <span className="flex items-center text-sm text-muted-foreground px-3">{t("uiExploreUsers.page")} {page + 1} {t("commonText.of")} {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>{t("uiExploreUsers.next")}</Button>
        </div>
      )}
    </div>
  );

  if (bare) return content;

  return (
    <PageShell>
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold flex items-center gap-2">
          <Users className="h-7 w-7 text-primary" /> {t("uiExploreUsers.discoverPeople")}
        </h1>
        <p className="text-muted-foreground mt-1">{t("uiExploreUsers.browseAndConnectWithCommunityMembers")}</p>
      </div>
      {content}
    </PageShell>
  );
}

// ─── User Card Grid (with bulk follow check) ────────────────

function UserCardGrid({ users, isLoggedIn }: { users: ExploreUser[]; isLoggedIn: boolean }) {
  const userIds = useMemo(() => users.map(u => u.user_id), [users]);
  const { data: followedIds = new Set<string>() } = useFollowedUserIds(userIds);
  const { data: trustMap } = useTrustSummaryBatch("profile", userIds);
  const { gridClassName } = useExploreGridDensity();

  return (
    <div className={gridClassName}>
 {users.map((u) => (
        <UserCard key={u.id} user={u} isLoggedIn={isLoggedIn} isFollowed={followedIds.has(u.user_id)} trustSummary={trustMap?.[u.user_id]} />
      ))}
    </div>
  );
}

// ─── User Card ───────────────────────────────────────────────

function UserCard({ user, isLoggedIn, isFollowed = false, trustSummary }: { user: ExploreUser; isLoggedIn: boolean; isFollowed?: boolean; trustSummary?: import("@/hooks/useTrustSummary").TrustSummary }) {
  const { t, i18n } = useTranslation();
  const displayName = isLoggedIn ? user.name : redactName(user.name);
  const personaLabel = PERSONA_LABELS[user.persona_type];

  return (
    <Link
      to={isLoggedIn ? `/users/${user.user_id}` : "/login"}
      className="relative group block rounded-xl border border-border bg-card p-4 transition-all hover:shadow-md hover:border-primary/30"
    >
      {isLoggedIn && <FollowOnHoverButton targetUserId={user.user_id} isFollowed={isFollowed} />}
      <div className="flex items-start gap-3">
        <Avatar className="h-12 w-12 shrink-0">
          {isLoggedIn ? (
            <AvatarImage src={user.avatar_url ?? undefined} />
          ) : null}
          <AvatarFallback className="text-sm font-semibold">{user.name?.[0] ?? "?"}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm truncate group-hover:text-primary transition-colors">{displayName}</p>
          {isLoggedIn && user.headline && <p className="text-xs text-muted-foreground truncate mt-0.5">{user.headline}</p>}
          {!isLoggedIn && personaLabel && (
            <Badge variant="outline" className="text-[11px] mt-0.5">
              <Sparkles className="h-2.5 w-2.5 mr-0.5" />{personaLabel}
            </Badge>
          )}
          {isLoggedIn && (
            <Badge variant="outline" className="text-[11px] mt-1">{ROLE_LABELS[user.role] ?? user.role}</Badge>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          {isLoggedIn && user.xp > 0 && (
            <XpLevelBadge level={computeLevelFromXp(user.xp)} xp={user.xp} compact />
          )}
          {trustSummary && trustSummary.publicAttestationCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary">
              <Shield className="h-3 w-3" />
              {trustSummary.trustScoreGlobal}
            </span>
          )}
        </div>
      </div>
      {/* Trust tags */}
      {trustSummary && trustSummary.topTags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {trustSummary.topTags.slice(0, 2).map((tag) => (
            <Badge key={tag} variant="outline" className="text-[11px] px-1 py-0 h-4 bg-primary/5 border-primary/20">{tag}</Badge>
          ))}
          {trustSummary.publicAttestationCount > 0 && (
            <span className="text-[11px] text-muted-foreground">· {trustSummary.publicAttestationCount} attestation{trustSummary.publicAttestationCount !== 1 ? "s" : ""}</span>
          )}
        </div>
      )}
      {/* À propos, compétences confirmées et services (PA, 2026-12-14) */}
      {isLoggedIn && user.bio && <p className="mt-2 line-clamp-2 text-xs text-foreground/80">{postExcerpt(user.bio, 180)}</p>}
      {user.skills.length > 0 && (
        <ul className="mt-2 space-y-0.5" aria-label={t("exploreUserCard.skills")}>
          {user.skills.map((s) => (
            <li key={s.id} className="flex gap-1.5 text-xs leading-snug">
              <span aria-hidden className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-primary/60" />
              <span className="line-clamp-1">{capabilityLabel(s, i18n.language)}</span>
            </li>
          ))}
          {user.skillCount > user.skills.length && (
            <li className="text-[11px] text-muted-foreground">{t("exploreUserCard.moreSkills", { count: user.skillCount - user.skills.length })}</li>
          )}
        </ul>
      )}
      {user.serviceCount > 0 && (
        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary">
          <Briefcase className="h-3 w-3" />{t("exploreUserCard.services", { count: user.serviceCount })}
        </p>
      )}
      {user.topics.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {user.topics.slice(0, 3).map((t) => (
            <Badge key={t.id} variant="outline" className="text-[11px] px-1.5 py-0 bg-muted/50">{t.name}</Badge>
          ))}
          {user.topics.length > 3 && <span className="text-[11px] text-muted-foreground">+{user.topics.length - 3}</span>}
        </div>
      )}
      {isLoggedIn && user.territories.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {user.territories.slice(0, 2).map((t) => (
            <Badge key={t.id} variant="outline" className="text-[11px] px-1.5 py-0">{t.name}</Badge>
          ))}
          {user.territories.length > 2 && <span className="text-[11px] text-muted-foreground">+{user.territories.length - 2}</span>}
        </div>
      )}
      {!isLoggedIn && (
        <p className="text-[11px] text-muted-foreground mt-3 italic">{t("uiExploreUsers.logInToSeeFullProfile")}</p>
      )}
    </Link>
  );
}
