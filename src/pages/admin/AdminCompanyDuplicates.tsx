import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, CheckCircle2, Copy, Loader2, Merge } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  blockingCompanies, defaultKeepId, groupDuplicates, summarizeMerge,
  type DuplicateCompanyRow, type DuplicateGroup, type MergeResult,
} from "@/lib/companyMerge";

const QUERY_KEY = ["admin-company-duplicates"];

// admin_company_duplicates et admin_merge_companies ne sont pas encore dans les types générés.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase as any).rpc(fn, args) as Promise<{ data: unknown; error: { message: string } | null }>;

function GroupCard({ group }: { group: DuplicateGroup }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [keepId, setKeepId] = useState<string | null>(() => defaultKeepId(group.companies));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const blocking = blockingCompanies(group.companies, keepId);
  const keep = group.companies.find((c) => c.id === keepId);
  const others = group.companies.filter((c) => c.id !== keepId);

  const merge = async () => {
    if (!keepId) return;
    setBusy(true);
    const { data, error } = await rpc("admin_merge_companies", { _keep: keepId, _drop: others.map((c) => c.id) });
    setBusy(false);
    setConfirmOpen(false);
    if (error) {
      toast({ title: t("uiAdminCompanyDuplicates.mergeFailed"), description: error.message, variant: "destructive" });
      return;
    }
    const s = summarizeMerge(data as MergeResult);
    toast({
      title: t("uiAdminCompanyDuplicates.merged", { count: others.length, name: keep?.name ?? "" }),
      description: [
        t("uiAdminCompanyDuplicates.mergedCounts", { moved: s.moved, removed: s.removed, left: s.left }),
        s.tables.length ? s.tables.map(([table, n]) => `${table} ${n}`).join(", ") : null,
      ].filter(Boolean).join(" — "),
    });
    qc.invalidateQueries({ queryKey: QUERY_KEY });
    qc.invalidateQueries({ queryKey: ["all-companies"] });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{group.reason === "site" ? t("uiAdminCompanyDuplicates.reasonSite") : t("uiAdminCompanyDuplicates.reasonName")}</Badge>
        <span className="text-xs text-muted-foreground">{group.key.replace(/^(name|site):/, "")}</span>
      </div>
      <RadioGroup value={keepId ?? undefined} onValueChange={setKeepId} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {group.companies.map((c: DuplicateCompanyRow) => (
          <Label
            key={c.id}
            htmlFor={`keep-${c.id}`}
            className={`flex cursor-pointer flex-col gap-2 rounded-lg border p-3 font-normal ${c.id === keepId ? "border-primary bg-primary/5" : "border-border"}`}
          >
            <div className="flex items-center gap-2">
              {c.logo_url
                ? <img src={c.logo_url} alt="" className="h-8 w-8 rounded object-cover" />
                : <Building2 className="h-8 w-8 rounded bg-muted p-1.5 text-muted-foreground" />}
              <Link to={`/companies/${c.id}`} target="_blank" className="font-medium hover:text-primary" onClick={(e) => e.stopPropagation()}>
                {c.name}
              </Link>
            </div>
            <dl className="grid grid-cols-2 gap-x-2 text-xs text-muted-foreground">
              <dt>{t("uiAdminCompanyDuplicates.created")}</dt>
              <dd className="tabular-nums">{new Date(c.created_at).toLocaleString(i18n.language)}</dd>
              <dt>{t("uiAdminCompanyDuplicates.members")}</dt><dd className="tabular-nums">{c.member_count}</dd>
              <dt>{t("uiAdminCompanyDuplicates.topics")}</dt><dd className="tabular-nums">{c.topic_count}</dd>
              {c.website_url && <><dt>{t("uiAdminCompanyDuplicates.website")}</dt><dd className="truncate">{c.website_url}</dd></>}
            </dl>
            {c.has_money_refs && (
              <p className="flex items-center gap-1 text-xs text-destructive">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />{t("uiAdminCompanyDuplicates.moneyRefs", { table: c.money_ref ?? "" })}
              </p>
            )}
            <span className="mt-auto flex items-center gap-2 text-sm">
              <RadioGroupItem id={`keep-${c.id}`} value={c.id} />{t("uiAdminCompanyDuplicates.keepThis")}
            </span>
          </Label>
        ))}
      </RadioGroup>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {blocking.length > 0 && (
          <p className="text-xs text-destructive">{t("uiAdminCompanyDuplicates.blocked", { names: blocking.map((c) => c.name).join(", ") })}</p>
        )}
        <Button size="sm" disabled={!keepId || blocking.length > 0 || busy} onClick={() => setConfirmOpen(true)}>
          {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Merge className="mr-1 h-4 w-4" />}{t("uiAdminCompanyDuplicates.merge")}
        </Button>
      </div>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("uiAdminCompanyDuplicates.confirmTitle", { name: keep?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("uiAdminCompanyDuplicates.confirmBody", { count: others.length })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("uiAdminCompanyDuplicates.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void merge(); }} disabled={busy}>
              {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t("uiAdminCompanyDuplicates.confirmMerge")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Admin › Organisations › Doublons : fiches au même nom normalisé ou au même site, côte à côte ; l'admin choisit
 * celle qu'on garde et fusionne les autres (admin_merge_companies), sauf s'il y a de l'argent ou des sièges.
 */
export default function AdminCompanyDuplicates() {
  const { t } = useTranslation();
  const { data = [], isLoading, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const { data: rows, error } = await rpc("admin_company_duplicates");
      if (error) throw error;
      return groupDuplicates((rows ?? []) as DuplicateCompanyRow[]);
    },
  });

  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Copy className="h-6 w-6 text-primary" /> {t("uiAdminCompanyDuplicates.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("uiAdminCompanyDuplicates.intro")}</p>
      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : isError ? (
        <p className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />{t("uiAdminCompanyDuplicates.loadFailed")}
        </p>
      ) : data.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />{t("uiAdminCompanyDuplicates.empty")}
        </p>
      ) : (
        data.map((g) => <GroupCard key={g.key} group={g} />)
      )}
    </div>
  );
}
