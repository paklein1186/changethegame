import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Shield } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  GUILD_KINDS, conversionBlock, countRows, refLabel, summarizeConversion,
  type CompanyToGuildPreview, type CompanyToGuildResult, type GuildKind,
} from "@/lib/companyToGuild";

// admin_company_to_guild_preview et admin_company_to_guild ne sont pas encore dans les types générés.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as any).rpc(fn, args) as Promise<{ data: unknown; error: { message: string } | null }>;

const KIND_LABEL: Record<GuildKind, string> = {
  network: "uiAdminCompanyToGuild.kindNetwork",
  place: "uiAdminCompanyToGuild.kindPlace",
  collective: "uiAdminCompanyToGuild.kindCollective",
  guild: "uiAdminCompanyToGuild.kindGuild",
};

function CountList({ title, rows }: { title: string; rows: [string, number][] }) {
  const { t } = useTranslation();
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{title}</p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
        {rows.map(([key, n]) => (
          <li key={key} className="flex justify-between gap-2">
            <span className="truncate">{refLabel(t, key)}</span><span className="tabular-nums">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Admin › Organisations : « Transformer en guilde ». Montre d'abord l'aperçu de la base (ce qui passe à la guilde, ce
 * qui reste sur l'organisation, ce qui bloque), puis transforme après confirmation.
 */
export function CompanyToGuildDialog({ companyId, companyName, open, onOpenChange }: {
  companyId: string; companyName: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [kind, setKind] = useState<GuildKind>("network");
  const [busy, setBusy] = useState(false);
  const { data: preview, isLoading, error } = useQuery({
    queryKey: ["admin-company-to-guild-preview", companyId],
    queryFn: async () => {
      const { data, error: err } = await rpc("admin_company_to_guild_preview", { _company: companyId });
      if (err) throw new Error(err.message);
      return data as CompanyToGuildPreview;
    },
    enabled: open,
    staleTime: 0,
  });
  const block = conversionBlock(preview);

  const convert = async () => {
    setBusy(true);
    const { data, error: err } = await rpc("admin_company_to_guild", { _company: companyId, _kind: kind });
    setBusy(false);
    if (err) {
      toast({ title: t("uiAdminCompanyToGuild.failed"), description: err.message, variant: "destructive" });
      return;
    }
    const result = data as CompanyToGuildResult;
    const s = summarizeConversion(result);
    toast({
      title: t("uiAdminCompanyToGuild.done", { name: companyName }),
      description: t("uiAdminCompanyToGuild.doneCounts", { moved: s.moved, left: s.left }),
    });
    onOpenChange(false);
    qc.invalidateQueries({ queryKey: ["all-companies"] });
    qc.invalidateQueries({ queryKey: ["admin-company-duplicates"] });
    qc.invalidateQueries({ queryKey: ["admin-company-to-guild-preview", companyId] });
    navigate(`/guilds/${result.guild_id}`);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("uiAdminCompanyToGuild.title", { name: companyName })}</DialogTitle>
          <DialogDescription>{t("uiAdminCompanyToGuild.intro")}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : error || !preview ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />{t("uiAdminCompanyToGuild.loadFailed")}
          </p>
        ) : (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            {block?.kind === "converted" && (
              <p className="text-sm">
                {t("uiAdminCompanyToGuild.alreadyConverted")}{" "}
                <Link to={`/guilds/${block.guildId}`} className="text-primary underline">{t("uiAdminCompanyToGuild.openGuild")}</Link>
              </p>
            )}
            {block?.kind === "deleted" && <p className="text-sm text-destructive">{t("uiAdminCompanyToGuild.deleted")}</p>}
            {block?.kind === "blockers" && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive space-y-1">
                <p className="flex items-center gap-1 font-medium"><AlertTriangle className="h-4 w-4 shrink-0" />{t("uiAdminCompanyToGuild.blocked")}</p>
                <ul className="list-disc pl-5 text-xs">
                  {block.blockers.map((b) => <li key={b}>{refLabel(t, b)} <span className="opacity-70">({b})</span></li>)}
                </ul>
              </div>
            )}

            {!block && (
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("uiAdminCompanyToGuild.kindQuestion")}</p>
                <RadioGroup value={kind} onValueChange={(v) => setKind(v as GuildKind)} className="grid grid-cols-2 gap-2">
                  {GUILD_KINDS.map((k) => (
                    <Label key={k} htmlFor={`kind-${k}`} className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 font-normal">
                      <RadioGroupItem id={`kind-${k}`} value={k} />{t(KIND_LABEL[k])}
                    </Label>
                  ))}
                </RadioGroup>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              {preview.creator.awaiting_claim
                ? t("uiAdminCompanyToGuild.creatorNone")
                : t("uiAdminCompanyToGuild.creatorAdmin", { name: preview.creator.name ?? preview.creator.user_id })}
            </p>
            <CountList title={t("uiAdminCompanyToGuild.moves")} rows={countRows(preview.moves)} />
            <CountList title={t("uiAdminCompanyToGuild.stays")} rows={countRows(preview.stays)} />
            {preview.unmapped_fields.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("uiAdminCompanyToGuild.unmappedFields", { fields: preview.unmapped_fields.join(", ") })}
              </p>
            )}
            {!block && <p className="text-xs text-muted-foreground">{t("uiAdminCompanyToGuild.irreversible")}</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t("uiAdminCompanyToGuild.cancel")}</Button>
          <Button onClick={() => void convert()} disabled={busy || isLoading || !preview || !!block}>
            {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Shield className="mr-1 h-4 w-4" />}
            {t("uiAdminCompanyToGuild.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
