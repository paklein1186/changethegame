import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AddTerritoryDialog } from "@/components/AddTerritoryDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { usePlanExtraGate } from "@/components/plans/PlanExtraDialog";
import { TerritoryPick, type PickedPlace } from "@/components/start/TerritoryPick";
import { autoFollowEntity } from "@/hooks/useFollow";
import { guildDuesErrorKey } from "@/hooks/useGuildMembership";
import {
  carrierValue, fetchRepriseForm, parseCarrier, REPRISE_GROUPS, repriseErrorKey, repriseQuest, repriseReady,
  WHAT_CHANGES_MAX, type RepriseGroup,
} from "@/lib/questReprise";

/** Les guildes de la personne (admin : création directe ; membre : proposition) et les organisations qu'elle gère. */
function useCarriers(userId: string) {
  return useQuery({
    queryKey: ["reprise-carriers", userId],
    staleTime: 60_000,
    queryFn: async () => {
      const [guilds, companies] = await Promise.all([
        supabase.from("guild_members").select("role, guilds(id, name, is_draft, is_deleted)").eq("user_id", userId),
        supabase.from("company_members").select("role, companies(id, name, is_deleted)").eq("user_id", userId),
      ]);
      const isAdmin = (role: unknown) => ["ADMIN", "OWNER"].includes(String(role).toUpperCase());
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
      return {
        guilds: ((guilds.data ?? []) as any[]).filter((m) => m.guilds && !m.guilds.is_deleted && (!m.guilds.is_draft || isAdmin(m.role)))
          .map((m) => ({ id: m.guilds.id as string, name: m.guilds.name as string, admin: isAdmin(m.role) })).sort(byName),
        companies: ((companies.data ?? []) as any[]).filter((m) => m.companies && !m.companies.is_deleted && isAdmin(m.role))
          .map((m) => ({ id: m.companies.id as string, name: m.companies.name as string })).sort(byName),
      };
    },
  });
}

