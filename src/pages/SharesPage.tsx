import { useState } from "react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Crown, Shield, Users, ArrowRight, Loader2, Plus, Minus, Compass, Handshake } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Link } from "react-router-dom";
import { usePersona } from "@/hooks/usePersona";
import { getLabel } from "@/lib/personaLabels";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { MyColleges } from "@/components/shares/MyColleges";
import { ShareClassCards } from "@/components/shares/ShareClassCards";
import { fetchMyVoteWeight } from "@/lib/colleges";
import { callFunction } from "@/lib/callFunction";
import { SHARE_CLASS_MAILTO, formatEuros, sharesTotal } from "@/lib/shareClassFacts";

function useShareholdings(userId?: string) {
  return useQuery({
    queryKey: ["shareholdings", userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("shareholdings")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!userId,
  });
}

function useProfileShares(userId?: string) {
  return useQuery({
    queryKey: ["profile-shares", userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("total_shares_a, total_shares_b, governance_weight, is_cooperative_member")
        .eq("user_id", userId!)
        .single();
      return data;
    },
    enabled: !!userId,
  });
}

function useAllShareholders() {
  return useQuery({
    queryKey: ["all-shareholders"],
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, name, avatar_url, total_shares_a, total_shares_b")
        .eq("is_cooperative_member", true)
        .order("total_shares_a", { ascending: false });
      return (data ?? []) as {
        user_id: string;
        name: string;
        avatar_url: string | null;
        total_shares_a: number;
        total_shares_b: number;
      }[];
    },
    staleTime: 60_000,
  });
}

