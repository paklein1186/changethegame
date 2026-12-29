import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

interface ClaimRequest { id: string; user_id: string; message: string | null; name?: string | null }

/**
 * Fiche d'organisation créée sans gestionnaire, pour un acteur cité dans un dossier d'intégration (PA, 2026-12-13) :
 * la structure demande à la gérer (request_company_claim) et un admin de la plateforme décide (decide_company_claim).
 */
export function CompanyClaimBanner({ company }: { company: { id: string; awaiting_claim?: boolean | null; added_by_guild_id?: string | null } }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { session } = useAuth();
  const me = session?.user?.id;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const waiting = !!company.awaiting_claim;

  const { data: guild } = useQuery({
    queryKey: ["company-added-by-guild", company.added_by_guild_id],
    enabled: waiting && !!company.added_by_guild_id,
    queryFn: async () => {
      const { data } = await supabase.from("guilds").select("id, name").eq("id", company.added_by_guild_id!).maybeSingle();
      return data;
    },
  });
  // RLS : sa propre demande, ou toutes pour les admins de la plateforme.
  const { data: requests = [] } = useQuery({
    queryKey: ["company-claim-requests", company.id, me],
    enabled: waiting && !!me,
    queryFn: async (): Promise<ClaimRequest[]> => {
      const { data, error } = await (supabase as any).from("company_claim_requests")
        .select("id, user_id, message").eq("company_id", company.id).eq("status", "pending").order("created_at");
      if (error) throw error;
      const rows = (data ?? []) as ClaimRequest[];
      if (!rows.length) return rows;
      const { data: people } = await supabase.from("profiles").select("user_id, name").in("user_id", rows.map((r) => r.user_id));
      return rows.map((r) => ({ ...r, name: people?.find((p) => p.user_id === r.user_id)?.name }));
    },
  });
  const { data: canDecide = false } = useQuery({
    queryKey: ["can-decide-company-claim", me],
    enabled: waiting && !!me,
    queryFn: async () => ((await (supabase as any).rpc("can_decide_company_claim")).data as unknown) === true,
  });

  if (!waiting) return null;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["company-claim-requests", company.id] });
    qc.invalidateQueries({ queryKey: ["company", company.id] });
  };
  const claim = async () => {
    setBusy(true);
    const { error } = await (supabase as any).rpc("request_company_claim", { p_company_id: company.id, p_message: message });
    setBusy(false);
    if (error) { toast.error(t("companyClaim.claimFailed")); return; }
    toast.success(t("companyClaim.claimed"));
    refresh();
  };
  const decide = async (id: string, accept: boolean) => {
    setBusy(true);
    const { error } = await (supabase as any).rpc("decide_company_claim", { p_id: id, p_accept: accept });
    setBusy(false);
    if (error) toast.error(t("companyClaim.decideFailed"));
    else toast.success(t(accept ? "companyClaim.accepted" : "companyClaim.refused"));
    refresh();
  };
  const asked = requests.some((r) => r.user_id === me);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning/60 bg-warning/10 p-3">
      <KeyRound className="h-4 w-4 text-warning-foreground shrink-0" />
      <p className="flex-1 min-w-[220px] text-sm text-warning-foreground ">
        {/* Sans réseau d'origine : une fiche créée pour d'autres puis passée à Pi (20270119710000). */}
        {t(company.added_by_guild_id ? "companyClaim.notice" : "companyClaim.noticeToTakeOver")}
        {guild && <> · <Link to={`/guilds/${guild.id}`} className="underline">{t("companyClaim.addedBy", { guild: guild.name })}</Link></>}
      </p>
      {!me ? (
        <Button size="sm" asChild><Link to="/login">{t("companyClaim.loginToClaim")}</Link></Button>
      ) : asked ? (
        <span className="text-sm font-medium text-warning-foreground ">{t("companyClaim.pending")}</span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} className="h-9 w-full sm:w-64"
            placeholder={t("companyClaim.messagePlaceholder")} aria-label={t("companyClaim.messagePlaceholder")} />
          <Button size="sm" onClick={claim} disabled={busy}>{t("companyClaim.claim")}</Button>
        </div>
      )}
      {canDecide && requests.length > 0 && (
        <div className="w-full space-y-2 border-t border-warning/60 pt-3">
          <p className="text-sm font-medium text-warning-foreground ">{t("companyClaim.requests")}</p>
          {requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm text-warning-foreground ">
              <div className="flex-1 min-w-[200px]">
                <Link to={`/users/${r.user_id}`} className="font-medium underline">{r.name || t("companyClaim.someone")}</Link>
                {r.message && <p className="break-words">{r.message}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => decide(r.id, true)} disabled={busy}>{t("companyClaim.accept")}</Button>
                <Button size="sm" variant="outline" onClick={() => decide(r.id, false)} disabled={busy}>{t("companyClaim.refuse")}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
