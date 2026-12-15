import { useState } from "react";
/**
 * TerritoryGuestPortal.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * The "Portal" tab — a public-facing, guest-optimised landing experience.
 * Visible to anyone without an account or without being linked to this territory.
 *
 * Sections (« Résumé » tab):
 *  1. The territory in its own words (summary), or what lives here
 *  2. Guilds, organisations, quests and natural systems: the active ones first, then those that already
 *     present themselves (description or picture) without activity yet, unclaimed pages labelled
 *     — one query, territory_highlights, over the territory and everything it contains
 *  3. Open needs of those quests (3 at most, territory_needs), hidden when there are none
 *  4. Map, sub-territories to explore
 *  5. Join CTA
 * People attached to the territory are not shown to visitors (PA's decision).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { Link, useNavigate } from "react-router-dom";
import { TerritoryLabel } from "@/hooks/useTerritoryLabel";
import { useTranslation } from "react-i18next";
import { GuestContentGate } from "@/components/GuestContentGate";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Compass, Users, Shield, Leaf, ArrowRight, MapPin, Sprout, Heart, Building2,
} from "lucide-react";
import {
  allActive, highlightChip, highlightExcerpt, highlightImage, normalizeHighlights,
  type HighlightChip, type HighlightGuild, type HighlightQuest, type HighlightSystem,
} from "@/lib/territoryHighlights";
import { TerritoryNeedsPreview } from "@/components/territory/TerritoryNeedsTab";

/* ── Types ── */
interface TerritoryGuestPortalProps {
  territory: {
    id: string;
    name: string;
    level: string;
    summary?: string | null;
    stats?: Record<string, any> | null;
    latitude?: number | null;
    longitude?: number | null;
  };
  memberCount: number;
  questCount: number;
  guildCount: number;
  naturalSystemCount: number;
  stewardCount?: number;
  isAuthenticated: boolean;
  isAlreadyMember: boolean;
}

/* ── Hooks ── */
/** What the territory holds: active items first, then notable ones (one query). */
function useTerritoryHighlights(territoryId: string) {
  return useQuery({
    queryKey: ["territory-highlights", territoryId],
    enabled: !!territoryId,
    staleTime: 120_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("territory_highlights", { p_territory_id: territoryId, p_limit: 6 });
      if (error) throw error;
      return normalizeHighlights(data);
    },
  });
}

function useSubTerritories(territoryId: string) {
  return useQuery({
    queryKey: ["territory-guest-portal", territoryId],
    enabled: !!territoryId,
    staleTime: 120_000,
    queryFn: async () => {
      // Les personnes rattachées au territoire ne sont pas montrées aux visiteurs (décision de PA).
      const { data } = await supabase
        .from("territories")
        .select("id, name, name_i18n, level, slug, stats")
        .eq("parent_id", territoryId)
        .eq("is_deleted", false)
        .order("name")
        .limit(12);
      return data ?? [];
    },
  });
}

