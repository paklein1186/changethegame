import { NewsSection } from "@/components/feed/NewsSection";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Users, Heart, Building2, UserPlus, Lightbulb, Loader2, Mail, Sparkles, RefreshCw, Trophy, Link2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { CurrencyIcon } from "@/components/CurrencyIcon";
import { QuestProposals } from "@/components/quest/QuestProposals";
import { QuestNeedsManager } from "@/components/quest/QuestNeedsManager";

import { QuestHostsDisplay, QuestCoHostsManager } from "@/components/quest/QuestCoHosts";
import { TopTrustedMembers } from "@/components/trust/TopTrustedMembers";
import { UserSearchInput } from "@/components/UserSearchInput";
import { notifyUnitInvite } from "@/lib/membershipNotifications";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useDataClient, useViewAs } from "@/components/viewAs/ViewAsContext";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { ExternalLinksPanel, type ExternalLinkItem } from "@/components/guild/ExternalLinksPanel";

interface QuestExploreTabProps {
  quest: any;
  participants: any[];
  resolvedHosts: any[] | undefined;
  topics: any[];
  territories: any[];
  currentUser: any;
  isOwner: boolean;
  isParticipant: boolean;
  isCollaborator: boolean;
  isLoggedIn: boolean;
  /** Inviter est réservé aux responsables de la quête (décision de PA du 2026-12-11). */
  canInvite: boolean;
  translatedSummary?: string | null;
  isSummaryTranslated?: boolean;
}

