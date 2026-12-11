import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

/**
 * Parrainages : le lien à partager et qui s'est inscrit grâce à lui. Dans « Mon espace » › Portefeuille, à côté des
 * XP qu'ils rapportent (lot 4 de l'audit du 11/12 : ce n'est pas un réglage).
 */
export function ReferralsSection({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: referrals = [] } = useQuery({
    queryKey: ["referrals", userId],
    queryFn: async () => {
      const { data } = await supabase.from("referrals").select("*").eq("owner_user_id", userId).order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!userId,
  });
  const link = referrals.length > 0 ? `https://changethegame.xyz/signup?ref=${referrals[0].code}` : null;

  const createCode = async () => {
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    const { error } = await supabase.from("referrals").insert({ owner_user_id: userId, code });
    if (error) { toast({ title: t("referrals.createFailed"), variant: "destructive" }); return; }
    qc.invalidateQueries({ queryKey: ["referrals", userId] });
  };
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); toast({ title: t("referrals.copied") }); } catch { /* presse-papiers refusé */ }
  };

  return (
    <section aria-labelledby="referrals-title" className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-3">
      <h2 id="referrals-title" className="flex items-center gap-2 font-display text-lg font-semibold">
        <UserPlus className="h-5 w-5 text-primary" />{t("referrals.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("referrals.hint")}</p>
      {link ? (
        <div className="flex items-center gap-2">
          <Input value={link} readOnly className="font-mono text-xs" aria-label={t("referrals.title")} />
          <Button size="sm" variant="outline" onClick={() => copy(link)}><Copy className="h-4 w-4 mr-1" />{t("referrals.copy")}</Button>
        </div>
      ) : (
        <Button size="sm" onClick={createCode}><Plus className="h-4 w-4 mr-1" />{t("referrals.create")}</Button>
      )}
      {referrals.length > 0 && (
        <ul className="divide-y divide-border">
          {referrals.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <p className="font-mono text-sm">{r.code}</p>
                <p className="text-xs text-muted-foreground">{r.used_by_user_id ? t("referrals.signedUp") : t("referrals.pending")}</p>
              </div>
              <Badge variant={r.is_used ? "default" : "secondary"}>
                {r.is_used ? t("referrals.earned", { xp: r.bonus_xp }) : t("referrals.waiting")}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
