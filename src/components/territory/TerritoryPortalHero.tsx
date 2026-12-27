import i18n from "i18next";
import { useTranslation } from "react-i18next";
/**
 * TerritoryPortalHero.tsx
 * Hero section for the Territory Portal: a free-licence photo of the place drawn at random on each visit
 * (with its credit), breadcrumb, stats. Never an AI-generated picture (PA's decision, 2026-12-11).
 */

import { coverCreditText, coverPhotos, coversSearched, randomCover, type CoverPhoto } from "@/lib/coverCredit";
import { TerritoryLabel } from "@/hooks/useTerritoryLabel";
import { useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  MapPin, Heart, ChevronRight, Users, Compass, Shield,
  Leaf, Sprout, Star, ArrowLeft, Globe, Mountain, TreePine, Building2,
  Loader2, Info, ExternalLink,
} from "lucide-react";
import { useFollow } from "@/hooks/useFollow";
import { FollowTargetType } from "@/types/enums";
import { ShareLinkButton } from "@/components/ShareLinkButton";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { signupFor } from "@/lib/signupFor";

/* ── Types ── */
interface TerritoryAncestor {
  id: string;
  name: string;
  level: string | null;
  slug: string | null;
}

interface TerritoryPortalHeroProps {
  territory: {
    id: string;
    name: string;
    level: string;
    summary?: string | null;
    stats?: Record<string, any> | null;
    latitude?: number | null;
    longitude?: number | null;
    parent_id?: string | null;
    logo_url?: string | null;
  };
  ancestors: TerritoryAncestor[];
  memberCount: number;
  questCount: number;
  guildCount: number;
  naturalSystemCount: number;
  stewards: Array<{ user_id: string; name: string; avatar_url: string | null }>;
  isPioneerTerritory: boolean;
  onUnlock: () => void;
  onBack: () => void;
}

/* ── Level helpers ── */
const LEVEL_ICON: Record<string, React.ElementType> = {
  GLOBAL: Globe,
  CONTINENT: Mountain,
  NATIONAL: Building2,
  REGION: Mountain,
  PROVINCE: MapPin,
  TOWN: MapPin,
  LOCALITY: MapPin,
  BIOREGION: Leaf,
};

const LEVEL_LABEL: Record<string, string> = {
  get GLOBAL() { return i18n.t("commonText.label.global"); },
  get CONTINENT() { return i18n.t("commonText.label.continent"); },
  get NATIONAL() { return i18n.t("commonText.label.country"); },
  get REGION() { return i18n.t("commonText.label.regionBioregion"); },
  get PROVINCE() { return i18n.t("commonText.label.province"); },
  get TOWN() { return i18n.t("commonText.label.town"); },
  get LOCALITY() { return i18n.t("commonText.label.locality"); },
  get BIOREGION() { return i18n.t("commonText.label.bioregion"); },
};

/* ── Free photos of the place: searched once on Wikidata and Commons when the territory has none yet ── */
function useCoverPhotos(territoryId: string, searched: boolean) {
  return useQuery({
    queryKey: ["territory-cover-photos", territoryId],
    enabled: !searched,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("generate-territory-cover", {
        body: { territory_id: territoryId },
      });
      if (error) throw error;
      return ((data as any)?.photos ?? []) as CoverPhoto[];
    },
  });
}