/* ── Section title ── */
function SectionTitle({ icon: Icon, title, hint, action }: { icon: React.ElementType; title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-4">
      <div>
        <h3 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
          <Icon className="h-5 w-5 text-primary" /> {title}
        </h3>
        {hint && <p className="text-sm text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/* ── « À revendiquer » / « Pas encore d'activité » ── */
function HighlightChipLabel({ chip }: { chip: HighlightChip }) {
  const { t } = useTranslation();
  if (!chip) return null;
  return (
    <span
      title={chip === "toClaim" ? t("territoryHighlights.chip.toClaimHint") : undefined}
      className={chip === "toClaim"
        ? "inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400"
        : "inline-flex items-center rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"}
    >
      {t(`territoryHighlights.chip.${chip}`)}
    </span>
  );
}

/* ── Guild or organisation card: logo, name, one line of presentation ── */
function EntityHighlightCard({ item, to }: { item: HighlightGuild; to: string }) {
  const { t } = useTranslation();
  const excerpt = highlightExcerpt(item.description);
  const chip = highlightChip(item);
  return (
    <Link to={to} className="group">
      <Card className="h-full hover:border-primary/40 transition-all">
        <CardContent className="p-4 flex gap-3">
          <Avatar className="h-12 w-12 rounded-xl shrink-0">
            <AvatarImage src={highlightImage(item) ?? undefined} className="object-cover" />
            <AvatarFallback className="rounded-xl bg-amber-500/10 text-amber-600 font-semibold">{item.name?.charAt(0)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground group-hover:text-primary transition-colors line-clamp-1">{item.name}</p>
            {excerpt && <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{excerpt}</p>}
            {(item.quests > 0 || item.updates > 0 || chip) && (
              <p className="text-[11px] text-muted-foreground/80 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                {chip && <HighlightChipLabel chip={chip} />}
                {item.quests > 0 && <span>{t("territoryHighlights.questsRunning", { count: item.quests })}</span>}
                {item.updates > 0 && <span>{t("territoryHighlights.recentNews", { count: item.updates })}</span>}
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

/* ── Quest card ── */
function QuestHighlightCard({ quest }: { quest: HighlightQuest }) {
  const { t } = useTranslation();
  const excerpt = highlightExcerpt(quest.description);
  return (
    <Link to={`/quests/${quest.id}`} className="group">
      <Card className="h-full overflow-hidden hover:border-primary/40 transition-all">
        {quest.cover_image_url && (
          <div className="h-28 w-full overflow-hidden">
            <img src={quest.cover_image_url} alt="" className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform" />
          </div>
        )}
        <CardContent className="p-4">
          {quest.guild_name && <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1 line-clamp-1">{quest.guild_name}</p>}
          <p className="font-medium text-foreground group-hover:text-primary transition-colors line-clamp-2">{quest.title}</p>
          {excerpt && <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{excerpt}</p>}
          <p className="text-[11px] text-muted-foreground/80 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <HighlightChipLabel chip={highlightChip(quest)} />
            {quest.participants > 0 && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{t("territoryHighlights.people", { count: quest.participants })}</span>}
            {quest.updates > 0 && <span>{t("territoryHighlights.recentNews", { count: quest.updates })}</span>}
            {quest.open_needs > 0 && <span className="text-primary">{t("territoryHighlights.openNeeds", { count: quest.open_needs })}</span>}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}

/* ── Natural system card ── */
function SystemHighlightCard({ system }: { system: HighlightSystem }) {
  const { t } = useTranslation();
  const excerpt = highlightExcerpt(system.description, 90);
  const chip = highlightChip(system);
  return (
    <Link to={`/natural-systems/${system.id}`} className="group">
      <Card className="h-full overflow-hidden hover:border-green-500/40 transition-all">
        <div className="h-24 w-full overflow-hidden bg-gradient-to-br from-green-500/15 to-emerald-500/5 flex items-center justify-center">
          {system.picture_url
            ? <img src={system.picture_url} alt="" className="h-full w-full object-cover" />
            : <Leaf className="h-8 w-8 text-green-600/40" aria-hidden />}
        </div>
        <CardContent className="p-3">
          <p className="text-sm font-medium text-foreground group-hover:text-green-600 transition-colors line-clamp-1">{system.name}</p>
          {system.system_type && (
            <p className="text-[11px] text-muted-foreground">{t(`territoryHighlights.systemType.${system.system_type}`, system.system_type)}</p>
          )}
          {excerpt && <p className="text-[11px] text-muted-foreground line-clamp-2 mt-1 leading-relaxed">{excerpt}</p>}
          {chip && <div className="mt-1.5"><HighlightChipLabel chip={chip} /></div>}
          {(system.quests > 0 || system.allies > 0) && (
            <p className="text-[11px] text-green-700 dark:text-green-400 mt-1.5 flex flex-wrap gap-x-3">
              {system.quests > 0 && <span>{t("territoryHighlights.questsCaring", { count: system.quests })}</span>}
              {system.allies > 0 && <span>{t("territoryHighlights.allies", { count: system.allies })}</span>}
            </p>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}

/* ── Main component ── */
export function TerritoryGuestPortal({
  territory,
  memberCount,
  questCount,
  guildCount,
  naturalSystemCount,
  stewardCount = 0,
  isAuthenticated,
  isAlreadyMember,
}: TerritoryGuestPortalProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [settingTerritory, setSettingTerritory] = useState(false);
  // « Définir comme mon territoire » : ajouté d'un clic (la page de réglages visée n'existait pas).
  const setAsMyTerritory = async () => {
    if (!user?.id || settingTerritory) return;
    setSettingTerritory(true);
    const { error } = await supabase.from("user_territories").upsert(
      { user_id: user.id, territory_id: territory.id },
      { onConflict: "user_id,territory_id", ignoreDuplicates: true },
    );
    setSettingTerritory(false);
    if (error) { toast({ title: t("guestPortal.territorySetError"), variant: "destructive" }); return; }
    toast({ title: t("guestPortal.territorySet", { name: territory.name }) });
    qc.invalidateQueries({ queryKey: ["territory-is-member", territory.id] });
    qc.invalidateQueries({ queryKey: ["user-territories"] });
  };
  const { data: highlights } = useTerritoryHighlights(territory.id);
  const { data: subTerritories = [] } = useSubTerritories(territory.id);
  const guilds = highlights?.guilds ?? [];
  const organisations = highlights?.organisations ?? [];
  const quests = highlights?.quests ?? [];
  const systems = highlights?.natural_systems ?? [];
  const isQuiet = guildCount === 0 && questCount === 0 && naturalSystemCount === 0 && stewardCount === 0;

  return (
    <div className="space-y-12">
      {/* ── Intro: the territory in its own words, or what lives here ── */}
      <section className="max-w-3xl">
        <h2 className="text-2xl font-display font-bold text-foreground mb-3 text-balance">
          {isQuiet ? t("guestPortal.quietTitle", { name: territory.name }) : t("guestPortal.introTitle", { name: territory.name })}
        </h2>
        {territory.summary && <p className="text-base text-foreground/90 leading-relaxed mb-2">{territory.summary}</p>}
        <p className="text-base text-muted-foreground leading-relaxed">
          {isQuiet ? t("guestPortal.quietText", { name: territory.name }) : t("guestPortal.introText", { name: territory.name })}
        </p>
      </section>

      {/* ── Guilds: active first, then those already presenting themselves (unclaimed pages labelled) ── */}
      {guilds.length > 0 && (
        <section>
            <SectionTitle
              icon={Shield}
              title={t(allActive(guilds) ? "territoryHighlights.guildsTitle" : "territoryHighlights.guildsNotableTitle")}
              hint={t(allActive(guilds) ? "territoryHighlights.guildsHint" : "territoryHighlights.notableHint", { name: territory.name })}
              action={<Link to={`/territories/${territory.id}?tab=ecosystem`} className="text-sm text-primary hover:underline flex items-center gap-1 shrink-0">{t("guestPortal.viewAll")} <ArrowRight className="h-3.5 w-3.5" /></Link>}
            />
            {/* Visitors see the titles, the cards stay behind the sign-up gate as before. */}
            <GuestContentGate blur>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {guilds.map((g) => <EntityHighlightCard key={g.id} item={g} to={`/guilds/${g.id}`} />)}
              </div>
            </GuestContentGate>
          </section>
      )}

      {/* ── Organisations located here, pages awaiting their organisation included ── */}
      {organisations.length > 0 && (
        <section>
          <SectionTitle
            icon={Building2}
            title={t(allActive(organisations) ? "territoryHighlights.organisationsTitle" : "territoryHighlights.organisationsNotableTitle")}
            hint={t(allActive(organisations) ? "territoryHighlights.organisationsHint" : "territoryHighlights.notableHint", { name: territory.name })}
            action={<Link to={`/territories/${territory.id}?tab=ecosystem`} className="text-sm text-primary hover:underline flex items-center gap-1 shrink-0">{t("guestPortal.viewAll")} <ArrowRight className="h-3.5 w-3.5" /></Link>}
          />
          <GuestContentGate blur>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {organisations.map((o) => <EntityHighlightCard key={o.id} item={o} to={`/companies/${o.id}`} />)}
            </div>
          </GuestContentGate>
        </section>
      )}

      {/* ── Quests: active first, then those already presenting themselves ── */}
      {quests.length > 0 && (
        <section>
            <SectionTitle
              icon={Compass}
              title={t(allActive(quests) ? "territoryHighlights.questsTitle" : "territoryHighlights.questsNotableTitle")}
              hint={t(allActive(quests) ? "territoryHighlights.questsHint" : "territoryHighlights.questsNotableHint")}
              action={<Link to={`/territories/${territory.id}?tab=quests`} className="text-sm text-primary hover:underline flex items-center gap-1 shrink-0">{t("guestPortal.viewAll")} <ArrowRight className="h-3.5 w-3.5" /></Link>}
            />
            <GuestContentGate blur>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {quests.map((q) => <QuestHighlightCard key={q.id} quest={q} />)}
              </div>
            </GuestContentGate>
          </section>
      )}

      {/* ── Open needs: where to help, readable without an account for public quests ── */}
      <TerritoryNeedsPreview territoryId={territory.id} territoryName={territory.name} />

      {/* ── Natural systems: most mobilised first, then those already described ── */}
      {systems.length > 0 && (
        <section>
          <SectionTitle
            icon={Leaf}
            title={t(allActive(systems) ? "territoryHighlights.systemsTitle" : "territoryHighlights.systemsNotableTitle")}
            hint={t(allActive(systems) ? "territoryHighlights.systemsHint" : "territoryHighlights.systemsNotableHint")}
            action={<Link to={`/territories/${territory.id}?tab=living`} className="text-sm text-primary hover:underline flex items-center gap-1 shrink-0">{t("guestPortal.viewAll")} <ArrowRight className="h-3.5 w-3.5" /></Link>}
          />
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            {systems.map((ns) => <SystemHighlightCard key={ns.id} system={ns} />)}
          </div>
        </section>
      )}

      {isQuiet && (
        <section className="rounded-2xl border border-dashed border-primary/30 bg-primary/[0.03] p-6 flex gap-4 items-start max-w-3xl">
          <Sprout className="h-8 w-8 text-primary/60 shrink-0" />
          <div>
            <p className="font-medium text-foreground">{t("guestPortal.pristineTitle")}</p>
            <p className="text-sm text-muted-foreground mt-1">{t("guestPortal.pristineHint")}</p>
          </div>
        </section>
      )}

      {/* ── Location Map ── */}
      {territory.latitude && territory.longitude && (
        <section>
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
            {t("guestPortal.location")}
          </h3>
          <div className="rounded-2xl border border-border/60 overflow-hidden" style={{ height: 260 }}>
            <MapContainer
              center={[territory.latitude, territory.longitude]}
              zoom={territory.level === "TOWN" || territory.level === "LOCALITY" ? 12 : territory.level === "PROVINCE" || territory.level === "REGION" ? 8 : 5}
              scrollWheelZoom={false}
              style={{ height: "100%", width: "100%" }}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <Marker
                position={[territory.latitude, territory.longitude]}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="background: hsl(var(--primary)); width: 14px; height: 14px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 8px rgba(0,0,0,0.4);"></div>`,
                  iconSize: [14, 14],
                  iconAnchor: [7, 7],
                })}
              >
                <Popup>
                  <span className="text-xs font-medium">{territory.name}</span>
                </Popup>
              </Marker>
            </MapContainer>
          </div>
        </section>
      )}

      {/* ── Section 6: Sub-territories ── */}
      {subTerritories.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
            {t("guestPortal.exploreWithin", { name: territory.name })}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
            {subTerritories.map((t: any) => (
              <Link
                key={t.id}
                to={`/territories/${t.slug ?? t.id}`}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border/60 hover:border-primary/40 hover:bg-muted/30 transition-all group"
              >
                <MapPin className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                <span className="text-xs font-medium text-foreground group-hover:text-primary transition-colors truncate">
                  <TerritoryLabel territory={t} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Section 7: Join CTA ── */}
      {!isAlreadyMember && (
        <section className="rounded-2xl border border-primary/20 bg-primary/5 p-6 text-center">
          <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Heart className="h-6 w-6 text-primary" />
          </div>
          <h3 className="text-base font-display font-bold text-foreground mb-2">
            {t("guestPortal.joinCommunity", { name: territory.name })}
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">
            {t("guestPortal.joinHint")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {isAuthenticated ? (
              <Button
                size="sm"
                onClick={setAsMyTerritory}
                disabled={settingTerritory}
                className="gap-1.5"
              >
                <MapPin className="h-3.5 w-3.5" /> {t("guestPortal.setAsMyTerritory")}
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  onClick={() => navigate(`/signup?territory=${territory.id}`)}
                  className="gap-1.5"
                >
                  <Sprout className="h-3.5 w-3.5" /> {t("guestPortal.joinCtg")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/login?redirect=/territories/${territory.id}`)}
                >
                  {t("guestPortal.signIn")}
                </Button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
