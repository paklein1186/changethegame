import { useTranslation } from "react-i18next";
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { UserPlus, Clock, Lock, Loader2, MailOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { joinEntity, joinMessageKey, type JoinResult } from "@/lib/joinEntity";
import { forgetInvite, inviteTokenFromRef, pendingInvite } from "@/lib/inviteToken";

type EntityType = "guild" | "pod" | "company";

interface EntityJoinButtonProps {
  entityType: EntityType;
  entityId: string;
  entityName?: string;
  joinPolicy: string;
  applicationQuestions: string[];
  currentUserId: string;
  currentUserName?: string;
  onJoined?: () => void;
  /** Phrase affichée après avoir rejoint ou candidaté, quand l'entité propose une adhésion payante. */
  membershipHint?: string;
  /** Ne rien montrer sans invitation (guilde à cotisation : on y entre par « Adhérer », sauf invitation). */
  onlyWithInvitation?: boolean;
}

const APPLICATIONS = {
  guild: { table: "guild_applications", idCol: "guild_id" },
  pod: { table: "pod_applications", idCol: "pod_id" },
  company: { table: "company_applications", idCol: "company_id" },
} as const;

// Clés de traduction par type : « Rejoindre la guilde », « Rejoindre l'organisation »… (le genre change en français).
const KEY_SUFFIX = { guild: "Guild", pod: "Pod", company: "Company" } as const;

/**
 * Rejoindre une guilde, un pod ou une organisation : un seul appel, join_entity, qui décide selon la règle d'entrée
 * et l'invitation éventuelle (lien à jeton ou invitation nominative). Le message suit ce que la base a fait.
 */
export function EntityJoinButton({
  entityType,
  entityId,
  entityName,
  joinPolicy,
  applicationQuestions,
  currentUserId,
  onJoined,
  membershipHint,
  onlyWithInvitation = false,
}: EntityJoinButtonProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [params] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [pendingApp, setPendingApp] = useState(false);
  const [checking, setChecking] = useState(true);
  const [personalInvite, setPersonalInvite] = useState(false);
  const [applyOpen, setApplyOpen] = useState(false);
  const [answers, setAnswers] = useState<string[]>([]);
  const [token, setToken] = useState<string | null>(() => inviteTokenFromRef(params.get("ref")) ?? pendingInvite(entityType, entityId));

  const app = APPLICATIONS[entityType];
  const suffix = KEY_SUFFIX[entityType];
  const invited = !!token || personalInvite;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Une invitation nominative en cours (la personne lit les siennes) ; une candidature déjà en attente.
      const [inv, pending] = await Promise.all([
        (supabase.from("entity_invitations" as never) as any)
          .select("id")
          .eq("entity_type", entityType.toUpperCase())
          .eq("entity_id", entityId)
          .eq("invited_user_id", currentUserId)
          .is("used_at", null)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
          .limit(1),
        joinPolicy === "INVITE_ONLY" || onlyWithInvitation
          ? Promise.resolve({ data: null })
          : (supabase.from(app.table as never) as any)
            .select("id")
            .eq(app.idCol, entityId)
            .eq("applicant_user_id", currentUserId)
            .eq("status", "PENDING")
            .maybeSingle(),
      ]);
      if (cancelled) return;
      setPersonalInvite(Array.isArray(inv?.data) && inv.data.length > 0);
      setPendingApp(!!pending?.data);
      setChecking(false);
    })();
    return () => { cancelled = true; };
  }, [entityType, entityId, currentUserId, joinPolicy, onlyWithInvitation, app.table, app.idCol]);

  const showResult = (r: JoinResult) => {
    if (r.ok && (r.outcome === "member" || r.outcome === "already_member")) {
      forgetInvite(entityType, entityId);
      setToken(null);
      setApplyOpen(false);
      toast({ title: t(`uiEntityJoinButton.joined${suffix}`), description: membershipHint });
      onJoined?.();
      return;
    }
    if (r.ok) {
      setPendingApp(true);
      setApplyOpen(false);
      const review = membershipHint ? `${t("uiEntityJoinButton.adminsWillReviewIt")} ${membershipHint}` : t("uiEntityJoinButton.adminsWillReviewIt");
      toast(r.outcome === "applied"
        ? { title: t("uiEntityJoinButton.applicationSubmitted"), description: review }
        : { title: t("uiEntityJoinButton.youAlreadyHaveAPendingApplication") });
      return;
    }
    if (r.refusal === "invite_invalid") {
      forgetInvite(entityType, entityId);
      setToken(null);
    }
    toast({
      title: t(joinMessageKey(r)),
      description: r.refusal === "failed" ? r.message : t(`joinEntity.refusalHint.${r.refusal}`, { defaultValue: "" }) || undefined,
      variant: "destructive",
    });
  };

  const join = async (withAnswers: boolean) => {
    setLoading(true);
    const result = await joinEntity(entityType, entityId, {
      answers: withAnswers ? applicationQuestions.map((q, i) => ({ question: q, answer: answers[i] || "" })) : undefined,
      inviteToken: token,
    });
    setLoading(false);
    showResult(result);
  };

  if (checking) return null;

  // Invité·e (lien ou invitation nominative) : on entre, quelle que soit la règle d'entrée.
  if (invited) {
    return (
      <Button size="sm" onClick={() => join(false)} disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <MailOpen className="h-4 w-4 mr-1" />}
        {t("joinEntity.acceptInvitation")}
      </Button>
    );
  }

  if (onlyWithInvitation) return null;

  if (joinPolicy === "INVITE_ONLY") {
    return (
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Lock className="h-4 w-4" />
        <span>{t("uiEntityJoinButton.inviteOnly")}</span>
      </div>
    );
  }

  // Candidature en attente, y compris pour une guilde ouverte qui filtre ses adhésions avant paiement.
  if (pendingApp) {
    return (
      <Badge variant="outline" className="gap-1">
        <Clock className="h-3 w-3" /> {t("uiEntityJoinButton.applicationPending")}
      </Badge>
    );
  }

  if (joinPolicy === "APPROVAL_REQUIRED") {
    return (
      <>
        <Button size="sm" variant="outline" onClick={() => {
          setAnswers(applicationQuestions.map(() => ""));
          setApplyOpen(true);
        }}>
          <UserPlus className="h-4 w-4 mr-1" /> {t("uiEntityJoinButton.applyToJoin")}
        </Button>

        <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
          <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t("uiEntityJoinButton.applyToJoin")}</DialogTitle>
              <DialogDescription>{t("uiEntityJoinButton.answerTheQuestionsBelowAdminsWill")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              {applicationQuestions.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("uiEntityJoinButton.noSpecificQuestionsJustSubmitTo")}</p>
              ) : (
                applicationQuestions.map((q, i) => (
                  <div key={i}>
                    <label className="text-sm font-medium mb-1 block">{q}</label>
                    <Textarea
                      value={answers[i] || ""}
                      onChange={(e) => {
                        const next = [...answers];
                        next[i] = e.target.value;
                        setAnswers(next);
                      }}
                      placeholder={t("uiEntityJoinButton.yourAnswer")}
                      maxLength={1000}
                      className="resize-none"
                    />
                  </div>
                ))
              )}
              <Button onClick={() => join(true)} disabled={loading} className="w-full">
                {loading && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                {t("uiEntityJoinButton.submitApplication")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  // OPEN : la base inscrit, ou crée une candidature si la guilde filtre ses adhésions ; le message suit.
  return (
    <Button size="sm" variant="outline" onClick={() => join(false)} disabled={loading}>
      {loading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <UserPlus className="h-4 w-4 mr-1" />}
      {t(`uiEntityJoinButton.join${suffix}`)}
    </Button>
  );
}