/** Reprendre une quête chez soi : où, qui la porte, ce qui change, et ce qu'on garde. */
export function QuestRepriseDialog({ questId, userId, onClose }: { questId: string; userId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const gate = usePlanExtraGate("quest", { lazy: true });
  const [title, setTitle] = useState("");
  const [whatChanges, setWhatChanges] = useState("");
  const [place, setPlace] = useState<PickedPlace>(null);
  const [carrier, setCarrier] = useState("USER");
  const [picked, setPicked] = useState<Record<RepriseGroup, string[]>>({ tasks: [], needs: [], resources: [] });
  const [cadre, setCadre] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: carriers } = useCarriers(userId);
  const { data: form, error } = useQuery({
    queryKey: ["quest-reprise-form", questId, userId],
    queryFn: () => fetchRepriseForm(questId),
    retry: false,
    // Une lecture de plus effacerait les choix en cours.
    refetchOnWindowFocus: false,
  });

  // Tout est gardé au départ : on retire ce qui ne va pas chez soi.
  useEffect(() => {
    if (!form) return;
    setTitle(form.title);
    setCadre(form.has_cadre);
    setPicked({ tasks: form.tasks.map((x) => x.id), needs: form.needs.map((x) => x.id), resources: form.resources.map((x) => x.id) });
  }, [form]);

  const chosen = parseCarrier(carrier);
  const proposes = chosen.type === "GUILD" && !carriers?.guilds.find((g) => g.id === chosen.id)?.admin;
  const ready = !!form && !busy && repriseReady({ title, whatChanges, territoryId: place?.id ?? null });

  const pickNew = async (id: string) => {
    const { data } = await supabase.from("territories").select("id, name").eq("id", id).maybeSingle();
    if (data) setPlace(data);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const result = await repriseQuest(questId, { title, whatChanges, territoryId: place?.id ?? null, carrier: chosen, picked, cadre });
      if (result.quest_id) {
        await autoFollowEntity(userId, "QUEST", result.quest_id);
        qc.invalidateQueries({ queryKey: ["quests"] });
        toast.success(t("questReprise.created"), { description: t("questReprise.createdHint") });
        onClose();
        navigate(`/quests/${result.quest_id}`);
      } else {
        toast.success(t("questReprise.proposed"), { description: t("questReprise.proposedHint") });
        onClose();
      }
    } catch (e: any) {
      if (gate.handleError(e, submit)) return;
      const key = repriseErrorKey(e?.message) ?? guildDuesErrorKey(e?.message);
      toast.error(t("questReprise.failed"), { description: key ? t(key) : e?.message });
    } finally {
      setBusy(false);
    }
  };

  const toggle = (group: RepriseGroup, ids: string[], on: boolean) =>
    setPicked((p) => ({ ...p, [group]: on ? [...new Set([...p[group], ...ids])] : p[group].filter((x) => !ids.includes(x)) }));

  return (
    <>
      {gate.dialog}
      <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("questReprise.title")}</DialogTitle>
            <DialogDescription>{t("questReprise.intro")}</DialogDescription>
          </DialogHeader>
          {error ? (
            <p className="text-sm text-destructive">{t(repriseErrorKey((error as Error).message) ?? "questReprise.failed")}</p>
          ) : !form ? (
            <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="reprise-title" className="text-sm font-medium">{t("questReprise.titleLabel")}</label>
                <Input id="reprise-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <TerritoryPick value={place} onChange={setPlace} label={t("questReprise.territoryLabel")}
                missing={<AddTerritoryDialog onCreated={pickNew} />} />
              <div className="space-y-1.5">
                <label htmlFor="reprise-what" className="text-sm font-medium">{t("questReprise.whatChanges")}</label>
                <Textarea id="reprise-what" rows={3} maxLength={WHAT_CHANGES_MAX} value={whatChanges}
                  onChange={(e) => setWhatChanges(e.target.value)} placeholder={t("questReprise.whatChangesPlaceholder")} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="reprise-carrier" className="text-sm font-medium">{t("questReprise.carrier")}</label>
                <select id="reprise-carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  <option value="USER">{t("questReprise.me")}</option>
                  {!!carriers?.guilds.length && (
                    <optgroup label={t("questReprise.guilds")}>
                      {carriers.guilds.map((g) => <option key={g.id} value={carrierValue({ type: "GUILD", id: g.id })}>{g.name}</option>)}
                    </optgroup>
                  )}
                  {!!carriers?.companies.length && (
                    <optgroup label={t("questReprise.companies")}>
                      {carriers.companies.map((c) => <option key={c.id} value={carrierValue({ type: "COMPANY", id: c.id })}>{c.name}</option>)}
                    </optgroup>
                  )}
                </select>
                {proposes && <p className="text-xs text-muted-foreground">{t("questReprise.proposesHint")}</p>}
              </div>
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">{t("questReprise.keep")}</legend>
                <p className="text-xs text-muted-foreground">{t("questReprise.keepHint")}</p>
                {REPRISE_GROUPS.filter((g) => form[g].length > 0).map((g) => {
                  const ids = form[g].map((x) => x.id);
                  const all = picked[g].length === ids.length;
                  return (
                    <div key={g} className="rounded-lg border border-border">
                      <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
                        <Checkbox checked={all ? true : picked[g].length ? "indeterminate" : false} onCheckedChange={() => toggle(g, ids, !all)} />
                        {t(`questReprise.groups.${g}`)} ({picked[g].length}/{ids.length})
                      </label>
                      <ul className="max-h-40 overflow-y-auto border-t border-border px-3 py-1">
                        {form[g].map((x) => (
                          <li key={x.id}>
                            <label className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                              <Checkbox className="mt-0.5" checked={picked[g].includes(x.id)} onCheckedChange={(v) => toggle(g, [x.id], v === true)} />
                              {x.title}
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {form.has_cadre && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium">
                    <Checkbox checked={cadre} onCheckedChange={(v) => setCadre(v === true)} />{t("questReprise.groups.cadre")}
                  </label>
                )}
              </fieldset>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>{t("questReprise.cancel")}</Button>
            {!error && (
              <Button onClick={submit} disabled={!ready}>
                {busy && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                {t(proposes ? "questReprise.submitProposal" : "questReprise.submit")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
