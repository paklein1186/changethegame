import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bot } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReportButton } from "@/components/ReportButton";
import { ReportTargetType } from "@/types/enums";
import { toast } from "sonner";
import { guildAwaitingClaim } from "@/lib/guildCard";

interface Props {
  guild: {
    id: string;
    auto_created_by_agent_id?: string | null;
    claim_origin_company_id?: string | null;
    claimed_at?: string | null;
    is_physical_place?: boolean | null;
  };
  isLoggedIn: boolean;
}

interface ClaimRequest { id: string; user_id: string; message: string | null; name?: string | null }

/**
 * Shown on a guild created automatically by an external agent, until the coordination hands it to someone who asked.
 * A place comes from an agent's directory (Space2…); an organisation was prepared by ChangeTheGame from public information.
 * A guild converted from an organisation nobody managed (`claim_origin_company_id`) is claimed the same way; platform
 * admins decide.
 */
export function AutoGuildBanner({ guild, isLoggedIn }: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { session } = useAuth();
  const me = session?.user?.id;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isAuto = guildAwaitingClaim(guild);
  const isConverted = !guild.auto_created_by_agent_id && !!guild.claim_origin_company_id;
  const isPlace = guild.is_physical_place !== false;

  const { data: agent } = useQuery({
    queryKey: ["auto-guild-agent", guild.auto_created_by_agent_id],
    enabled: isAuto && isPlace && !isConverted,
    queryFn: async () => {
      const { data } = await supabase.from("agents").select("name").eq("id", guild.auto_created_by_agent_id!).maybeSingle();
      return data;
    },
  });
  // Fiche tenue pour Pi (PA, 28/12) : l'intendant ne la revendique pas, il attend qu'on la reprenne.
  const { data: isPi = false } = useQuery({
    queryKey: ["guild-held-for-pi", guild.id],
    enabled: isAuto && !isConverted,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("guild_held_for_pi", { p_guild_id: guild.id });
      return data === true;
    },
  });
  const { data: isSteward = false } = useQuery({
    queryKey: ["guild-stewarded-by-me", guild.id, me],
    enabled: isAuto && !!me,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("guild_stewarded_by_me", { p_guild_id: guild.id });
      return data === true;
    },
  });

  // RLS : sa propre demande, ou toutes pour la coordination.
  const { data: requests = [] } = useQuery({
    queryKey: ["guild-claim-requests", guild.id, me],
    enabled: isAuto && !!me,
    queryFn: async (): Promise<ClaimRequest[]> => {
      const { data, error } = await supabase.from("guild_claim_requests" as any)
        .select("id, user_id, message").eq("guild_id", guild.id).eq("status", "pending").order("created_at");
      if (error) throw error;
      const rows = (data ?? []) as unknown as ClaimRequest[];
      if (!rows.length) return rows;
      const { data: people } = await supabase.from("profiles").select("user_id, name").in("user_id", rows.map((r) => r.user_id));
      return rows.map((r) => ({ ...r, name: people?.find((p) => p.user_id === r.user_id)?.name }));
    },
  });
  const { data: canDecide = false } = useQuery({
    queryKey: ["can-decide-guild-claim", guild.id, me],
    enabled: isAuto && !!me,
    queryFn: async () => {
      const { data } = await supabase.rpc("can_decide_guild_claim" as any, { p_guild_id: guild.id } as any);
      return (data as unknown) === true;
    },
  });

  if (!isAuto) return null;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["guild-claim-requests", guild.id] });
    qc.invalidateQueries({ queryKey: ["guild", guild.id] });
  };
  const claim = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("claim_auto_guild" as any, { p_guild_id: guild.id, p_message: message } as any);
    setBusy(false);
    if (error) { toast.error(t("autoGuild.claimFailed")); return; }
    toast.success(t("autoGuild.claimed"));
    refresh();
  };
  const decide = async (id: string, accept: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc("decide_guild_claim" as any, { p_id: id, p_accept: accept } as any);
    setBusy(false);
    if (error) toast.error(t("autoGuild.decideFailed"));
    else toast.success(t(accept ? "autoGuild.accepted" : "autoGuild.refused"));
    refresh();
  };
  const asked = requests.some((r) => r.user_id === me);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning/60 bg-warning/10 p-3">
      <Bot className="h-4 w-4 text-warning-foreground shrink-0" />
      <p className="flex-1 min-w-[220px] text-sm text-warning-foreground ">
        {isConverted
          ? t("autoGuild.noticeConverted")
          : isPi ? t(isSteward ? "autoGuild.noticePiSteward" : "autoGuild.noticePi")
          : isPlace ? t("autoGuild.notice", { agent: agent?.name ?? t("autoGuild.anAgent") }) : t("autoGuild.noticeOrganisation")}
      </p>
      {isSteward ? null : !isLoggedIn ? (
        <Button size="sm" asChild><Link to="/login">{t("autoGuild.loginToClaim")}</Link></Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {asked ? (
            <span className="text-sm font-medium text-warning-foreground ">{t("autoGuild.pending")}</span>
          ) : (
            <>
              <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} className="h-9 w-full sm:w-64"
                placeholder={t(isPlace ? "autoGuild.messagePlaceholder" : "autoGuild.messagePlaceholderOrganisation")}
                aria-label={t(isPlace ? "autoGuild.messagePlaceholder" : "autoGuild.messagePlaceholderOrganisation")} />
              <Button size="sm" onClick={claim} disabled={busy}>{t("autoGuild.claim")}</Button>
            </>
          )}
          <ReportButton targetType={ReportTargetType.GUILD} targetId={guild.id} variant="inline" />
        </div>
      )}
      {canDecide && requests.length > 0 && (
        <div className="w-full space-y-2 border-t border-warning/60 pt-3">
          <p className="text-sm font-medium text-warning-foreground ">{t("autoGuild.requests")}</p>
          {requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm text-warning-foreground ">
              <div className="flex-1 min-w-[200px]">
                <Link to={`/users/${r.user_id}`} className="font-medium underline">{r.name || t("autoGuild.someone")}</Link>
                {r.message && <p className="break-words">{r.message}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => decide(r.id, true)} disabled={busy}>{t("autoGuild.accept")}</Button>
                <Button size="sm" variant="outline" onClick={() => decide(r.id, false)} disabled={busy}>{t("autoGuild.refuse")}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
