import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Copy, HeartHandshake, Loader2, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { newSolidarityCode, normalizeSolidarityCode, solidarityCodeState } from "@/lib/solidarityCodes";

interface CodeRow { id: string; code: string; note: string | null; amount_off_cents: number; on_renewals: boolean; max_uses: number | null; expires_at: string | null; active: boolean; created_at: string; uses: { user_id: string; status: string; used_at: string | null }[] }

const emptyForm = () => ({ code: newSolidarityCode(), amount: "", maxUses: "1", expires: "", note: "", onRenewals: false });

/** Codes solidaires de la guilde : création, suivi des utilisations, suspension. Réservé aux admins (règles de la base). */
export function GuildSolidarityCodes({ guildId }: { guildId: string }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const locale = i18n.language || "fr";
  const [form, setForm] = useState<ReturnType<typeof emptyForm> | null>(null);
  const [busy, setBusy] = useState(false);
  const db = supabase as any; // tables ajoutées à l'étape 3, absentes des types générés

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["guild-solidarity-codes", guildId],
    queryFn: async () => {
      const { data: codes, error } = await db.from("guild_solidarity_codes")
        .select("*, uses:guild_solidarity_code_uses(user_id, status, used_at)").eq("guild_id", guildId).order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (codes ?? []) as CodeRow[];
      const ids = [...new Set(rows.flatMap((c) => c.uses.filter((u) => u.status === "used").map((u) => u.user_id)))];
      const people = ids.length ? (await supabase.from("profiles").select("user_id, name").in("user_id", ids)).data ?? [] : [];
      return { rows, names: new Map(people.map((p) => [p.user_id, p.name] as const)) };
    },
  });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const code = normalizeSolidarityCode(form.code);
    const cents = Math.round(Number(form.amount.replace(",", ".")) * 100);
    if (!/^[A-Z0-9]{8,24}$/.test(code)) { toast({ title: t("solidarityCodes.badCode"), variant: "destructive" }); return; }
    if (!Number.isFinite(cents) || cents < 1) { toast({ title: t("solidarityCodes.badAmount"), variant: "destructive" }); return; }
    setBusy(true);
    const { error } = await db.from("guild_solidarity_codes").insert({
      guild_id: guildId, code, amount_off_cents: cents, on_renewals: form.onRenewals, note: form.note.trim() || null,
      max_uses: form.maxUses.trim() ? Number(form.maxUses) : null,
      // Valable jusqu'à la fin du jour choisi.
      expires_at: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null,
    });
    setBusy(false);
    if (error) {
      toast({ title: error.code === "23505" ? t("solidarityCodes.duplicate") : t("solidarityCodes.createFailed"), description: error.code === "23505" ? undefined : error.message, variant: "destructive" });
      return;
    }
    setForm(null);
    refetch();
  };

  const setActive = async (id: string, active: boolean) => {
    const { error } = await db.from("guild_solidarity_codes").update({ active }).eq("id", id);
    if (error) toast({ title: t("solidarityCodes.updateFailed"), description: error.message, variant: "destructive" });
    refetch();
  };
  const copy = async (code: string) => {
    await navigator.clipboard.writeText(code).then(() => toast({ title: t("solidarityCodes.copied") }), (): void => undefined);
  };
  const set = (patch: Partial<ReturnType<typeof emptyForm>>) => setForm((f) => (f ? { ...f, ...patch } : f));

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-semibold"><HeartHandshake className="h-4 w-4" /> {t("solidarityCodes.title")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("solidarityCodes.hint")}</p>
        </div>
        {!form && <Button size="sm" variant="outline" onClick={() => setForm(emptyForm())}><Plus className="mr-1 h-3.5 w-3.5" />{t("solidarityCodes.new")}</Button>}
      </div>

      {form && (
        <form onSubmit={create} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="sol-code" className="text-xs">{t("solidarityCodes.code")}</Label>
            <Input id="sol-code" value={form.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} maxLength={30} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sol-amount" className="text-xs">{t("solidarityCodes.amount")}</Label>
            <Input id="sol-amount" inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sol-uses" className="text-xs">{t("solidarityCodes.maxUses")}</Label>
            <Input id="sol-uses" type="number" min={1} max={10000} value={form.maxUses} onChange={(e) => set({ maxUses: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sol-expires" className="text-xs">{t("solidarityCodes.expires")}</Label>
            <Input id="sol-expires" type="date" value={form.expires} onChange={(e) => set({ expires: e.target.value })} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sol-note" className="text-xs">{t("solidarityCodes.note")}</Label>
            <Input id="sol-note" value={form.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} />
          </div>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <Switch checked={form.onRenewals} onCheckedChange={(v) => set({ onRenewals: v })} />
            <span>{t("solidarityCodes.onRenewals")}<span className="block text-xs text-muted-foreground">{t("solidarityCodes.onRenewalsHint")}</span></span>
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t("solidarityCodes.create")}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setForm(null)}>{t("solidarityCodes.cancel")}</Button>
          </div>
        </form>
      )}

      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : !data?.rows.length ? (
        !form && <p className="text-sm text-muted-foreground">{t("solidarityCodes.empty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {data.rows.map((c) => {
            const used = c.uses.filter((u) => u.status === "used");
            const state = solidarityCodeState(c, used.length);
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <code className="font-semibold">{c.code}</code>
                    <button type="button" aria-label={t("solidarityCodes.copy")} onClick={() => copy(c.code)} className="text-muted-foreground hover:text-foreground"><Copy className="h-3.5 w-3.5" /></button>
                    <Badge variant={state === "active" ? "default" : "outline"}>{t(`solidarityCodes.states.${state}`)}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("solidarityCodes.off", { amount: (c.amount_off_cents / 100).toLocaleString(locale, { style: "currency", currency: "EUR" }) })}
                    {" · "}{t(c.on_renewals ? "solidarityCodes.everyYear" : "solidarityCodes.firstYear")}
                    {" · "}{c.max_uses ? t("solidarityCodes.usesOf", { used: used.length, max: c.max_uses }) : t("solidarityCodes.uses", { used: used.length })}
                    {c.expires_at && ` · ${t("solidarityCodes.until", { date: new Date(c.expires_at).toLocaleDateString(locale) })}`}
                  </p>
                  {c.note && <p className="text-xs text-muted-foreground">{c.note}</p>}
                  {used.length > 0 && <p className="text-xs text-muted-foreground">{t("solidarityCodes.usedBy", { names: used.map((u) => data.names.get(u.user_id) ?? "—").join(", ") })}</p>}
                </div>
                <Switch checked={c.active} onCheckedChange={(v) => setActive(c.id, v)} aria-label={t("solidarityCodes.toggle", { code: c.code })} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
