import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Check, CheckCircle2, CircleDot, HandHeart, Loader2, MessageCircle, Percent, Sparkles, Trophy, Video, X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageShell } from "@/components/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { NeedResponsePublicThread } from "@/components/needs/NeedResponsePublicThread";
import { CoResponderPicker, type PickedPerson } from "@/components/needs/CoResponderPicker";
import {
  NEED_RESPONSE_STEPS, acceptBlockers, activeResponders, evenShares, needResponseErrorKey, needResponseStep,
  notifyNeedCallScheduled, notifyNeedResponseDecided, notifyNeedResponseInvitation, notifyQuestNeedMet, sharesProblem,
  type NeedResponseDetail,
} from "@/lib/needResponse";

const rpc = (fn: string, args: Record<string, unknown>) => (supabase as any).rpc(fn, args) as Promise<{ data: any; error: { message: string } | null }>;

/**
 * Fiche d'un apport (/apports/:id) : la réponse au besoin d'une quête, seule ou à plusieurs, du premier mot à la
 * reconnaissance. Lue par need_response_detail (ses parties seulement : porteuse, co-répondants, personnes invitées,
 * responsables de la quête et commanditaire). Chaque bouton appelle une fonction de la base qui vérifie l'appelant.
 */
export default function NeedResponse() {
  const { t, i18n } = useTranslation();
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const currentUser = useCurrentUser();
  const [busy, setBusy] = useState<string | null>(null);
  const [callAt, setCallAt] = useState("");
  const [shares, setShares] = useState<Record<string, string> | null>(null);

  const { data: d, isLoading, error } = useQuery({
    queryKey: ["need-response", id],
    enabled: !!id && !!currentUser.id,
    queryFn: async () => {
      const { data, error } = await rpc("need_response_detail", { p_proposal_id: id });
      if (error) throw error;
      return data as NeedResponseDetail;
    },
    retry: false,
  });

  useEffect(() => { setShares(null); }, [id]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["need-response", id] });
    qc.invalidateQueries({ queryKey: ["home-pending-actions"] });
    if (d) qc.invalidateQueries({ queryKey: ["quest-proposals", d.quest.id] });
  };

  const fail = (err: { message: string } | null | undefined) => {
    const key = needResponseErrorKey(err?.message);
    toast.error(t("needResponse.actionFailed"), { description: key ? t(`needResponse.errors.${key}`) : err?.message });
  };

  /** Lance une action ; renvoie ses données, ou undefined si la base a refusé. */
  const act = async (key: string, fn: string, args: Record<string, unknown>, ok?: string) => {
    setBusy(key);
    const { data, error } = await rpc(fn, args);
    setBusy(null);
    if (error) { fail(error); return undefined; }
    if (ok) toast.success(ok);
    refresh();
    return data ?? true;
  };

  if (!currentUser.id) return <PageShell><p className="text-muted-foreground">{t("needResponse.signIn")}</p></PageShell>;
  if (isLoading) return <PageShell><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></PageShell>;
  if (error || !d) {
    return (
      <PageShell>
        <p className="text-muted-foreground">{t("needResponse.notFound")}</p>
      </PageShell>
    );
  }

  const status = String(d.proposal.status).toUpperCase();
  const pending = status === "PENDING";
  const accepted = status === "ACCEPTED";
  const step = needResponseStep(d);
  const isPorteuse = d.role === "porteuse";
  const engaged = d.role === "porteuse" || d.role === "co" || d.role === "manager";
  const active = activeResponders(d.responders);
  const coResponders = d.responders.filter((r) => r.role === "co");
  const blockers = acceptBlockers(d);
  const needTitle = d.need?.title ?? d.proposal.title;
  const myShare = d.responders.find((r) => r.id === d.my_responder_id)?.share_pct ?? null;
  const dateFmt = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "full", timeStyle: "short" });

  const openConversation = async () => {
    const data = await act("conversation", "open_need_response_conversation", { p_proposal_id: d.proposal.id });
    if (!data) return;
    if (data.channel === "room") navigate(`/quests/${data.quest_id}?tab=activity&section=discussion`);
    else if (data.conversation_id) navigate(`/inbox?c=${data.conversation_id}`);
  };

  const invite = async (person: PickedPerson) => {
    const responderId = await act(`invite:${person.user_id}`, "invite_need_coresponder",
      { p_proposal_id: d.proposal.id, p_user_id: person.user_id }, t("needResponse.invited", { name: person.name ?? "" }));
    if (typeof responderId === "string") notifyNeedResponseInvitation(responderId);
  };

  const answer = async (accept: boolean) => {
    if (!d.my_responder_id) return;
    await act("answer", "answer_need_coresponder_invitation", { p_responder_id: d.my_responder_id, p_accept: accept },
      t(accept ? "needResponse.joined" : "needResponse.declinedDone"));
  };

  const scheduleCall = async () => {
    if (!callAt) return;
    const done = await act("call", "schedule_need_discovery_call",
      { p_proposal_id: d.proposal.id, p_at: new Date(callAt).toISOString() }, t("needResponse.callScheduled"));
    if (done) { notifyNeedCallScheduled(d.proposal.id); setCallAt(""); }
  };

  const decide = async (decision: "accept" | "reject") => {
    const done = await act(decision, "decide_quest_proposal", { p_proposal_id: d.proposal.id, p_decision: decision },
      t(decision === "accept" ? "needResponse.acceptedDone" : "needResponse.rejectedDone"));
    if (done) {
      notifyNeedResponseDecided(d.proposal.id);
      qc.invalidateQueries({ queryKey: ["quest", d.quest.id] });
    }
  };

  const markMet = async () => {
    if (!d.need) return;
    const done = await act("met", "mark_quest_need_met", { p_need_id: d.need.id, p_proposal_id: accepted ? d.proposal.id : null },
      t("needResponse.metDone"));
    if (done) {
      notifyQuestNeedMet(d.need.id);
      qc.invalidateQueries({ queryKey: ["quest-needs", d.quest.id] });
    }
  };

  const editedShares = shares ?? Object.fromEntries(active.map((r) => [r.user_id, r.share_pct === null ? "" : String(r.share_pct)]));
  const shareIds = active.map((r) => r.user_id);
  const shareProblem = sharesProblem(editedShares, shareIds);
  const saveShares = async (clear = false) => {
    const payload = clear ? {} : Object.fromEntries(shareIds.map((uid) => [uid, Number(editedShares[uid])]));
    const done = await act("shares", "set_need_response_shares", { p_proposal_id: d.proposal.id, p_shares: payload },
      t(clear ? "needResponse.sharesCleared" : "needResponse.sharesSaved"));
    if (!done) return;
    setShares(null);
    // Des parts qui changent : chaque co-répondant engagé réaccepte, et reçoit de nouveau l'invitation.
    const reconfirm: string[] = Array.isArray((done as { reconfirm?: string[] }).reconfirm) ? (done as { reconfirm: string[] }).reconfirm : [];
    reconfirm.forEach((responderId) => notifyNeedResponseInvitation(responderId));
    if (reconfirm.length > 0) toast.info(t("needResponse.sharesReconfirm", { count: reconfirm.length }));
  };

  const PersonLine = ({ name, avatar, children }: { name: string | null; avatar: string | null; children?: React.ReactNode }) => (
    <li className="flex items-center gap-3 py-2">
      <Avatar className="h-8 w-8"><AvatarImage src={avatar ?? undefined} /><AvatarFallback>{(name ?? "?").slice(0, 1)}</AvatarFallback></Avatar>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
      {children}
    </li>
  );

  return (
    <PageShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <Link to={`/quests/${d.quest.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> {d.quest.title}
        </Link>

        <header className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-primary">{t("needResponse.kicker")}</p>
          <h1 className="text-2xl font-display font-semibold text-balance">{needTitle}</h1>
          {d.need?.description && <p className="text-sm text-muted-foreground whitespace-pre-line">{d.need.description}</p>}
          {d.need && String(d.need.status).toUpperCase() === "MET" && (
            <Badge className="bg-success/10 text-success-foreground border-success/30" variant="outline">{t("needResponse.needMet")}</Badge>
          )}
        </header>

        {/* Où en est la réponse */}
        <ol className="flex flex-wrap gap-2" aria-label={t("needResponse.stepsLabel")}>
          {NEED_RESPONSE_STEPS.map((s) => {
            const reached = NEED_RESPONSE_STEPS.indexOf(s) <= NEED_RESPONSE_STEPS.indexOf(step as typeof NEED_RESPONSE_STEPS[number]);
            return (
              <li key={s} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${reached ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
                {reached ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleDot className="h-3.5 w-3.5" />} {t(`needResponse.steps.${s}`)}
              </li>
            );
          })}
          {(step === "rejected" || step === "withdrawn") && (
            <li className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-xs text-destructive">
              {t(`needResponse.steps.${step}`)}
            </li>
          )}
        </ol>

        {/* Invitation à répondre ensemble */}
        {d.role === "invited" && pending && (
          <section className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
            <p className="text-sm">{t("needResponse.invitationText", { name: d.porteuse?.name ?? "" })}</p>
            {myShare != null && <p className="text-sm font-medium">{t("needResponse.myShare", { share: myShare })}</p>}
            <p className="text-xs text-muted-foreground">{t("needResponse.invitationHint")}</p>
            <div className="flex gap-2">
              <Button size="sm" disabled={!!busy} onClick={() => answer(true)}>
                {busy === "answer" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}{t("needResponse.joinAction")}
              </Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => answer(false)}>{t("needResponse.declineAction")}</Button>
            </div>
          </section>
        )}

        {/* La proposition */}
        <section className="rounded-xl border border-border bg-card p-4 space-y-2">
          <h2 className="flex items-center gap-2 text-base font-semibold"><HandHeart className="h-4 w-4 text-primary" /> {d.proposal.title}</h2>
          {d.proposal.description && <p className="text-sm text-muted-foreground whitespace-pre-line">{d.proposal.description}</p>}
          <div className="flex flex-wrap gap-2 text-xs">
            {Number(d.proposal.requested_credits) > 0 && <Badge variant="secondary">{t("needResponse.credits", { count: Number(d.proposal.requested_credits) })}</Badge>}
            {Number(d.proposal.requested_fiat) > 0 && <Badge variant="secondary">{t("needResponse.euros", { amount: Number(d.proposal.requested_fiat) })}</Badge>}
            {!(Number(d.proposal.requested_credits) > 0) && !(Number(d.proposal.requested_fiat) > 0) && <Badge variant="outline">{t("needResponse.volunteer")}</Badge>}
          </div>
        </section>

        {/* L'équipe qui répond */}
        <section className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h2 className="text-base font-semibold">{t(coResponders.length ? "needResponse.teamTitle" : "needResponse.soloTitle")}</h2>
          <ul className="divide-y divide-border">
            {d.porteuse && (
              <PersonLine name={d.porteuse.name} avatar={d.porteuse.avatar_url}>
                <Badge variant="outline" className="text-[11px]">{t("needResponse.porteuse")}</Badge>
                {d.responders.find((r) => r.role === "porteuse")?.share_pct != null && (
                  <span className="text-xs text-muted-foreground">{d.responders.find((r) => r.role === "porteuse")?.share_pct} %</span>
                )}
              </PersonLine>
            )}
            {coResponders.map((r) => (
              <PersonLine key={r.id} name={r.name} avatar={r.avatar_url}>
                <Badge variant="outline" className="text-[11px]">{t(`needResponse.status.${r.status}`)}</Badge>
                {r.share_pct != null && <span className="text-xs text-muted-foreground">{r.share_pct} %</span>}
                {pending && (isPorteuse || r.user_id === currentUser.id) && (r.status === "invited" || r.status === "accepted") && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!!busy}
                    onClick={() => act(`withdraw:${r.id}`, "withdraw_need_coresponder", { p_responder_id: r.id },
                      t(r.user_id === currentUser.id ? "needResponse.leftDone" : "needResponse.removedDone"))}>
                    {t(r.user_id === currentUser.id ? "needResponse.leave" : "needResponse.remove")}
                  </Button>
                )}
              </PersonLine>
            ))}
          </ul>
          {isPorteuse && pending && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-sm font-medium">{t("needResponse.addCoResponders")}</p>
              <p className="text-xs text-muted-foreground">{t("needResponse.addCoRespondersHint")}</p>
              <CoResponderPicker selected={[]} excludeIds={d.responders.filter((r) => r.status === "invited" || r.status === "accepted").map((r) => r.user_id)}
                onAdd={invite} disabled={!!busy} />
            </div>
          )}
          {/* Répartition déclarée : notée, jamais versée selon elle */}
          {isPorteuse && pending && coResponders.some((r) => r.status === "invited" || r.status === "accepted") && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="flex items-center gap-1.5 text-sm font-medium"><Percent className="h-4 w-4" /> {t("needResponse.sharesTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("needResponse.sharesHint")}</p>
              <ul className="space-y-1.5">
                {active.map((r) => (
                  <li key={r.user_id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <Input type="number" min={0} max={100} step="0.01" inputMode="decimal" className="w-24 h-8"
                      aria-label={t("needResponse.shareOf", { name: r.name ?? "" })}
                      value={editedShares[r.user_id] ?? ""} onChange={(e) => setShares({ ...editedShares, [r.user_id]: e.target.value })} />
                    <span className="text-xs text-muted-foreground">%</span>
                  </li>
                ))}
              </ul>
              {shareProblem && shares && <p className="text-xs text-destructive">{t(`needResponse.errors.${shareProblem}`)}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={!!busy}
                  onClick={() => setShares(Object.fromEntries(Object.entries(evenShares(shareIds)).map(([k, v]) => [k, String(v)])))}>
                  {t("needResponse.sharesEven")}
                </Button>
                <Button size="sm" disabled={!!busy || !!shareProblem} onClick={() => saveShares(false)}>{t("needResponse.sharesSave")}</Button>
                {d.responders.some((r) => r.share_pct != null) && (
                  <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => saveShares(true)}>{t("needResponse.sharesClear")}</Button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Se parler */}
        {engaged && (
          <section className="rounded-xl border border-border bg-card p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold"><MessageCircle className="h-4 w-4 text-primary" /> {t("needResponse.talkTitle")}</h2>
            <p className="text-xs text-muted-foreground">
              {t(d.need?.response_channel === "room" ? "needResponse.talkRoomHint" : "needResponse.talkConversationHint")}
            </p>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={openConversation} className="gap-1.5">
              {busy === "conversation" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
              {t(d.need?.response_channel === "room" ? "needResponse.openRoom" : "needResponse.openConversation")}
            </Button>

            <div className="space-y-2 border-t border-border pt-3">
              <p className="flex items-center gap-1.5 text-sm font-medium"><Video className="h-4 w-4" /> {t("needResponse.callTitle")}</p>
              <p className="text-xs text-muted-foreground">
                {t(d.need?.requires_discovery_call ? "needResponse.callRequired" : "needResponse.callOptional")}
              </p>
              {d.call && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>{dateFmt(d.call.scheduled_at)}</span>
                  <Button size="sm" asChild className="gap-1.5">
                    <a href={d.call.url} target="_blank" rel="noopener noreferrer"><Video className="h-3.5 w-3.5" /> {t("needResponse.joinCall")}</a>
                  </Button>
                </div>
              )}
              {pending && (isPorteuse || d.role === "manager") && (
                <div className="flex flex-wrap items-center gap-2">
                  <Input type="datetime-local" value={callAt} onChange={(e) => setCallAt(e.target.value)} className="w-56 h-8"
                    aria-label={t("needResponse.callDate")} />
                  <Button size="sm" variant="outline" disabled={!!busy || !callAt} onClick={scheduleCall}>
                    {t(d.call ? "needResponse.moveCall" : "needResponse.scheduleCall")}
                  </Button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* En parler au grand jour : le fil affiché sous l'apport dans la quête */}
        <NeedResponsePublicThread proposalId={d.proposal.id} questId={d.quest.id} userId={currentUser.id} />

        {/* Décider */}
        {pending && d.can_decide && (
          <section className="rounded-xl border border-border bg-card p-4 space-y-3">
            <h2 className="text-base font-semibold">{t("needResponse.decideTitle")}</h2>
            <p className="text-xs text-muted-foreground">{t("needResponse.decideHint")}</p>
            {blockers.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-warning-foreground space-y-0.5">
                {blockers.map((b) => <li key={b}>{t(`needResponse.errors.${b}`)}</li>)}
              </ul>
            )}
            <div className="flex gap-2">
              <Button size="sm" disabled={!!busy || blockers.length > 0} onClick={() => decide("accept")}>
                {busy === "accept" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}{t("needResponse.accept")}
              </Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => decide("reject")}>
                <X className="h-3.5 w-3.5 mr-1" />{t("needResponse.reject")}
              </Button>
            </div>
          </section>
        )}
        {pending && d.role !== "manager" && d.role !== "invited" && (
          <p className="text-xs text-muted-foreground">{t("needResponse.waitingDecision")}</p>
        )}

        {/* Réaliser, reconnaître, pourvoir */}
        {accepted && (
          <section className="rounded-xl border border-success/30 bg-success/5 p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold"><Sparkles className="h-4 w-4 text-success-foreground" /> {t("needResponse.acceptedTitle")}</h2>
            {(d.role === "porteuse" || d.role === "co") && (
              <p className="text-xs text-muted-foreground">
                {t("needResponse.registerHint")} <Link to={`/quests/${d.quest.id}`} className="text-primary hover:underline">{t("needResponse.openQuest")}</Link>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(d.role === "porteuse" || d.role === "co") && !d.proposal.delivered_at && (
                <Button size="sm" variant="outline" disabled={!!busy}
                  onClick={() => act("delivered", "mark_need_contribution_delivered", { p_proposal_id: d.proposal.id }, t("needResponse.deliveredDone"))}>
                  {t("needResponse.markDelivered")}
                </Button>
              )}
              {d.proposal.delivered_at && <Badge variant="outline">{t("needResponse.deliveredOn", { date: new Date(d.proposal.delivered_at).toLocaleDateString(i18n.language) })}</Badge>}
              {d.can_manage && !isPorteuse && !d.proposal.recognized_at && (
                <Button size="sm" variant="outline" disabled={!!busy} className="gap-1.5"
                  onClick={() => act("recognize", "recognize_need_contribution", { p_proposal_id: d.proposal.id }, t("needResponse.recognizedDone"))}>
                  <Trophy className="h-3.5 w-3.5" /> {t("needResponse.recognize")}
                </Button>
              )}
              {d.proposal.recognized_at && <Badge variant="outline">{t("needResponse.recognizedOn", { date: new Date(d.proposal.recognized_at).toLocaleDateString(i18n.language) })}</Badge>}
            </div>
          </section>
        )}
        {d.can_manage && d.need && String(d.need.status).toUpperCase() !== "MET" && (accepted || pending) && (
          <div className="rounded-xl border border-border p-4 space-y-2">
            <p className="text-sm font-medium">{t("needResponse.metTitle")}</p>
            <p className="text-xs text-muted-foreground">{t("needResponse.metHint")}</p>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={markMet}>{t("needResponse.markMet")}</Button>
          </div>
        )}
      </div>
    </PageShell>
  );
}