export default function SharesPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { effectiveMode } = usePersona();
  const { data: holdings = [], isLoading } = useShareholdings(user?.id);
  const { data: profile } = useProfileShares(user?.id);
  const { data: shareholders = [] } = useAllShareholders();
  const { data: myVotes = 0 } = useQuery({
    queryKey: ["cooperative-vote-weight", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: () => fetchMyVoteWeight(user!.id),
  });
  const [quantity, setQuantity] = useState(1);
  const [purchasing, setPurchasing] = useState(false);
  const [showBuyB, setShowBuyB] = useState(false);

  const guildLabel = getLabel("guild.label", effectiveMode);
  const guildSingular = getLabel("guild.label_singular", effectiveMode);
  const questLabel = getLabel("quest.label", effectiveMode);
  const podLabel = getLabel("pod.label", effectiveMode);
  const serviceLabel = getLabel("service.label", effectiveMode);

  // Le prix est décidé par create-checkout (serveur) : le navigateur n'envoie que la classe et le nombre de parts,
  // et n'écrit jamais de part lui-même (seul stripe-webhook l'enregistre, une fois le paiement reçu).
  const handlePurchaseB = async () => {
    if (!user) return;
    setPurchasing(true);
    try {
      const { data, error } = await callFunction<{ url?: string }>("create-checkout", { mode: "shares", shareClass: "B", quantity });
      if (error || !data?.url) throw new Error(error?.message ?? t("uiSharesPage.noCheckoutUrl"));
      window.open(data.url, "_blank");
    } catch (e: unknown) {
      toast({ title: t("uiSharesPage.purchaseFailed"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setPurchasing(false);
    }
  };

  const buyClassB = showBuyB ? (
    <div className="space-y-3 pt-2">
      <div className="flex items-center gap-3 justify-center">
        <Button variant="outline" size="sm" onClick={() => setQuantity(Math.max(1, quantity - 1))} disabled={quantity <= 1}>
          <Minus className="h-4 w-4" />
        </Button>
        <span className="font-display text-2xl font-bold w-12 text-center">{quantity}</span>
        <Button variant="outline" size="sm" onClick={() => setQuantity(Math.min(100, quantity + 1))}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {t("uiSharesPage.total")} <strong>{formatEuros(sharesTotal("B", quantity), i18n.language ?? "fr")}</strong>
      </p>
      <div className="flex gap-2">
        <Button className="flex-1" variant="secondary" onClick={handlePurchaseB} disabled={purchasing}>
          {purchasing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          {t("uiSharesPage.confirmPurchase")}
        </Button>
        <Button variant="ghost" onClick={() => { setShowBuyB(false); setQuantity(1); }}>{t("uiSharesPage.cancel")}</Button>
      </div>
    </div>
  ) : (
    <Button className="w-full sm:w-auto" variant="secondary" onClick={() => setShowBuyB(true)}>
      {t("uiSharesPage.buyClassBShares")} <ArrowRight className="ml-2 h-4 w-4" />
    </Button>
  );

  const isMember = profile?.is_cooperative_member;

  return (
    <PageShell>
      <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 px-1">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium text-primary">
            <Crown className="h-4 w-4" /> {t("pages.shares.title")}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold">
            {t("pages.shares.heading")} <span className="text-primary">changethegame</span>
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto">
            {t("uiSharesPage.changethegameIsCoOwnedByIts")}
          </p>
        </motion.div>

        {/* ═══ Start by joining the guild ═══ */}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
          className="rounded-xl border border-border bg-card p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2">
            <Handshake className="h-5 w-5 text-primary" />
            <h2 className="font-display text-lg sm:text-xl font-semibold">
              {t("uiSharesPage.beforeBecomingAShareholderJoinThe")} {guildSingular.toLowerCase()}.
            </h2>
          </div>
          <div className="text-sm sm:text-base text-muted-foreground space-y-2 max-w-2xl">
            <p>
              <span className="text-foreground font-medium">changethegame</span> {t("uiSharesPage.isFirstAndForemostACollaborative")}
            </p>
            <p>
              {t("uiSharesPage.youCanJoin")} {guildLabel.toLowerCase()}{t("uiSharesPage.takePartIn")} {questLabel.toLowerCase()}{t("uiSharesPage.coCreateMissionsStart")} {podLabel.toLowerCase()}{t("uiSharesPage.share")} {serviceLabel.toLowerCase()}{t("uiSharesPage.andInteractWithOtherBuildersAnd")}
            </p>
            <p>
              {t("uiSharesPage.becomingAShareholderIs")} <strong>optional</strong>.
            </p>
            <p className="font-medium text-foreground">
              {t("uiSharesPage.theRealValueBeginsWithParticipation")}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button asChild>
              <Link to="/explore?tab=entities&sub=guilds">
                <Users className="h-4 w-4 mr-2" /> {t("uiSharesPage.joinA")} {guildSingular}
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/explore?tab=quests">
                <Compass className="h-4 w-4 mr-2" /> {t("uiSharesPage.explore")} {questLabel}
              </Link>
            </Button>
          </div>
        </motion.div>

        {/* Current status */}
        {isMember && profile && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="rounded-xl border-2 border-primary/30 bg-primary/5 p-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <h3 className="font-display font-semibold text-lg flex items-center gap-2">
                  <Shield className="h-5 w-5 text-primary" /> {t("uiSharesPage.youAreACoopLikeMember")}
                </h3>
                <div className="flex gap-4 mt-2 text-sm">
                  {(profile.total_shares_a ?? 0) > 0 && <Badge variant="default" className="text-xs">{t("shareClasses.A.holder")}</Badge>}
                  {(profile.total_shares_b ?? 0) > 0 && <Badge variant="secondary" className="text-xs">{t("uiSharesPage.member")}</Badge>}
                  {myVotes > 0
                    ? <span>{t("uiSharesPage.myVotes")} <strong>{myVotes}</strong></span>
                    : <span className="text-muted-foreground">{t("uiSharesPage.awaitingAdmission")}</span>}
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link to="/governance">{t("uiSharesPage.governanceDecisions")}</Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={SHARE_CLASS_MAILTO.A}>{t("uiSharesPage.applyForClassA")}</a>
                </Button>
                <Button size="sm" onClick={() => setShowBuyB(true)}>{t("uiSharesPage.buyMoreClassB")}</Button>
              </div>
            </div>
          </motion.div>
        )}

        {/* Collèges : sociétaires (part agréée), organisations sociétaires et personnes désignées seulement */}
        <MyColleges />

        <Separator />

        {/* Classes de parts : une seule description, partagée avec la page Coopérative */}
        <ShareClassCards actions={{ B: buyClassB }} />

        <Separator />

        {/* Purchase history */}
        {holdings.length > 0 && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-semibold">{t("uiSharesPage.yourShareHistory")}</h2>
            <div className="rounded-xl border border-border overflow-x-auto">
              <table className="w-full text-sm min-w-[360px]">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left p-2 sm:p-3 font-medium">{t("uiSharesPage.date")}</th>
                    <th className="text-left p-2 sm:p-3 font-medium">{t("uiSharesPage.class")}</th>
                    <th className="text-right p-2 sm:p-3 font-medium">{t("uiSharesPage.shares")}</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h: any) => (
                    <tr key={h.id} className="border-b last:border-0">
                      <td className="p-2 sm:p-3 text-muted-foreground text-xs sm:text-sm">{new Date(h.created_at).toLocaleDateString()}</td>
                      <td className="p-2 sm:p-3">
                        <Badge variant={h.share_class === "A" ? "default" : "secondary"} className="text-xs">
                          {t("uiSharesPage.class")} {h.share_class}
                        </Badge>
                      </td>
                      <td className="p-2 sm:p-3 text-right font-medium">{h.number_of_shares}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ═══ Shareholders ═══ */}
        {shareholders.length > 0 && (
          <>
            <Separator />
            <div className="space-y-4">
              <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                <Crown className="h-5 w-5 text-primary" /> {t("uiSharesPage.shareholders")}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                {shareholders.map((s) => {
                  const hasA = (s.total_shares_a ?? 0) > 0;
                  const hasB = (s.total_shares_b ?? 0) > 0;
                  return (
                    <Link
                      key={s.user_id}
                      to={`/users/${s.user_id}`}
                      className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 hover:bg-muted/50 transition-colors"
                    >
                      <Avatar className="h-10 w-10 shrink-0">
                        <AvatarImage src={s.avatar_url || undefined} />
                        <AvatarFallback className="text-sm">{(s.name || "?")[0]}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{s.name}</p>
                        <div className="flex gap-1 mt-0.5 flex-wrap">
                          {hasA && (
                            <Badge className="text-[10px] bg-primary/10 text-primary border-0 px-1.5 py-0">
                              <Shield className="h-2.5 w-2.5 mr-0.5" /> {t("shareClasses.A.holder")}
                            </Badge>
                          )}
                          {hasB && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              <Users className="h-2.5 w-2.5 mr-0.5" /> {t("uiSharesPage.member")}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}
