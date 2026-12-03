import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Check, Clock, Copy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { PackEntityForm, type SavedPackEntity } from "@/components/join/PackEntityForm";
import { badgeState, packEntityType } from "@/lib/joinGuild";
import type { PackType } from "@/lib/membershipPacks";

export interface MyPack { code: string; label: string; pack_type: PackType; badge_codes: string[]; end: string | null }
export interface MyPackEntity extends SavedPackEntity { plan_code: string; claim: "claim" | "join" | null; claim_status: "pending" | "accepted" | "refused" | null }

const ICONS = { active: Check, pending: Clock, refused: X } as const;

/** Les packs en cours de la personne : badges actifs ou en attente, lieu ou organisation à compléter. */
export function MyPacks({ guildId, packs, entities, badges, decisions, onChanged }: {
  guildId: string;
  packs: MyPack[];
  entities: MyPackEntity[];
  badges: Map<string, { name: string; needs_validation: boolean }>;
  decisions: Map<string, string>;
  onChanged: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <ul className="space-y-4">
      {packs.map((p) => {
        const entity = entities.find((e) => e.plan_code === p.code) ?? null;
        const type = packEntityType(p.pack_type);
        return (
          <li key={p.code} className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="font-semibold">{p.label}</h3>
              {p.end && <span className="text-xs text-muted-foreground">{t("joinGuild.mine.until", { date: new Date(p.end).toLocaleDateString(i18n.language) })}</span>}
            </div>
            <ul className="space-y-1 text-sm" aria-label={t("joinGuild.mine.badges")}>
              {p.badge_codes.filter((code) => badges.has(code)).map((code) => {
                const badge = badges.get(code)!;
                const state = badgeState(badge.needs_validation, decisions.get(code));
                const Icon = ICONS[state];
                return (
                  <li key={code} className="flex items-start gap-2">
                    <Icon className={state === "active" ? "mt-0.5 h-4 w-4 shrink-0 text-primary" : "mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"} />
                    <span>{badge.name}<span className="text-muted-foreground"> · {t(`joinGuild.mine.badge.${state}`)}</span></span>
                  </li>
                );
              })}
            </ul>
            {type && editing !== p.code && (
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
                {entity ? (
                  <p className="min-w-0 flex-1">
                    <span className="font-medium break-words">{entity.entity_name}</span>
                    {entity.territory_name && <span className="text-muted-foreground"> · {entity.territory_name}</span>}
                    {entity.claim_status && entity.claim_status !== "accepted" && (
                      <span className="block text-xs text-muted-foreground">{t(`joinGuild.mine.claim.${entity.claim_status === "refused" ? "refused" : entity.claim}`)}</span>
                    )}
                  </p>
                ) : <p className="min-w-0 flex-1">{t(type === "GUILD" ? "joinGuild.mine.missingPlace" : "joinGuild.mine.missingOrganisation")}</p>}
                <Button size="sm" variant={entity ? "ghost" : "default"} onClick={() => setEditing(p.code)}>{t(entity ? "joinGuild.mine.edit" : "joinGuild.mine.complete")}</Button>
              </div>
            )}
            {type && editing === p.code && (
              <div className="space-y-3 border-t border-border pt-3">
                <PackEntityForm guildId={guildId} plan={p} initial={entity} submitLabel={t("joinGuild.mine.save")} onSaved={() => { setEditing(null); onChanged(); }} />
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>{t("joinGuild.back")}</Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface SeatCode { code: string; plan_code: string; valid_until: string | null; used: boolean }

/** Les places payées pour d'autres : un code par place, à transmettre. */
export function MySeatCodes({ guildId, userId, labels }: { guildId: string; userId: string; labels: Map<string, string> }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: codes = [] } = useQuery({
    queryKey: ["my-seat-codes", guildId, userId],
    queryFn: async (): Promise<SeatCode[]> => {
      const { data, error } = await supabase.functions.invoke(`guild-membership-codes?guild_id=${guildId}`, { method: "GET" });
      if (error) throw error;
      return (data?.codes ?? []) as SeatCode[];
    },
  });
  if (!codes.length) return null;
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: t("joinGuild.codes.copied") });
    } catch {
      toast({ title: text });
    }
  };
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg font-semibold">{t("joinGuild.codes.title")}</h2>
      <p className="text-sm text-muted-foreground">{t("joinGuild.codes.hint")}</p>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {codes.map((c) => (
          <li key={c.code} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className={c.used ? "font-mono text-muted-foreground line-through" : "font-mono"}>{c.code}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{labels.get(c.plan_code) ?? c.plan_code}</span>
            {c.used
              ? <span className="text-xs text-muted-foreground">{t("joinGuild.codes.used")}</span>
              : <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t("joinGuild.codes.copy", { code: c.code })} onClick={() => copy(c.code)}><Copy className="h-4 w-4" /></Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
