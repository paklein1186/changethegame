import { useTranslation } from "react-i18next";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ArrowRight, Building2, Compass, Loader2, MapPin, Shield, Users } from "lucide-react";
import { FollowersDialog } from "@/components/FollowersDialog";
import { EntityHighlightCard, QuestHighlightCard, SectionTitle } from "@/components/highlights/HighlightCards";
import { allActive } from "@/lib/territoryHighlights";
import { normalizeTopicOverview, type TopicPerson } from "@/lib/topicOverview";

const TopicActorsMap = lazy(() => import("@/components/topic/TopicActorsMap"));

interface Props {
  topicId: string;
  topicName: string;
}

function TopicConnectedHumans({ topicId }: { topicId: string }) {
  const { t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data: count = 0 } = useQuery({
    queryKey: ["topic-connected-humans", topicId],
    queryFn: async () => {
      const { count } = await supabase
        .from("user_topics")
        .select("id", { count: "exact", head: true })
        .eq("topic_id", topicId);
      return count || 0;
    },
    enabled: !!topicId,
  });

  // Un visiteur ne lit pas qui s'intéresse à la thématique : « 0 » serait faux, on ne montre rien.
  if (count === 0) return null;

  return (
    <>
      <button
        onClick={() => setDialogOpen(true)}
        className="rounded-lg border border-border bg-card px-4 py-2 flex items-baseline gap-2 hover:border-primary/30 transition-all cursor-pointer"
      >
        <p className="text-lg font-bold text-primary">{count}</p>
        <p className="text-sm text-muted-foreground">{t("uiTopicOverviewTab.connectedHumans")}</p>
      </button>
      <FollowersDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        targetId={topicId}
        targetType="TOPIC"
        mode="followers"
      />
    </>
  );
}

function TopicFollowers({ topicId }: { topicId: string }) {
  const { t } = useTranslation();
  const { data: count = 0 } = useQuery({
    queryKey: ["topic-followers", topicId],
    queryFn: async () => {
      const { count } = await supabase
        .from("follows")
        .select("id", { count: "exact", head: true })
        .eq("target_id", topicId)
        .eq("target_type", "TOPIC");
      return count || 0;
    },
    enabled: !!topicId,
  });

  if (count === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-card px-4 py-2 flex items-baseline gap-2">
      <p className="text-lg font-bold text-primary">{count}</p>
      <p className="text-sm text-muted-foreground">{t("uiTopicOverviewTab.followers")}</p>
    </div>
  );
}

function TopicEntityStats({ topicId }: { topicId: string }) {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ["topic-entity-stats", topicId],
    queryFn: async () => {
      const [quests, guilds, companies, services, courses] = await Promise.all([
        supabase.from("quest_topics").select("id", { count: "exact", head: true }).eq("topic_id", topicId),
        supabase.from("guild_topics").select("id", { count: "exact", head: true }).eq("topic_id", topicId),
        supabase.from("company_topics").select("id", { count: "exact", head: true }).eq("topic_id", topicId),
        supabase.from("service_topics").select("id", { count: "exact", head: true }).eq("topic_id", topicId),
        supabase.from("course_topics").select("id", { count: "exact", head: true }).eq("topic_id", topicId),
      ]);
      return {
        quests: quests.count || 0,
        guilds: guilds.count || 0,
        companies: companies.count || 0,
        services: services.count || 0,
        courses: courses.count || 0,
      };
    },
    enabled: !!topicId,
  });

  if (!data) return null;

  const stats = [
    { label: t("uiTopicOverviewTab.quests"), value: data.quests },
    { label: t("uiTopicOverviewTab.guilds"), value: data.guilds },
    { label: t("uiTopicOverviewTab.organizations"), value: data.companies },
    { label: t("uiTopicOverviewTab.services"), value: data.services },
    { label: t("uiTopicOverviewTab.courses"), value: data.courses },
  ].filter(s => s.value > 0);

  if (stats.length === 0) return null;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
      <h3 className="font-display text-base font-semibold">{t("uiTopicOverviewTab.ecosystemSnapshot")}</h3>
      <div className="flex flex-wrap gap-2">
        {stats.map(s => (
          <Badge key={s.label} variant="outline" className="gap-1.5 py-1 px-2.5">
            <span className="font-semibold text-primary">{s.value}</span>
            <span>{s.label}</span>
          </Badge>
        ))}
      </div>
    </div>
  );
}

/** Une seule lecture (`topic_overview`), avec les droits de la personne. */
function useTopicOverview(topicId: string) {
  return useQuery({
    queryKey: ["topic-overview", topicId],
    enabled: !!topicId,
    staleTime: 120_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("topic_overview" as never, { p_topic_id: topicId, p_limit: 6 } as never);
      if (error) throw error;
      return normalizeTopicOverview(data);
    },
  });
}