export function QuestExploreTab({
  quest,
  participants,
  resolvedHosts,
  topics,
  territories,
  currentUser,
  isOwner,
  isParticipant,
  isCollaborator,
  isLoggedIn,
  canInvite,
  translatedSummary,
  isSummaryTranslated,
}: QuestExploreTabProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteEmailSending, setInviteEmailSending] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  // Aperçu « Public » (src/lib/viewAs.ts) : lectures sans session, et seulement ce qui passe par ce client.
  const { client, key } = useDataClient();
  const { mode } = useViewAs();
  const publicPreview = mode === "public";

  // Quest followers
  const { data: followers = [] } = useQuery({
    queryKey: key(["quest-followers-overview", quest.id]),
    queryFn: async () => {
      const { data } = await client
        .from("follows")
        .select("follower_id")
        .eq("target_id", quest.id)
        .eq("target_type", "QUEST")
        .limit(200);
      const ids = (data ?? []).map((f) => f.follower_id);
      if (ids.length === 0) return [];
      const { data: profiles } = await client
        .from("profiles")
        .select("user_id, name, avatar_url")
        .in("user_id", ids)
        .not("name", "is", null);
      return (profiles ?? []) as { user_id: string; name: string; avatar_url: string | null }[];
    },
    enabled: !!quest.id,
  });

  const participantUserIds = (participants || []).map((p: any) => p.user_id);
  const nonParticipantFollowers = followers.filter((f) => !participantUserIds.includes(f.user_id));

  // External links
  const { data: links = [] } = useQuery<ExternalLinkItem[]>({
    queryKey: key(["quest-external-links", quest.id]),
    queryFn: async () => {
      const { data, error } = await client
        .from("quests")
        .select("features_config")
        .eq("id", quest.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return [];
      const cfg = (data.features_config as Record<string, unknown> | null) ?? {};
      const externalLinks = cfg.external_links;
      return Array.isArray(externalLinks) ? (externalLinks as ExternalLinkItem[]) : [];
    },
    enabled: !!quest.id,
  });

  const generateSummary = async () => {
    setGeneratingSummary(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-quest-summary", {
        body: { questId: quest.id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      qc.invalidateQueries({ queryKey: ["quest-detail"] });
      toast({ title: t("uiQuestExploreTab.summaryGenerated") });
    } catch (e: any) {
      toast({ title: t("uiQuestExploreTab.failedToGenerateSummary"), description: e.message, variant: "destructive" });
    } finally {
      setGeneratingSummary(false);
    }
  };

  const aiSummary = translatedSummary || (quest as any).ai_summary;
  const hasRewards = quest.credit_reward > 0 || Number((quest as any).coins_budget ?? 0) > 0 || Number((quest as any).ctg_budget ?? 0) > 0;

  return (
    <div className="mt-6 space-y-4">

      {/* ═══ AI Summary (always visible, not in accordion) ═══ */}
      {(aiSummary || isOwner) && (
        <section>
          {aiSummary ? (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
              <div className="flex items-start gap-3">
                <Sparkles className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm leading-relaxed">{aiSummary}</p>
                  {isSummaryTranslated && <p className="text-[11px] text-muted-foreground mt-1 italic">{t("uiQuestExploreTab.autoTranslated")}</p>}
                </div>
              </div>
              {isOwner && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2 text-xs text-muted-foreground"
                  onClick={generateSummary}
                  disabled={generatingSummary}
                >
                  {generatingSummary ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <RefreshCw className="h-3 w-3 mr-1" />}
                  {t("uiQuestExploreTab.regenerate")}
                </Button>
              )}
            </div>
          ) : isOwner ? (
            <Button
              variant="outline"
              size="sm"
              onClick={generateSummary}
              disabled={generatingSummary}
              className="gap-2"
            >
              {generatingSummary ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {t("uiQuestExploreTab.generateAiSummary")}
            </Button>
          ) : null}
        </section>
      )}

      {/* ═══ Hosted by — always open, no accordion ═══ */}
      {resolvedHosts && resolvedHosts.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <Building2 className="h-5 w-5 text-primary" />
              <h3 className="font-display font-semibold">{t("uiQuestExploreTab.hostedBy")}</h3>
              <Badge variant="secondary" className="text-xs ml-1">{resolvedHosts.length}</Badge>
            </div>
            {(quest.guild_id || quest.company_id) && isOwner && (
              <QuestCoHostsManager
                questId={quest.id}
                primaryEntityType={quest.guild_id ? "GUILD" : quest.company_id ? "COMPANY" : undefined}
                primaryEntityId={quest.guild_id || quest.company_id || undefined}
                hosts={resolvedHosts}
                canManage={isOwner}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {resolvedHosts.map((host) => (
              <Link
                key={host.id}
                to={host.entity_type === "GUILD" ? `/guilds/${host.entity_id}` : `/companies/${host.entity_id}`}
                className="flex items-center gap-3 rounded-lg border border-border bg-background p-3 hover:border-primary/30 transition-all"
              >
                <Avatar className="h-9 w-9"><AvatarImage src={host.logo_url ?? undefined} /><AvatarFallback>{host.name?.[0]}</AvatarFallback></Avatar>
                <div>
                  <p className="text-sm font-medium">{host.name}</p>
                  <Badge variant="outline" className="text-[11px] capitalize">{host.role === "PRIMARY" ? t("uiQuestExploreTab.host") : t("uiQuestExploreTab.coHost")}</Badge>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ═══ Dernières nouvelles de la quête (PA, 2026-12-14) ; pas en aperçu public, qui ne lit que sans session ═══ */}
      {!publicPreview && (
        <NewsSection scope="quest" id={quest.id} kinds={["quest_update"]} limit={3} showPlace={false}
          title={t("networkNews.questTitle")} seeAllTo={isLoggedIn ? `/quests/${quest.id}?tab=updates` : undefined} />
      )}

      {/* ═══ Accordion Sections ═══ */}
      <Accordion type="multiple" defaultValue={["opportunities", "participants"]} className="space-y-2">

        {/* ─── Opportunities (Needs + Contributions + Campaigns) ─── */}
        <AccordionItem value="opportunities" className="rounded-xl border border-border bg-card px-4">
          <AccordionTrigger className="hover:no-underline">
            <div className="flex items-center gap-3">
              <Lightbulb className="h-5 w-5 text-primary" />
              <span className="font-display font-semibold">{t("questActivity.needsSection")}</span>
            </div>
          </AccordionTrigger>
          <AccordionContent>
            <div className="flex items-center gap-2 mb-4">
              {canInvite && (
                <Dialog open={inviteOpen} onOpenChange={(o) => { setInviteOpen(o); if (!o) setInviteEmail(""); }}>
                  <DialogTrigger asChild>
                    <Button size="sm" variant="outline"><UserPlus className="h-4 w-4 mr-1" /> {t("uiQuestExploreTab.invite")}</Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>{t("uiQuestExploreTab.inviteAParticipant")}</DialogTitle></DialogHeader>
                    <div className="space-y-4 mt-2">
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{t("uiQuestExploreTab.searchExistingMembers")}</label>
                        <UserSearchInput
                          onSelect={async (user) => {
                            const already = (participants || []).some((p: any) => p.user_id === user.user_id);
                            if (already) { toast({ title: t("uiQuestExploreTab.alreadyAParticipant") }); return; }
                            const { error } = await supabase.from("quest_participants").insert({
                              quest_id: quest.id, user_id: user.user_id, role: "COLLABORATOR", status: "ACCEPTED",
                            });
                            if (error) { toast({ title: t("uiQuestExploreTab.failedToInvite"), variant: "destructive" }); return; }
                            notifyUnitInvite("quest", quest.id, user.user_id);
                            setInviteOpen(false);
                            qc.invalidateQueries({ queryKey: ["quest-participants", quest.id] });
                            toast({ title: t("commonText.userInvited", { name: user.display_name || t("commonText.label.user") }) });
                          }}
                          placeholder={t("uiQuestExploreTab.searchByName")}
                          excludeUserIds={participantUserIds}
                        />
                      </div>
                      <div className="relative">
                        <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                        <div className="relative flex justify-center text-xs"><span className="bg-background px-2 text-muted-foreground">{t("uiQuestExploreTab.orInviteByEmail")}</span></div>
                      </div>
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{t("uiQuestExploreTab.inviteSomeoneNewViaEmail")}</label>
                        <form
                          className="flex gap-2"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const email = inviteEmail.trim().toLowerCase();
                            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                              toast({ title: t("uiQuestExploreTab.pleaseEnterAValidEmail"), variant: "destructive" });
                              return;
                            }
                            setInviteEmailSending(true);
                            try {
                              const { data, error } = await supabase.functions.invoke("invite-quest-email", {
                                body: { email, questId: quest.id, questTitle: quest.title, inviterName: currentUser.name },
                              });
                              if (error) throw error;
                              if (data?.error) {
                                toast({ title: data.error, variant: "destructive" });
                              } else if (data?.type === "existing_user") {
                                qc.invalidateQueries({ queryKey: ["quest-participants", quest.id] });
                                toast({ title: t("uiQuestExploreTab.userFoundAndAddedAsParticipant") });
                                setInviteOpen(false);
                              } else {
                                toast({ title: data?.emailSent ? t("uiQuestExploreTab.invitationEmailSent") : t("uiQuestExploreTab.inviteRecordedEmailDeliveryPending") });
                                setInviteOpen(false);
                              }
                            } catch (err: any) {
                              toast({ title: err.message || t("uiQuestExploreTab.failedToSendInvite"), variant: "destructive" });
                            } finally {
                              setInviteEmailSending(false);
                              setInviteEmail("");
                            }
                          }}
                        >
                          <Input type="email" placeholder={t("uiQuestExploreTab.colleagueExampleCom")} value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="flex-1" />
                          <Button type="submit" size="sm" disabled={inviteEmailSending}>
                            {inviteEmailSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Mail className="h-4 w-4 mr-1" /> {t("uiQuestExploreTab.send")}</>}
                          </Button>
                        </form>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
            </div>

            {/* Sans compte : les besoins que la base lui laisse lire, en lecture seule ; aller plus loin lance
                l'inscription, qui ramène à la quête (PA, 2026-12-15). */}
            {!isLoggedIn && (
              <div className="space-y-3">
                <QuestNeedsManager questId={quest.id} questOwnerId={quest.created_by_user_id} readOnly />
                <p className="text-sm text-muted-foreground">
                  {t("questActivity.needsGuest")}{" "}
                  <Link to={`/signup?redirect=${encodeURIComponent(`/quests/${quest.id}`)}`} className="text-primary hover:underline">{t("questActivity.needsGuestLogin")}</Link>
                </p>
              </div>
            )}
            {isLoggedIn && (
              <QuestProposals
                questId={quest.id}
                questOwnerId={quest.created_by_user_id}
                questStatus={quest.status}
                missionBudgetMin={(quest as any).mission_budget_min}
                missionBudgetMax={(quest as any).mission_budget_max}
                paymentType={(quest as any).payment_type}
                showOpportunities={isParticipant || isOwner || isCollaborator}
              />
            )}
          </AccordionContent>
        </AccordionItem>

        {/* ─── Participants & Followers ─── */}
        <AccordionItem value="participants" className="rounded-xl border border-border bg-card px-4">
          <AccordionTrigger className="hover:no-underline">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-primary" />
              <span className="font-display font-semibold">{t("uiQuestExploreTab.participants")}</span>
              <Badge variant="secondary" className="text-xs ml-1">{(participants || []).length}</Badge>
              {nonParticipantFollowers.length > 0 && (
                <Badge variant="outline" className="text-xs">
                  <Heart className="h-3 w-3 mr-1" /> {nonParticipantFollowers.length} followers
                </Badge>
              )}
            </div>
          </AccordionTrigger>
          <AccordionContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(participants || []).slice(0, 12).map((p: any) => (
                <Link key={p.id} to={`/users/${p.user_id}`} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 hover:border-primary/30 transition-all">
                  <Avatar className="h-7 w-7"><AvatarImage src={p.user?.avatar_url} /><AvatarFallback>{p.user?.name?.[0]}</AvatarFallback></Avatar>
                  <div>
                    <span className="text-xs font-medium">{p.user?.name}</span>
                    <Badge variant="secondary" className="text-[11px] capitalize ml-1.5">{p.role.toLowerCase()}</Badge>
                  </div>
                </Link>
              ))}
              {(participants || []).length > 12 && (
                <span className="flex items-center text-xs text-muted-foreground px-2">+{(participants || []).length - 12} more</span>
              )}
            </div>

            {nonParticipantFollowers.length > 0 && (
              <div>
                <h4 className="font-display font-semibold flex items-center gap-2 mb-2 text-sm">
                  <Heart className="h-4 w-4 text-muted-foreground" />
                  {t("uiQuestExploreTab.following")}{nonParticipantFollowers.length})
                </h4>
                <div className="flex flex-wrap gap-2">
                  {nonParticipantFollowers.slice(0, 6).map((f) => (
                    <Link key={f.user_id} to={`/users/${f.user_id}`} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 hover:border-primary/30 transition-all">
                      <Avatar className="h-6 w-6"><AvatarImage src={f.avatar_url ?? undefined} /><AvatarFallback className="text-[11px]">{f.name?.[0]}</AvatarFallback></Avatar>
                      <span className="text-xs font-medium">{f.name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {!publicPreview && (
              <TopTrustedMembers
                memberIds={participantUserIds}
                relevantTags={(quest.quest_topics || []).map((qt: any) => qt.topics?.name).filter(Boolean)}
              />
            )}
          </AccordionContent>
        </AccordionItem>

        {/* ─── Rewards ─── */}
        {hasRewards && (
          <AccordionItem value="rewards" className="rounded-xl border border-border bg-card px-4">
            <AccordionTrigger className="hover:no-underline">
              <div className="flex items-center gap-3">
                <Trophy className="h-5 w-5 text-warning-foreground" />
                <span className="font-display font-semibold">{t("uiQuestExploreTab.availableRewards")}</span>
              </div>
            </AccordionTrigger>
            <AccordionContent>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {quest.credit_reward > 0 && (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="text-xs text-muted-foreground font-medium">{t("uiQuestExploreTab.ctgReward")}</p>
                    <p className="text-lg font-bold text-primary">{quest.credit_reward} $CTG</p>
                    <p className="text-[11px] text-muted-foreground">{t("uiQuestExploreTab.perParticipantOnCompletion")}</p>
                  </div>
                )}
                {Number((quest as any).coins_budget ?? 0) > 0 && (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="text-xs text-muted-foreground font-medium">{t("uiQuestExploreTab.coinsPool")}</p>
                    <p className="text-lg font-bold">{Number((quest as any).coins_escrow ?? 0).toLocaleString()} {t("uiQuestExploreTab.coins")}</p>
                    <p className="text-[11px] text-muted-foreground">{t("uiQuestExploreTab.inEscrow")}</p>
                  </div>
                )}
                {Number((quest as any).ctg_budget ?? 0) > 0 && (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="text-xs text-muted-foreground font-medium">{t("uiQuestExploreTab.ctgPool")}</p>
                    <p className="text-lg font-bold">{Number((quest as any).ctg_escrow ?? 0).toLocaleString()} $CTG</p>
                    <p className="text-[11px] text-muted-foreground">{t("uiQuestExploreTab.frozenInEscrow")}</p>
                  </div>
                )}
              </div>
            </AccordionContent>
          </AccordionItem>
        )}

        {/* ─── Resources ─── */}
        {links.length > 0 && (
          <AccordionItem value="resources" className="rounded-xl border border-border bg-card px-4">
            <AccordionTrigger className="hover:no-underline">
              <div className="flex items-center gap-3">
                <Link2 className="h-5 w-5 text-primary" />
                <span className="font-display font-semibold">{t("uiQuestExploreTab.resources")}</span>
                <Badge variant="secondary" className="text-xs ml-1">{links.length}</Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent>
              <ExternalLinksPanel links={links} onLinksChange={() => {}} canEdit={false} />
            </AccordionContent>
          </AccordionItem>
        )}
      </Accordion>
    </div>
  );
}