/* ── Stat pill ── */
function StatPill({
  icon: Icon, value, label, color = "text-muted-foreground",
}: { icon: React.ElementType; value: number | string; label: string; color?: string }) {
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <Icon className={cn("h-4 w-4", color)} />
      <span className="font-semibold text-foreground">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

/* ── Main component ── */
export function TerritoryPortalHero({
  territory,
  ancestors,
  memberCount,
  questCount,
  guildCount,
  naturalSystemCount,
  stewards,
  isPioneerTerritory,
  onUnlock,
  onBack,
}: TerritoryPortalHeroProps) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { isFollowing, toggle: toggleFollow, isLoading: followLoading } =
    useFollow(FollowTargetType.TERRITORY, territory.id);

  const LevelIcon = LEVEL_ICON[territory.level?.toUpperCase()] ?? MapPin;

  // A new photo on each visit: the draw is made once per mount, so it does not change while reading.
  const searched = coversSearched(territory.stats);
  const { data: searchedPhotos, isLoading: searching } = useCoverPhotos(territory.id, searched);
  const stored = coverPhotos(territory.stats);
  const photos = stored.length || searched ? stored : coverPhotos({ cover_photos: searchedPhotos ?? [] });
  const [draw] = useState(() => Math.random());
  const cover = randomCover(photos, draw);

  return (
    <div className="relative w-full overflow-hidden rounded-2xl">
      {/* ── Banner ── */}
      <div className="relative h-56 sm:h-72 w-full overflow-hidden">
        {cover ? (
          <div
            className="absolute inset-0 bg-cover bg-center transition-opacity duration-1000"
            style={{ backgroundImage: `url(${cover.url})` }}
          />
        ) : (
          // No free photo of the place: a plain ground rather than an invented picture.
          <div className="absolute inset-0 bg-gradient-to-br from-primary/15 via-muted to-secondary/20 flex items-center justify-center">
            <LevelIcon className="h-24 w-24 text-primary/10" aria-hidden />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
        {searching && !cover && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/60">
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-background/80 backdrop-blur-sm rounded-lg px-3 py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t("uiTerritoryPortalHero.generatingLandscape")}
            </div>
          </div>
        )}
        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
          {isPioneerTerritory && (
            <Badge className="gap-1.5 bg-warning/90 text-white border-0 backdrop-blur-sm">
              <Star className="h-3 w-3 fill-white" /> {t("uiTerritoryPortalHero.unchartedTerritory")}
            </Badge>
          )}
          {cover && (
            <Popover>
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <Button variant="secondary" size="icon" aria-label={t("uiTerritoryPortalHero.photoCredit")} className="h-8 w-8 rounded-full bg-background/80 text-foreground backdrop-blur-sm hover:bg-background">
                      <Info className="h-4 w-4" />
                    </Button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="max-w-[min(20rem,calc(100vw-2rem))] break-words">
                  {coverCreditText(cover.credit)}
                </TooltipContent>
              </Tooltip>
              <PopoverContent side="bottom" align="end" className="space-y-3 text-xs">
                <p className="break-words">{coverCreditText(cover.credit)}</p>
                <div className="flex flex-wrap gap-3">
                  <a href={cover.credit.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                    {t("uiTerritoryPortalHero.photoSource")} <ExternalLink className="h-3 w-3" />
                  </a>
                  {cover.credit.license_url && (
                    <a href={cover.credit.license_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      {cover.credit.license} <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
        <button
          onClick={onBack}
          className="absolute top-4 left-4 inline-flex items-center gap-1 text-xs text-white/80 hover:text-white bg-black/30 backdrop-blur-sm rounded-lg px-3 py-1.5 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t("uiTerritoryPortalHero.back")}
        </button>
      </div>

      {/* ── Content area ── */}
      <div className="px-4 pb-4 -mt-10 relative z-10">
        {ancestors.length > 0 && (
          <nav className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground mb-3">
            {ancestors.map((a, i) => (
              <span key={a.id} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="h-3 w-3 opacity-40" />}
                <Link
                  to={`/territories/${a.slug ?? a.id}`}
                  className="hover:text-foreground transition-colors"
                >
                  <TerritoryLabel territory={a} />
                </Link>
              </span>
            ))}
            <ChevronRight className="h-3 w-3 opacity-40" />
            <span className="text-foreground font-medium">{territory.name}</span>
          </nav>
        )}

        {/* Sur téléphone, les boutons passent sous le nom : ils le recouvraient (« Joigny » sous « Suivre »). */}
        <div className="flex flex-wrap items-start gap-3">
          {territory.logo_url ? (
            <img
              src={territory.logo_url}
              alt={`${territory.name} logo`}
              className="h-14 w-14 rounded-xl border border-primary/20 object-cover shrink-0 mt-0.5"
            />
          ) : (
            <div className="h-14 w-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
              <LevelIcon className="h-7 w-7 text-primary" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-display font-bold text-foreground leading-tight">
                {territory.name}
              </h1>
              <Badge variant="outline" className="text-[11px] shrink-0">
                {t(`uiTerritoryPortalHero.level.${territory.level?.toUpperCase()}`, { defaultValue: LEVEL_LABEL[territory.level?.toUpperCase()] ?? territory.level })}
              </Badge>
            </div>
            {territory.summary && (
              <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{territory.summary}</p>
            )}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
            {isPioneerTerritory ? (
              <Button size="sm" onClick={onUnlock} className="gap-1.5 bg-warning hover:bg-warning text-white">
                <Sprout className="h-3.5 w-3.5" /> {t("uiTerritoryPortalHero.pioneer")}
              </Button>
            ) : (
              currentUser.id ? (
                <Button
                  size="sm"
                  variant={isFollowing ? "secondary" : "default"}
                  onClick={toggleFollow}
                  disabled={followLoading}
                  className="gap-1.5"
                >
                  <Heart className={cn("h-3.5 w-3.5", isFollowing && "fill-current")} />
                  {isFollowing ? t("uiTerritoryPortalHero.following") : t("uiTerritoryPortalHero.follow")}
                </Button>
              ) : (
                // Un visiteur voyait « Suivre » grisé, sans explication : il passe par l'inscription, retour ici.
                <Button size="sm" asChild className="gap-1.5">
                  <Link to={signupFor(`/territories/${territory.id}`)}>
                    <Heart className="h-3.5 w-3.5" /> {t("uiTerritoryPortalHero.follow")}
                  </Link>
                </Button>
              )
            )}
            <ShareLinkButton
              entityType="territory"
              entityId={territory.id}
              entityName={territory.name}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 mt-4 pt-4 border-t border-border/60">
          <StatPill icon={Users} value={memberCount} label={t("uiTerritoryPortalHero.stat.members", { count: Number(memberCount) || 0 })} color="text-blue-500" />
          <StatPill icon={Compass} value={questCount} label={t("uiTerritoryPortalHero.stat.quests", { count: Number(questCount) || 0 })} color="text-violet-500" />
          <StatPill icon={Shield} value={guildCount} label={t("uiTerritoryPortalHero.stat.guilds", { count: Number(guildCount) || 0 })} color="text-warning-foreground" />
          <StatPill icon={Leaf} value={naturalSystemCount} label={t("uiTerritoryPortalHero.naturalSystems")} color="text-success-foreground" />
        </div>

        {isPioneerTerritory && (
          <div className="mt-4 rounded-xl border border-warning/30 bg-warning/5 p-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-warning/15 flex items-center justify-center shrink-0">
                <TreePine className="h-5 w-5 text-warning-foreground" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-warning-foreground ">
                  {t("uiTerritoryPortalHero.thisTerritoryHasNoStewardYet")}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("uiTerritoryPortalHero.beTheFirstToPlantRoots")}
                </p>
              </div>
              <Button
                size="sm"
                onClick={onUnlock}
                className="shrink-0 bg-warning hover:bg-warning text-white border-0"
              >
                {t("uiTerritoryPortalHero.unlock")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
