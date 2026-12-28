import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CoResponderPicker, type PickedPerson } from "@/components/needs/CoResponderPicker";
import { needResponseErrorKey, needResponseHref, notifyNeedResponseInvitation } from "@/lib/needResponse";

/** Le besoin auquel on répond : Explorer › Besoins et la page de la quête ouvrent le même formulaire. */
export interface OfferTarget {
  need_id: string;
  title: string;
  quest_title: string;
  my_proposal_pending: boolean;
}

/** « Proposer mon aide » sur un besoin de quête (propose_need_contribution, co-répondants invités un par un). */
export function OfferHelpDialog({ need, onClose, onSent }: { need: OfferTarget | null; onClose: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [team, setTeam] = useState<PickedPerson[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [terms, setTerms] = useState<"free" | "CREDITS" | "FIAT">("free");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!need) return;
    // A draft prepared by Pi, if any: used once, then forgotten.
    let draft: { title?: string | null; message?: string | null; terms?: string | null; amount?: number | null } = {};
    try {
      const key = `pi-offer-draft:${need.need_id}`;
      draft = JSON.parse(sessionStorage.getItem(key) ?? "{}") ?? {};
      sessionStorage.removeItem(key);
    } catch { /* ignore */ }
    const draftTerms = ["free", "CREDITS", "FIAT"].includes(draft.terms ?? "") ? (draft.terms as "free" | "CREDITS" | "FIAT") : "free";
    setTitle((draft.title || t("needsExplore.offerDefaultTitle", { need: need.title })).slice(0, 160));
    setMessage((draft.message ?? "").slice(0, 2000));
    setTerms(draftTerms);
    setAmount(draftTerms !== "free" && Number(draft.amount) > 0 ? String(draft.amount) : "");
    setTeam([]);
  }, [need, t]);

  const send = async () => {
    if (!need || !title.trim()) return;
    setBusy(true);
    const value = Math.max(0, Number(amount) || 0);
    const { data, error } = await (supabase as any).rpc("propose_need_contribution", {
      p_need_id: need.need_id,
      p_title: title.trim(),
      p_description: message.trim() || null,
      p_currency: terms === "FIAT" ? "FIAT" : "CREDITS",
      p_requested_credits: terms === "CREDITS" ? value : 0,
      p_requested_fiat: terms === "FIAT" ? value : 0,
    });
    if (error) {
      setBusy(false);
      toast.error(t("needsExplore.offerFailed"), { description: error.message });
      return;
    }
    // Les co-répondants : une invitation chacun (la base vérifie que c'est bien la porteuse qui invite).
    let invited = 0;
    for (const person of team) {
      const { data: responderId, error: inviteError } = await (supabase as any).rpc("invite_need_coresponder", {
        p_proposal_id: data?.proposal_id, p_user_id: person.user_id,
      });
      if (inviteError) {
        const key = needResponseErrorKey(inviteError.message);
        toast.error(t("needResponse.inviteFailed", { name: person.name ?? "" }), { description: key ? t(`needResponse.errors.${key}`) : inviteError.message });
        continue;
      }
      invited += 1;
      if (typeof responderId === "string") notifyNeedResponseInvitation(responderId);
    }
    setBusy(false);
    if (data?.updated) toast.success(t("needsExplore.offerUpdated"));
    else if (data?.relayed_to_platform) toast.success(t("needsExplore.offerRelayed"));
    else toast.success(t("needsExplore.offerDone", { count: data?.notified ?? 0 }));
    if (invited > 0) toast.success(t("needResponse.teamInvited", { count: invited }));
    onSent();
    onClose();
    if (data?.proposal_id) navigate(needResponseHref(data.proposal_id));
  };

  return (
    <Dialog open={!!need} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("needsExplore.offerTitle")}</DialogTitle>
          <DialogDescription>
            {need && t("needsExplore.offerDesc", { need: need.title, quest: need.quest_title })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="offer-title">{t("needsExplore.offerWhat")}</Label>
            <Input id="offer-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="offer-message">{t("needsExplore.offerHow")}</Label>
            <Textarea id="offer-message" value={message} maxLength={2000} className="min-h-[96px] resize-none"
              placeholder={t("needsExplore.offerHowPlaceholder")} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("needsExplore.offerTerms")}</Label>
            <div className="flex flex-wrap gap-2">
              {(["free", "CREDITS", "FIAT"] as const).map((v) => (
                <Button key={v} type="button" size="sm" variant={terms === v ? "default" : "outline"} onClick={() => setTerms(v)}>
                  {t(`needsExplore.terms.${v}`)}
                </Button>
              ))}
            </div>
            {terms !== "free" && (
              <Input type="number" min={0} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                placeholder={terms === "FIAT" ? t("needsExplore.amountEur") : t("needsExplore.amountCtg")} className="mt-2 w-48" />
            )}
          </div>
          <div className="space-y-1.5">
            <Label>{t("needResponse.together")}</Label>
            <p className="text-xs text-muted-foreground">{t("needResponse.togetherHint")}</p>
            <CoResponderPicker selected={team} disabled={busy}
              onAdd={(p) => setTeam((list) => (list.some((x) => x.user_id === p.user_id) || list.length >= 10 ? list : [...list, p]))}
              onRemove={(id) => setTeam((list) => list.filter((x) => x.user_id !== id))} />
          </div>
          <p className="text-xs text-muted-foreground">{t("needsExplore.offerWho")}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("needsExplore.cancel")}</Button>
          <Button onClick={send} disabled={busy || !title.trim()} className="gap-1.5">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {need?.my_proposal_pending ? t("needsExplore.offerUpdate") : t("needsExplore.offerSend")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
