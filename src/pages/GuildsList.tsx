import { useState } from "react";
import { useTerritoryLabel } from "@/hooks/useTerritoryLabel";
import { Switch } from "@/components/ui/switch";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Shield, Plus, Loader2 } from "lucide-react";
import { GuildListCard } from "@/components/guild/GuildListCard";
import { guildCardView, sharedTopicIds } from "@/lib/guildCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageShell } from "@/components/PageShell";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { HoldForPiSwitch } from "@/components/guild/HoldForPiSwitch";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { GuildType } from "@/types/enums";
import { useGuilds, useCreateGuild } from "@/hooks/useSupabaseData";
import { usePlanExtraGate } from "@/components/plans/PlanExtraDialog";
import { isAdmin as checkIsGlobalAdmin } from "@/lib/admin";
import { ExploreFilters, ExploreFilterValues, defaultFilters, applySortBy } from "@/components/ExploreFilters";
import { useHouseFilter } from "@/hooks/useHouseFilter";
import { PublicExploreCTA } from "@/components/PublicExploreCTA";

import { useExploreGridDensity } from "@/pages/ExploreHub";
import { useTranslation } from "react-i18next";
import { useGuildMemberCounts } from "@/hooks/useGuildMemberCounts";

export default function GuildsList({ bare, hideFilters, externalFilters, externalHouseFilter, externalCreateOpen, onExternalCreateOpenChange }: { bare?: boolean; hideFilters?: boolean; externalFilters?: ExploreFilterValues; externalHouseFilter?: ReturnType<typeof useHouseFilter>; externalCreateOpen?: boolean; onExternalCreateOpenChange?: (open: boolean) => void }) {
  const { t } = useTranslation();
  const territoryLabel = useTerritoryLabel();
  const { gridClassName } = useExploreGridDensity();
  const currentUser = useCurrentUser();
  const { session } = useAuth();
  const isLoggedIn = !!session;
  const { toast } = useToast();
  const [filters, setFilters] = useState<ExploreFilterValues>(defaultFilters);
  const activeFilters = externalFilters ?? filters;
  const [internalCreateOpen, setInternalCreateOpen] = useState(false);
  const createOpen = externalCreateOpen ?? internalCreateOpen;
  const setCreateOpen = (open: boolean) => {
    onExternalCreateOpenChange?.(open);
    setInternalCreateOpen(open);
  };
  const [gName, setGName] = useState("");
  const [gDesc, setGDesc] = useState("");
  const [gType, setGType] = useState<GuildType>(GuildType.GUILD);
  const [gDraft, setGDraft] = useState(false);
  const [gPi, setGPi] = useState(false);

  const isAdm = checkIsGlobalAdmin(currentUser.email);
  const { data: guildsData, isLoading } = useGuilds();
  const createGuildMut = useCreateGuild();
  const guildGate = usePlanExtraGate("guild", { lazy: true });
  const ownHf = useHouseFilter();
  const hf = externalHouseFilter ?? ownHf;

  const allGuilds = guildsData ?? [];

  const preFiltered = hf.applyHouseFilter(allGuilds, (g) =>
    (g.guild_topics ?? []).map((gt: any) => gt.topic_id)
  );

  const filtered = applySortBy(preFiltered.filter((g) => {
    if (g.is_draft && !isAdm && g.created_by_user_id !== currentUser.id) return false;
    if (activeFilters.topicIds.length > 0 && !g.guild_topics?.some((gt: any) => activeFilters.topicIds.includes(gt.topic_id))) return false;
    if (activeFilters.territoryIds.length > 0 && !g.guild_territories?.some((gt: any) => activeFilters.territoryIds.includes(gt.territory_id))) return false;
    if (activeFilters.guildType !== "all" && g.type !== activeFilters.guildType) return false;
    return true;
  }), activeFilters.sortBy);
  // Un thème présent sur toutes les cartes affichées (« Tiers-lieux » dans une liste de lieux) n'apprend rien.
  const redundantTopicIds = sharedTopicIds(filtered);
  // Un visiteur ne lit pas guild_members : ses cartes prennent le nombre public.
  const { data: publicCounts } = useGuildMemberCounts(filtered.map((g) => g.id), !isLoggedIn);

  const handleCreate = async () => {
    if (!gName.trim()) return;
    try {
      const created: any = await createGuildMut.mutateAsync({ name: gName, description: gDesc, type: gType, isDraft: gDraft, holdForPi: gPi });
      setCreateOpen(false);
      setGName(""); setGDesc(""); setGType(GuildType.GUILD); setGDraft(false); setGPi(false);
      if (created?.hold_error) toast({ title: t("stewardship.holdFailed"), description: t(`stewardship.errors.${created.hold_error}`), variant: "destructive" });
      else toast({ title: t(created?.held_for_pi ? "stewardship.heldToast" : "uiGuildsList.guildCreated"), description: gName });
    } catch (err: any) {
      // Au-delà des guildes incluses dans le plan, la base refuse : on propose de payer en crédits puis de recommencer.
      if (guildGate.handleError(err, handleCreate)) return;
      toast({ title: t("uiGuildsList.error"), description: err.message, variant: "destructive" });
    }
  };

  const createDialog = (
    <Dialog open={createOpen} onOpenChange={setCreateOpen}>
      {!hideFilters && (
        <DialogTrigger asChild>
          <Button size="sm"><Plus className="h-4 w-4 mr-1" /> {t("uiGuildsList.createGuild")}</Button>
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader><DialogTitle>{t("uiGuildsList.createANewGuild")}</DialogTitle></DialogHeader>
        <div className="space-y-4 mt-2">
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiGuildsList.name")}</label>
            <Input value={gName} onChange={e => setGName(e.target.value)} placeholder={t("uiGuildsList.guildName")} maxLength={80} />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiGuildsList.description")}</label>
            <Textarea value={gDesc} onChange={e => setGDesc(e.target.value)} placeholder={t("uiGuildsList.whatIsYourGuildAbout")} maxLength={500} className="resize-none" />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiGuildsList.type")}</label>
            <Select value={gType} onValueChange={v => setGType(v as GuildType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={GuildType.GUILD}>{t("uiGuildsList.guild")}</SelectItem>
                <SelectItem value={GuildType.NETWORK}>{t("uiGuildsList.network")}</SelectItem>
                <SelectItem value={GuildType.COLLECTIVE}>{t("uiGuildsList.collective")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">{t("uiGuildsList.saveAsDraft")}</label>
            <Switch checked={gDraft} onCheckedChange={setGDraft} />
          </div>
          <HoldForPiSwitch checked={gPi} onCheckedChange={setGPi} />
          <Button onClick={handleCreate} disabled={!gName.trim() || createGuildMut.isPending} className="w-full">
            {createGuildMut.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            {t("uiGuildsList.createGuild")}
          </Button>
        </div>
      </DialogContent>
      {guildGate.dialog}
    </Dialog>
  );

  return (
    <PageShell bare={bare}>
      {/* Render standalone dialog for external trigger */}
      {hideFilters && createDialog}
      {!hideFilters && (
        <>
           <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
             <h1 className="font-display text-3xl font-bold flex items-center gap-2">
               <Shield className="h-7 w-7 text-primary" /> {t("uiGuildsList.guilds")}
             </h1>
             {isLoggedIn && createDialog}
           </div>

          {!isLoggedIn && (
            <PublicExploreCTA
              message={t("uiGuildsList.thisIsAPreviewOfThe")}
              className="mb-6"
            />
          )}

          <div className="mb-6">
            <ExploreFilters
              filters={activeFilters}
              onChange={setFilters}
              config={{ showTopics: true, showTerritories: true, showGuildType: true }}
              houseFilter={{
                active: hf.houseFilterActive,
                onToggle: hf.setHouseFilterActive,
                hasHouses: hf.hasHouses,
                topicNames: hf.topicNames,
                myTopicIds: hf.myTopicIds,
              }}
              universeMode={hf.universeMode}
              onUniverseModeChange={hf.setUniverseMode}
            />
          </div>
        </>
      )}

      {isLoading && (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}

      <div className={gridClassName}>
 {filtered.map((guild, i) => {
          const view = guildCardView(guild, { hideTopicIds: [...activeFilters.topicIds, ...redundantTopicIds], territoryLabel, memberCount: isLoggedIn ? undefined : publicCounts?.get(guild.id) });
          return (
            <motion.div key={guild.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.04 }}>
              <GuildListCard guildId={guild.id} name={guild.name} type={guild.type} view={view} isLoggedIn={isLoggedIn} />
            </motion.div>
          );
        })}
        {!isLoading && filtered.length === 0 && (
          <div className="col-span-full text-center py-12">
            <p className="text-muted-foreground">{t("uiGuildsList.noGuildsMatchYourFilters")}</p>
            {hf.houseFilterActive && (
              <Button variant="link" size="sm" className="mt-2" onClick={() => hf.setHouseFilterActive(false)}>
                {t("uiGuildsList.tryShowingAllHouses")}
              </Button>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
