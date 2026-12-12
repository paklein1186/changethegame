import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HandHeart, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ResourceOfferFields } from "@/components/quest/ResourceOfferFields";
import {
  addProjectResource, cleanOffers, fetchQuestResources, offerQuestResources, removeResource,
  RESOURCE_KINDS, type QuestResource, type ResourceKind, type ResourceOffer,
} from "@/lib/questResources";

/**
 * Ressources de la quête, à côté de ses besoins : ce que le projet a et peut partager (ajouté par ses
 * responsables) et ce que chaque membre a dit pouvoir apporter (transparent pour qui voit la quête).
 */
export function QuestResources({ questId, userId, isAdmin, isMember }: {
  questId: string;
  userId: string | null;
  isAdmin: boolean;
  isMember: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["quest-resources", questId],
    queryFn: () => fetchQuestResources(questId),
  });
  const offererIds = [...new Set(rows.map((r) => r.offered_by).filter((id): id is string => !!id))];
  const { data: people = [] } = useQuery({
    queryKey: ["quest-resources-people", offererIds],
    enabled: offererIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("user_id, name").in("user_id", offererIds);
      return (data ?? []) as { user_id: string; name: string | null }[];
    },
  });
  const nameOf = (id: string) => people.find((p) => p.user_id === id)?.name ?? t("questResources.someone");
  const refresh = () => qc.invalidateQueries({ queryKey: ["quest-resources", questId] });

  const [adding, setAdding] = useState(false);
  const [offering, setOffering] = useState(false);
  const [draft, setDraft] = useState<{ kind: ResourceKind; title: string; description: string }>({ kind: "lieu", title: "", description: "" });
  const [offers, setOffers] = useState<ResourceOffer[]>([]);
  const [busy, setBusy] = useState(false);

  const saveProject = async () => {
    if (!draft.title.trim()) return;
    setBusy(true);
    try {
      await addProjectResource(questId, draft);
      toast.success(t("questResources.saved"));
      setAdding(false);
      setDraft({ kind: "lieu", title: "", description: "" });
      refresh();
    } catch (e: any) {
      toast.error(t("questResources.failed"), { description: e?.message });
    } finally { setBusy(false); }
  };
  const saveOffers = async () => {
    if (!cleanOffers(offers).length) return;
    setBusy(true);
    try {
      const r = await offerQuestResources(questId, offers);
      toast.success(t("questResources.saved"), r.refused.length ? { description: t("questJoin.someRefused", { count: r.refused.length }) } : undefined);
      setOffering(false);
      setOffers([]);
      refresh();
    } catch (e: any) {
      toast.error(t("questResources.failed"), { description: e?.message });
    } finally { setBusy(false); }
  };
  const remove = async (r: QuestResource) => {
    try { await removeResource(r.id); refresh(); } catch { toast.error(t("questResources.failed")); }
  };

  const project = rows.filter((r) => !r.offered_by);
  const offered = rows.filter((r) => r.offered_by);
  const Item = ({ r }: { r: QuestResource }) => (
    <li className="flex items-start gap-3 rounded-lg border border-border/70 p-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          {r.title} <Badge variant="outline" className="ml-1 text-[10px]">{t(`questResources.kinds.${r.kind}`)}</Badge>
        </p>
        {r.description && <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-line">{r.description}</p>}
        {r.offered_by && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("questResources.by")} <Link className="underline" to={`/users/${r.offered_by}`}>{nameOf(r.offered_by)}</Link>
          </p>
        )}
      </div>
      {(isAdmin || (userId && r.offered_by === userId)) && (
        <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={t("questResources.remove")} onClick={() => remove(r)}>
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </li>
  );

  return (
    <section className="mt-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold flex items-center gap-2"><HandHeart className="h-5 w-5 text-primary" />{t("questResources.title")}</h3>
        <div className="flex gap-2">
          {isAdmin && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5 mr-1" />{t("questResources.add")}</Button>}
          {isMember && userId && <Button size="sm" onClick={() => setOffering(true)}><Plus className="h-3.5 w-3.5 mr-1" />{t("questResources.offer")}</Button>}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t("questResources.intro")}</p>
      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("questResources.empty")}</p>
      ) : (
        <div className="space-y-4">
          {project.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("questResources.project")}</p>
              <ul className="space-y-2">{project.map((r) => <Item key={r.id} r={r} />)}</ul>
            </div>
          )}
          {offered.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("questResources.offered")}</p>
              <ul className="space-y-2">{offered.map((r) => <Item key={r.id} r={r} />)}</ul>
            </div>
          )}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("questResources.addTitle")}</DialogTitle>
            <DialogDescription>{t("questResources.addHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Select value={draft.kind} onValueChange={(v) => setDraft({ ...draft, kind: v as ResourceKind })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{RESOURCE_KINDS.map((k) => <SelectItem key={k} value={k}>{t(`questResources.kinds.${k}`)}</SelectItem>)}</SelectContent>
            </Select>
            <Input maxLength={200} value={draft.title} placeholder={t("questJoin.resourcePlaceholder")} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <Textarea rows={3} maxLength={1000} value={draft.description} placeholder={t("questResources.descriptionPlaceholder")}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAdding(false)}>{t("questJoin.cancel")}</Button>
            <Button onClick={saveProject} disabled={busy || !draft.title.trim()}>{t("questResources.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={offering} onOpenChange={setOffering}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("questResources.offerTitle")}</DialogTitle>
            <DialogDescription>{t("questJoin.bringHint")}</DialogDescription>
          </DialogHeader>
          {userId && <ResourceOfferFields userId={userId} offers={offers} onChange={setOffers} />}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOffering(false)}>{t("questJoin.cancel")}</Button>
            <Button onClick={saveOffers} disabled={busy || !cleanOffers(offers).length}>{t("questResources.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
