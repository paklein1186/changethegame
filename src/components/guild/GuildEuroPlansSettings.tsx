import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Save, Euro, Archive, Undo2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ADHESION_MODEL, NEW_PLAN_BADGES, showsLegacyAmounts, splitPlans } from "@/lib/euroPlans";

/**
 * Réglage « Cotisation en euros (Stripe) » d'une guilde : compte Stripe et formules, ajoutées ou retirées une à une. Les montants sont saisis en euros et stockés en centimes.
 * Les secrets Stripe ne sont jamais saisis ici : seule la référence du compte l'est
 * (STRIPE_SECRET_KEY_<ref> côté serveur).
 */

interface PlanRow {
  id?: string;
  code: string;
  label: string;
  billing_interval: "month" | "year";
  base: string;
  perPerson: string;
  perSmallPlace: string;
  perLargePlace: string;
  active: boolean;
  /** Prix par siège : « base » est le prix d'un siège, les autres montants ne servent pas. */
  perSeat?: boolean;
  /** Payable par virement, sur facture de la guilde. Formules par siège seulement. */
  transfer?: boolean;
  sort_order: number;
  description: string;
  benefits: string; // une ligne par avantage
  isNew?: boolean;
}

const toEuros = (cents: number | null | undefined) => (cents ? String(cents / 100) : "0");
const toCents = (value: string) => {
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};
const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);

