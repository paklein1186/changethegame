import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { capabilityLabel } from "@/lib/capabilityText";
import { RESOURCE_KINDS, type ResourceKind, type ResourceOffer } from "@/lib/questResources";

/**
 * « Ce que je peux apporter » : des compétences déjà listées sur le profil (cochées) et des ressources libres
 * (un lieu, du matériel, du temps…). Utilisé pour rejoindre une quête et pour proposer ensuite.
 */
export function ResourceOfferFields({ userId, offers, onChange }: {
  userId: string;
  offers: ResourceOffer[];
  onChange: (offers: ResourceOffer[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: skills = [] } = useQuery({
    queryKey: ["my-confirmed-capabilities", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await (supabase as any).from("capabilities").select("id, label, label_i18n")
        .eq("owner_type", "profile").eq("owner_id", userId).eq("status", "confirmed").order("label").limit(40);
      return (data ?? []) as { id: string; label: string; label_i18n: Record<string, string> | null }[];
    },
  });
  const picked = new Set(offers.filter((o) => o.capability_id).map((o) => o.capability_id));
  const free = offers.map((o, i) => ({ o, i })).filter(({ o }) => !o.capability_id);

  const toggleSkill = (id: string) =>
    onChange(picked.has(id) ? offers.filter((o) => o.capability_id !== id) : [...offers, { capability_id: id }]);
  const setFree = (i: number, patch: Partial<ResourceOffer>) => onChange(offers.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">{t("questJoin.mySkills")}</p>
        {skills.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("questJoin.noSkills")}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <button key={s.id} type="button" onClick={() => toggleSkill(s.id)} aria-pressed={picked.has(s.id)}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${picked.has(s.id) ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/50"}`}>
                {capabilityLabel(s, i18n.language)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">{t("questJoin.otherResources")}</p>
        {free.map(({ o, i }) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Select value={o.kind ?? "autre"} onValueChange={(v) => setFree(i, { kind: v as ResourceKind })}>
              <SelectTrigger className="h-9 w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {RESOURCE_KINDS.filter((k) => k !== "competence").map((k) => <SelectItem key={k} value={k}>{t(`questResources.kinds.${k}`)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input className="h-9 flex-1 min-w-[160px]" maxLength={200} value={o.title ?? ""} placeholder={t("questJoin.resourcePlaceholder")}
              onChange={(e) => setFree(i, { title: e.target.value })} />
            <Button type="button" size="icon" variant="ghost" className="h-9 w-9" aria-label={t("questResources.remove")}
              onClick={() => onChange(offers.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={offers.length >= 10}
          onClick={() => onChange([...offers, { kind: "savoir_faire", title: "" }])}>
          <Plus className="h-3.5 w-3.5 mr-1" />{t("questJoin.addResource")}
        </Button>
      </div>
    </div>
  );
}
