import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResourceOfferFields } from "@/components/quest/ResourceOfferFields";
import { cleanOffers, fetchJoinForm, INTENTION_MAX, joinQuest, offerQuestResources, type ResourceOffer } from "@/lib/questResources";

const MODALITY_KEYS = ["reunions", "reunions_note", "attentes", "duree", "confidentialite", "qui_peut_entrer", "sortie"] as const;

/**
 * Rejoindre une quête : son cadre en vigueur (à accepter s'il existe), une intention en une phrase et ce que la
 * personne pense pouvoir apporter. La base décide : membre aussitôt, demande aux responsables, ou refus.
 */
export function QuestJoinDialog({ questId, questTitle, userId, open, onOpenChange }: {
  questId: string;
  questTitle: string;
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [intention, setIntention] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [offers, setOffers] = useState<ResourceOffer[]>([]);
  const [busy, setBusy] = useState(false);
  const { data: form, isLoading, error } = useQuery({
    queryKey: ["quest-join-form", questId, userId],
    enabled: open && !!questId && !!userId,
    queryFn: () => fetchJoinForm(questId),
  });
  const cadre = form?.cadre ?? null;
  const closed = form?.entry_mode === "ferme" && !form?.member;
  const canSubmit = !!form && !closed && intention.trim().length > 0 && intention.length <= INTENTION_MAX && (!cadre || accepted) && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      const result = await joinQuest(questId, cadre?.version ?? null, intention);
      let refused = 0;
      if (cleanOffers(offers).length) refused = (await offerQuestResources(questId, offers)).refused.length;
      toast.success(t(`questJoin.result.${result.etat}`), refused ? { description: t("questJoin.someRefused", { count: refused }) } : undefined);
      for (const key of ["quest-participants", "my-quest-access", "quest-resources", "quest-join-form"]) qc.invalidateQueries({ queryKey: [key] });
      onOpenChange(false);
    } catch (e: any) {
      toast.error(t("questJoin.failed"), { description: e?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("questJoin.title", { title: questTitle })}</DialogTitle>
          <DialogDescription>
            {form?.entry_mode === "sous_validation" ? t("questJoin.byRequest") : t("questJoin.intro")}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <p className="text-sm text-destructive">{(error as Error).message}</p>
        ) : closed ? (
          <p className="text-sm">{t("questJoin.closed")}</p>
        ) : (
          <div className="space-y-5">
            {form?.pending && <p className="rounded-lg bg-muted/50 p-3 text-sm">{t("questJoin.pending")}</p>}
            {cadre && (
              <section className="space-y-2 rounded-xl border border-border p-3">
                <p className="text-sm font-medium">{t("questJoin.cadreTitle", { version: cadre.version })}</p>
                {cadre.intention && <p className="text-sm text-muted-foreground whitespace-pre-line">{cadre.intention}</p>}
                {MODALITY_KEYS.some((k) => cadre.modalites?.[k]) && (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    {MODALITY_KEYS.filter((k) => cadre.modalites?.[k]).map((k) => (
                      <div key={k} className="contents">
                        <dt className="text-muted-foreground">{t(`questJoin.modalites.${k}`)}</dt>
                        <dd>{cadre.modalites[k]}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <label className="flex items-center gap-2 text-sm cursor-pointer pt-1">
                  <Checkbox checked={accepted} onCheckedChange={(v) => setAccepted(v === true)} />
                  {t("questJoin.accept")}
                </label>
              </section>
            )}
            <section className="space-y-1.5">
              <label htmlFor="quest-join-intention" className="text-sm font-medium">{t("questJoin.intention")}</label>
              <Textarea id="quest-join-intention" rows={3} maxLength={INTENTION_MAX} value={intention}
                onChange={(e) => setIntention(e.target.value)} placeholder={t("questJoin.intentionPlaceholder")} />
              <p className="text-xs text-muted-foreground text-right tabular-nums">{intention.length}/{INTENTION_MAX}</p>
            </section>
            <section className="space-y-2">
              <p className="text-sm font-medium">{t("questJoin.bring")}</p>
              <p className="text-xs text-muted-foreground">{t("questJoin.bringHint")}</p>
              <ResourceOfferFields userId={userId} offers={offers} onChange={setOffers} />
            </section>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("questJoin.cancel")}</Button>
          {!closed && (
            <Button onClick={submit} disabled={!canSubmit}>
              {busy && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {form?.entry_mode === "sous_validation" && !form.member ? t("questJoin.submitRequest") : t("questJoin.submit")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