export function GuildEuroPlansSettings({ guild, guildId }: { guild: any; guildId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  // Activée par le choix de cotisation (GuildDuesModePicker) : cette page règle le compte et les formules.
  const enabled = Boolean(guild?.euro_membership_enabled);
  const [accountRef, setAccountRef] = useState<string>(guild?.stripe_account_ref ?? "GUILD");
  const [rows, setRows] = useState<PlanRow[]>([]);
  const [saving, setSaving] = useState(false);

  const { data: plans, isLoading } = useQuery({
    queryKey: ["guild-membership-plans-admin", guildId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("guild_membership_plans" as any)
        .select("*")
        .eq("guild_id", guildId)
        .order("sort_order");
      if (error) throw error;
      return (data as any[]) ?? [];
    },
  });

  useEffect(() => {
    if (!plans) return;
    setRows(
      plans.map((p: any) => ({
        id: p.id,
        code: p.code,
        label: p.label,
        billing_interval: p.billing_interval,
        base: toEuros(p.base_amount_cents),
        perPerson: toEuros(p.per_extra_person_cents),
        perSmallPlace: toEuros(p.per_small_place_cents),
        perLargePlace: toEuros(p.per_large_place_cents),
        active: p.active,
        perSeat: Boolean(p.per_seat),
        transfer: Boolean(p.transfer_allowed),
        sort_order: p.sort_order,
        description: p.description ?? "",
        benefits: (p.benefits ?? []).join("\n"),
      })),
    );
  }, [plans]);

  const update = (i: number, patch: Partial<PlanRow>) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  // Une nouvelle formule a un seul montant, le prix d'un siège : une personne paie un siège, une structure en paie plusieurs.
  const addRow = () =>
    setRows((r) => [
      ...r,
      { code: "", label: "", billing_interval: "year", base: "", perPerson: "0", perSmallPlace: "0", perLargePlace: "0", active: true, perSeat: true, transfer: false, sort_order: (r.length + 1) * 10, description: "", benefits: "", isNew: true },
    ]);

  const hasAdhesion = rows.some((x) => x.code === ADHESION_MODEL.code);
  const addAdhesion = () =>
    setRows((r) => [...r, { ...ADHESION_MODEL, sort_order: 0, isNew: true }]);

  // Une formule enregistrée n'est jamais supprimée : les abonnements en cours la citent. Elle cesse d'être proposée.
  const retire = (i: number) =>
    rows[i].isNew ? setRows((r) => r.filter((_, j) => j !== i)) : update(i, { active: false });

  const { offered, retired } = splitPlans(rows);

  const save = async () => {
    if (!/^[A-Z0-9_]{1,40}$/.test(accountRef)) {
      toast({ title: "Référence du compte Stripe invalide", description: "Majuscules, chiffres et _ uniquement (ex. GUILD).", variant: "destructive" });
      return;
    }
    const codes = rows.map((row) => row.code || slug(row.label));
    const twice = codes.find((c, i) => c && codes.indexOf(c) !== i);
    if (twice) {
      toast({ title: t("euroPlans.duplicateCode", { code: twice }), variant: "destructive" });
      return;
    }
    type PlanPayload = {
      guild_id: string; code: string; label: string; billing_interval: "month" | "year"; base_amount_cents: number;
      per_seat: boolean; transfer_allowed: boolean; per_extra_person_cents: number; per_small_place_cents: number;
      per_large_place_cents: number; active: boolean; sort_order: number; description: string | null; benefits: string[];
    };
    const payload: PlanPayload[] = [];
    const created: PlanPayload[] = [];
    for (const row of rows) {
      const code = row.code || slug(row.label);
      const cents = [row.base, row.perPerson, row.perSmallPlace, row.perLargePlace].map(toCents);
      if (!row.label.trim() || !code) {
        toast({ title: "Chaque formule doit avoir un nom", variant: "destructive" });
        return;
      }
      if (cents.some((c) => Number.isNaN(c))) {
        toast({ title: `Montant invalide dans « ${row.label} »`, description: "Utilisez des nombres positifs, ex. 60 ou 12,50.", variant: "destructive" });
        return;
      }
      if (row.perSeat && cents[0] <= 0) {
        toast({ title: t("seatPlans.priceMissing", { name: row.label }), variant: "destructive" });
        return;
      }
      (row.isNew ? created : payload).push({
        guild_id: guildId,
        code,
        label: row.label.trim(),
        billing_interval: row.billing_interval,
        base_amount_cents: cents[0],
        per_seat: Boolean(row.perSeat),
        transfer_allowed: Boolean(row.perSeat && row.transfer),
        per_extra_person_cents: row.perSeat ? 0 : cents[1],
        per_small_place_cents: row.perSeat ? 0 : cents[2],
        per_large_place_cents: row.perSeat ? 0 : cents[3],
        active: row.active,
        sort_order: row.sort_order,
        description: row.description.trim() || null,
        benefits: row.benefits.split("\n").map((b) => b.trim()).filter(Boolean),
      });
    }
    const all = [...payload, ...created];
    if (enabled && !all.some((p) => p.active && p.base_amount_cents + p.per_extra_person_cents + p.per_small_place_cents + p.per_large_place_cents > 0)) {
      toast({ title: "Ajoutez au moins une formule active avec un montant", variant: "destructive" });
      return;
    }

    setSaving(true);
    const { error: gErr } = await supabase
      .from("guilds")
      .update({ stripe_account_ref: accountRef } as any)
      .eq("id", guildId);
    let pErr = null;
    // Les formules déjà enregistrées gardent leurs badges ; une formule créée ici donne le badge Adhérent.
    if (!gErr && payload.length) {
      const r = await supabase.from("guild_membership_plans" as any).upsert(payload as any, { onConflict: "guild_id,code" });
      pErr = r.error;
    }
    if (!gErr && !pErr && created.length) {
      const r = await supabase.from("guild_membership_plans" as any)
        .upsert(created.map((p) => ({ ...p, badge_codes: NEW_PLAN_BADGES })) as any, { onConflict: "guild_id,code" });
      pErr = r.error;
    }
    setSaving(false);
    if (gErr || pErr) {
      toast({ title: t("uiGuildEuroPlansSettings.enregistrementImpossible"), description: (gErr ?? pErr)?.message, variant: "destructive" });
      return;
    }
    toast({ title: "Cotisation en euros enregistrée" });
    qc.invalidateQueries({ queryKey: ["guild-membership-plans-admin", guildId] });
    qc.invalidateQueries({ queryKey: ["guild-membership-plans", guildId] });
    qc.invalidateQueries({ queryKey: ["guild", guildId] });
    qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
  };

  const money = (i: number, field: "base" | "perPerson" | "perSmallPlace" | "perLargePlace", label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`${field}-${i}`} className="text-[11px] text-muted-foreground">{label}</Label>
      <Input id={`${field}-${i}`} inputMode="decimal" value={rows[i][field]} onChange={(e) => update(i, { [field]: e.target.value } as any)} />
    </div>
  );

  const planCard = (i: number) => {
    const row = rows[i];
    return (
      <div key={row.id ?? `new-${i}`} className="rounded-lg border border-border p-3 space-y-3">
        <div className="flex gap-3 items-end flex-wrap">
          <div className="space-y-1 flex-1 min-w-[180px]">
            <Label htmlFor={`label-${i}`} className="text-[11px] text-muted-foreground">{t("euroPlans.name")}</Label>
            <Input id={`label-${i}`} value={row.label} onChange={(e) => update(i, { label: e.target.value, ...(row.isNew ? { code: slug(e.target.value) } : {}) })} />
          </div>
          <div className="space-y-1 w-28">
            <Label htmlFor={`base-${i}`} className="text-[11px] text-muted-foreground">{t("euroPlans.amount")}</Label>
            <Input id={`base-${i}`} inputMode="decimal" value={row.base} onChange={(e) => update(i, { base: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`interval-${i}`} className="text-[11px] text-muted-foreground">{t("euroPlans.interval")}</Label>
            <select
              id={`interval-${i}`}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={row.billing_interval}
              onChange={(e) => update(i, { billing_interval: e.target.value as "month" | "year" })}
            >
              <option value="year">{t("uiGuildEuroPlansSettings.parAn")}</option>
              <option value="month">{t("euroPlans.monthly")}</option>
            </select>
          </div>
          <Button variant="ghost" size="sm" className="mb-0.5" onClick={() => retire(i)}>
            {row.isNew
              ? <><Trash2 className="h-3.5 w-3.5 mr-1" /> {t("euroPlans.remove")}</>
              : <><Archive className="h-3.5 w-3.5 mr-1" /> {t("euroPlans.retire")}</>}
          </Button>
        </div>
        <div className="flex gap-4 flex-wrap">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={Boolean(row.perSeat)} onCheckedChange={(v) => update(i, { perSeat: v })} /> {t("euroPlans.seats")}
          </label>
          {row.perSeat && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={Boolean(row.transfer)} onCheckedChange={(v) => update(i, { transfer: v })} /> {t("seatPlans.transfer")}
            </label>
          )}
        </div>
        {row.perSeat && <p className="text-xs text-muted-foreground">{t("seatPlans.help")}</p>}
        {showsLegacyAmounts(row) && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{t("euroPlans.legacyHint")}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {money(i, "perPerson", "Par personne en plus (€)")}
              {money(i, "perSmallPlace", "Par lieu < 20 usagers (€)")}
              {money(i, "perLargePlace", "Par lieu ≥ 20 usagers (€)")}
            </div>
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`desc-${i}`} className="text-[11px] text-muted-foreground">Pour qui (description)</Label>
            <Textarea id={`desc-${i}`} rows={3} value={row.description} onChange={(e) => update(i, { description: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`benef-${i}`} className="text-[11px] text-muted-foreground">Ce que la formule apporte (texte affiché, un par ligne)</Label>
            <Textarea id={`benef-${i}`} rows={3} value={row.benefits} onChange={(e) => update(i, { benefits: e.target.value })} />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">{t("uiGuildEuroPlansSettings.identifiant")} {row.code || slug(row.label) || "—"} (stable, ne change plus après l'enregistrement)</p>
      </div>
    );
  };

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 mt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><Euro className="h-4 w-4" /> {t("uiGuildEuroPlansSettings.cotisationEnEurosStripe")}</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Les membres paient en euros sur le compte Stripe de la guilde, selon les formules proposées ci-dessous.
            Rejoindre la guilde sans cotiser donne le statut d'observateur.
          </p>
        </div>
      </div>

      <div className="space-y-1 max-w-xs">
        <Label htmlFor="stripe-ref" className="text-xs">Référence du compte Stripe</Label>
        <Input id="stripe-ref" value={accountRef} onChange={(e) => setAccountRef(e.target.value.toUpperCase())} />
        <p className="text-[11px] text-muted-foreground">Correspond aux secrets serveur STRIPE_SECRET_KEY_{accountRef || "…"} et STRIPE_WEBHOOK_SECRET_{accountRef || "…"}.</p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-sm font-medium">{t("uiGuildEuroPlansSettings.formules")}</p>
          <div className="flex gap-2 flex-wrap">
            {!hasAdhesion && (
              <Button variant="outline" size="sm" onClick={addAdhesion}>{t("euroPlans.addAdhesion")}</Button>
            )}
            <Button variant="outline" size="sm" onClick={addRow}><Plus className="h-3.5 w-3.5 mr-1" /> {t("euroPlans.add")}</Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("euroPlans.hint")}</p>

        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : offered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("euroPlans.none")}</p>
        ) : (
          offered.map((i) => planCard(i))
        )}

        {retired.length > 0 && (
          <details className="rounded-lg border border-dashed border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">{t("euroPlans.retiredTitle", { count: retired.length })}</summary>
            <p className="mt-2 text-xs text-muted-foreground">{t("euroPlans.retiredHint")}</p>
            <ul className="mt-2 divide-y divide-border">
              {retired.map((i) => (
                <li key={rows[i].id ?? rows[i].code} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    {rows[i].label}
                    <span className="text-muted-foreground"> · {rows[i].base} € {rows[i].billing_interval === "year" ? t("euroPlans.perYear") : t("euroPlans.perMonth")}</span>
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => update(i, { active: true })}>
                    <Undo2 className="h-3.5 w-3.5 mr-1" /> {t("euroPlans.restore")}
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <Button onClick={save} disabled={saving} className="w-full">
        {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
        Enregistrer la cotisation en euros
      </Button>
    </section>
  );
}