/** Même présentation que les stewards d'un territoire (TerritoryStewardsSidebar). */
function PeopleCard({ icon: Icon, title, hint, empty, people, total }: {
  icon: React.ElementType; title: string; hint?: string; empty?: string; people: TopicPerson[]; total: number;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div>
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {total > 0 && <Badge variant="secondary" className="text-[10px] ml-auto">{total}</Badge>}
        </div>
        {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
      </div>
      {people.length === 0 ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <div className="space-y-1">
          {people.map((p) => (
            <Link key={p.user_id} to={`/users/${p.user_id}`} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted/50 transition-colors">
              <Avatar className="h-8 w-8">
                <AvatarImage src={p.avatar_url ?? undefined} />
                <AvatarFallback className="text-[10px]">{p.name?.charAt(0) ?? "?"}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground truncate">{p.name}</span>
                {p.headline && <span className="block text-xs text-muted-foreground truncate">{p.headline}</span>}
              </span>
              {!!p.quests && <span className="text-[11px] text-muted-foreground shrink-0">{t("territoryHighlights.questsRunning", { count: p.quests })}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function TopicOverviewTab({ topicId, topicName }: Props) {
  const { t } = useTranslation();
  const { data: overview, isLoading, isError } = useTopicOverview(topicId);

  const audience = (
    <div className="flex flex-wrap gap-3">
      <TopicConnectedHumans topicId={topicId} />
      <TopicFollowers topicId={topicId} />
    </div>
  );

  if (isLoading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }
  if (isError || !overview) {
    return (
      <div className="space-y-6">
        <p className="text-sm text-muted-foreground">{t("topicOverview.loadFailed")}</p>
        {audience}
        <TopicEntityStats topicId={topicId} />
      </div>
    );
  }

  const { guilds, organisations, quests, places, stewards, people, counts } = overview;
  const summary = [
    counts.guilds > 0 && t("topicOverview.countGuilds", { count: counts.guilds }),
    counts.organisations > 0 && t("topicOverview.countOrganisations", { count: counts.organisations }),
    counts.quests > 0 && t("topicOverview.countQuests", { count: counts.quests }),
    counts.people > 0 && t("topicOverview.countPeople", { count: counts.people }),
  ].filter(Boolean).join(" · ");
  const viewAll = (
    <Link to="?tab=ecosystem" className="text-sm text-primary hover:underline flex items-center gap-1 shrink-0">
      {t("topicOverview.viewAll")} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-display font-bold text-foreground text-balance">{t("topicOverview.introTitle", { name: topicName })}</h2>
          <p className="text-sm text-muted-foreground mt-1">{summary || t("topicOverview.introEmpty")}</p>
        </div>
        {audience}
      </section>

      {places.length > 0 && (
        <section>
          <SectionTitle icon={MapPin} title={t("topicOverview.mapTitle")} hint={t("topicOverview.mapHint")} />
          <Suspense fallback={<div className="h-[300px] sm:h-[400px] rounded-2xl border border-border bg-muted/30" />}>
            <TopicActorsMap places={places} />
          </Suspense>
          {counts.unplaced > 0 && <p className="text-xs text-muted-foreground mt-2">{t("topicOverview.unplaced", { count: counts.unplaced })}</p>}
        </section>
      )}

      {guilds.length > 0 && (
        <section>
          <SectionTitle icon={Shield} action={viewAll}
            title={t(allActive(guilds) ? "topicOverview.guildsTitle" : "topicOverview.guildsNotableTitle")}
            hint={t(allActive(guilds) ? "topicOverview.activeHint" : "topicOverview.notableHint")} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {guilds.map((g) => <EntityHighlightCard key={g.id} item={g} to={`/guilds/${g.id}`} />)}
          </div>
        </section>
      )}

      {organisations.length > 0 && (
        <section>
          <SectionTitle icon={Building2} action={viewAll}
            title={t(allActive(organisations) ? "topicOverview.organisationsTitle" : "topicOverview.organisationsNotableTitle")}
            hint={t(allActive(organisations) ? "topicOverview.activeHint" : "topicOverview.notableHint")} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {organisations.map((o) => <EntityHighlightCard key={o.id} item={o} to={`/companies/${o.id}`} />)}
          </div>
        </section>
      )}

      {quests.length > 0 && (
        <section>
          <SectionTitle icon={Compass} action={viewAll}
            title={t(allActive(quests) ? "topicOverview.questsTitle" : "topicOverview.questsNotableTitle")}
            hint={t(allActive(quests) ? "topicOverview.questsHint" : "topicOverview.notableHint")} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {quests.map((q) => <QuestHighlightCard key={q.id} quest={q} />)}
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 items-start">
        <PeopleCard icon={Shield} title={t("topicOverview.stewardsTitle")} empty={t("topicOverview.noSteward")} people={stewards} total={stewards.length} />
        {people.length > 0 && (
          <PeopleCard icon={Users} title={t("topicOverview.peopleTitle")} hint={t("topicOverview.peopleHint")} people={people} total={counts.people} />
        )}
      </section>
    </div>
  );
}
