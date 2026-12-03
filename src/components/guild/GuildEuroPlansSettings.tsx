import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Save, Euro } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { GuildPlanConversion } from "@/components/guild/GuildPlanConversion";
import { useToast } from "@/hooks/use-toast";
import { MAX_PLACES, PACK_TYPES, packHasPlaces, type PackType } from "@/lib/membershipPacks";

/**
 * Réglage « Cotisation en euros (Stripe) » d'une guilde : activation, compte Stripe,
 * et formules par profil. Les montants sont saisis en euros et stockés en centimes.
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
  sort_order: number;
  description: string;
  benefits: string; // une ligne par avantage
  packType: PackType | "";
  included: string; // places comprises dans le montant de base
  seatPlan: string; // formule reçue par chaque place transmise
  invoice: boolean; // peut être payée sur facture et par virement
  replacedBy: string; // pack qui remplace cette formule retirée
  isNew?: boolean;
}

const toEuros = (cents: number | null | undefined) => (cents ? String(cents / 100) : "0");
const toCents = (value: string) => {
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};
const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);

/**
 * Packs du modèle « adhésion unique », ajoutés d'un clic. Les montants ne sont qu'un point de départ :
 * la guilde les change avant d'enregistrer, et le paiement n'utilise que ce qui est enregistré.
 */
const PACK_MODEL: { type: PackType; base: string; perPerson: string; seat: string }[] = [
  { type: "adherent", base: "100", perPerson: "0", seat: "" },
  { type: "lieu", base: "100", perPerson: "0", seat: "" },
  { type: "organisation", base: "100", perPerson: "100", seat: "adherent" },
  { type: "reseau", base: "100", perPerson: "100", seat: "lieu" },
  { type: "acteur_public", base: "300", perPerson: "100", seat: "adherent" },
  { type: "acteur_prive", base: "300", perPerson: "100", seat: "adherent" },
];

/** Pack proposé pour les formules de l'ancien modèle « réseau de tiers-lieux » ; l'admin peut en choisir un autre. */
const OLD_MODEL: Record<string, PackType> = {
  citoyen: "adherent", citoyen_mensuel: "adherent", accompagnant_freelance: "adherent",
  accompagnant_organisation: "organisation", partenaire_allie: "organisation", partenaire_beneficiaire: "reseau",
  lieu_moins_20: "lieu", lieu_20_et_plus: "lieu",
};

export function GuildEuroPlansSettings({ guild, guildId }: { guild: any; guildId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [enabled, setEnabled] = useState<boolean>(Boolean(guild?.euro_membership_enabled));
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
        sort_order: p.sort_order,
        description: p.description ?? "",
        benefits: (p.benefits ?? []).join("\n"),
        packType: p.pack_type ?? "",
        included: String(p.included_places ?? 1),
        seatPlan: p.extra_person_plan_code ?? "",
        replacedBy: p.replaced_by_plan_code ?? "",
        invoice: !!p.invoice_allowed,
      })),
    );
  }, [plans]);

  const update = (i: number, patch: Partial<PlanRow>) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  const nextOrder = (r: PlanRow[]) => Math.max(0, ...r.map((x) => x.sort_order)) + 10;

  const addRow = () =>
    setRows((r) => [
      ...r,
      { code: "", label: "", billing_interval: "year", base: "0", perPerson: "0", perSmallPlace: "0", perLargePlace: "0", active: true, sort_order: nextOrder(r), description: "", benefits: "", packType: "", included: "1", seatPlan: "", replacedBy: "", invoice: false, isNew: true },
    ]);

  // Ajoute les packs que la guilde n'a pas encore ; ne touche pas aux formules existantes.
  const addPacks = () =>
    setRows((r) => [
      ...r,
      ...PACK_MODEL.filter((m) => !r.some((x) => x.code === m.type || x.packType === m.type)).map((m, i): PlanRow => ({
        code: m.type,
        label: t(`membershipPacks.types.${m.type}.name`),
        description: t(`membershipPacks.types.${m.type}.hint`),
        billing_interval: "year", base: m.base, perPerson: m.perPerson, perSmallPlace: "0", perLargePlace: "0",
        active: true, sort_order: nextOrder(r) + i * 10, benefits: "", packType: m.type, included: "1", seatPlan: m.seat, replacedBy: "",
        invoice: packHasPlaces(m.type), isNew: true,
      })),
    ]);
  const hasOldPlans = rows.some((x) => x.packType) && rows.some((x) => !x.packType && x.active);
  const retireOldPlans = () =>
    setRows((r) => r.map((x) => (x.packType ? x : {
      ...x, active: false, replacedBy: x.replacedBy || (r.find((y) => y.packType && y.packType === OLD_MODEL[x.code])?.code ?? ""),
    })));
  // La conversion lit ce qui est enregistré, pas ce qui est affiché : on l'ouvre seulement quand les deux concordent.
  const savedReplacement = (code: string) => (plans ?? []).find((p: any) => p.code === code)?.replaced_by_plan_code ?? "";
  const convertible = rows.filter((x) => !x.packType && !x.active && x.replacedBy);
  const conversionUnsaved = convertible.some((x) => savedReplacement(x.code) !== x.replacedBy || (plans ?? []).find((p: any) => p.code === x.code)?.active);

  // Une place transmise donne une adhésion simple : jamais un autre pack à places.
  const seatOptions = (row: PlanRow) => rows.filter((x) => x !== row && x.code && x.label.trim() && !(x.packType && packHasPlaces(x.packType)));

  const save = async () => {
    if (!/^[A-Z0-9_]{1,40}$/.test(accountRef)) {
      toast({ title: "Référence du compte Stripe invalide", description: "Majuscules, chiffres et _ uniquement (ex. GUILD).", variant: "destructive" });
      return;
    }
    const payload = [];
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
      const multi = row.packType !== "" && packHasPlaces(row.packType);
      const included = multi ? Number(row.included) : 1;
      if (!Number.isInteger(included) || included < 1 || included > MAX_PLACES) {
        toast({ title: t("membershipPacks.settings.includedInvalid", { name: row.label }), variant: "destructive" });
        return;
      }
      if (multi && !seatOptions(row).some((x) => x.code === row.seatPlan)) {
        toast({ title: t("membershipPacks.settings.seatMissing", { name: row.label }), description: t("membershipPacks.settings.seatMissingHint"), variant: "destructive" });
        return;
      }
      payload.push({
        guild_id: guildId,
        code,
        label: row.label.trim(),
        billing_interval: row.billing_interval,
        base_amount_cents: cents[0],
        per_extra_person_cents: row.packType && !multi ? 0 : cents[1],
        per_small_place_cents: row.packType ? 0 : cents[2],
        per_large_place_cents: row.packType ? 0 : cents[3],
        pack_type: row.packType || null,
        included_places: included,
        invoice_allowed: row.invoice,
        replaced_by_plan_code: row.packType || row.active ? null : row.replacedBy || null,
        // Une formule classique garde la formule de ses personnes supplémentaires, réglée hors de cet écran.
        extra_person_plan_code: row.packType && !multi ? null : row.seatPlan || null,
        active: row.active,
        sort_order: row.sort_order,
        description: row.description.trim() || null,
        benefits: row.benefits.split("\n").map((b) => b.trim()).filter(Boolean),
      });
    }
    if (enabled && !payload.some((p) => p.active && p.base_amount_cents + p.per_extra_person_cents + p.per_small_place_cents + p.per_large_place_cents > 0)) {
      toast({ title: "Ajoutez au moins une formule active avec un montant", variant: "destructive" });
      return;
    }

    setSaving(true);
    const { error: gErr } = await supabase
      .from("guilds")
      .update({ euro_membership_enabled: enabled, stripe_account_ref: accountRef } as any)
      .eq("id", guildId);
    let pErr = null;
    if (!gErr && payload.length) {
      const r = await supabase.from("guild_membership_plans" as any).upsert(payload as any, { onConflict: "guild_id,code" });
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

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 mt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><Euro className="h-4 w-4" /> {t("uiGuildEuroPlansSettings.cotisationEnEurosStripe")}</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Les membres paient en euros sur le compte Stripe de la guilde, avec une formule par profil.
            Une fois activée, elle remplace la cotisation en Coins sur la page de la guilde.
            Rejoindre la guilde sans cotiser donne le statut d'observateur.
          </p>
        </div>
        <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Activer la cotisation en euros" />
      </div>

      <div className="space-y-1 max-w-xs">
        <Label htmlFor="stripe-ref" className="text-xs">Référence du compte Stripe</Label>
        <Input id="stripe-ref" value={accountRef} onChange={(e) => setAccountRef(e.target.value.toUpperCase())} />
        <p className="text-[11px] text-muted-foreground">Correspond aux secrets serveur STRIPE_SECRET_KEY_{accountRef || "…"} et STRIPE_WEBHOOK_SECRET_{accountRef || "…"}.</p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-sm font-medium">{t("uiGuildEuroPlansSettings.formules")}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={addPacks}>{t("membershipPacks.settings.addPacks")}</Button>
            <Button variant="outline" size="sm" onClick={addRow}><Plus className="h-3.5 w-3.5 mr-1" /> Ajouter une formule</Button>
          </div>
        </div>

        {hasOldPlans && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t("membershipPacks.settings.retireHint")}</p>
            <Button variant="outline" size="sm" onClick={retireOldPlans}>{t("membershipPacks.settings.retire")}</Button>
          </div>
        )}

        {convertible.length > 0 && (
          <GuildPlanConversion guildId={guildId} disabled={conversionUnsaved} labels={Object.fromEntries(rows.map((x) => [x.code, x.label]))} />
        )}

        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune formule pour l'instant.</p>
        ) : (
          rows.map((row, i) => (
            <div key={row.id ?? `new-${i}`} className="rounded-lg border border-border p-3 space-y-3">
              <div className="flex gap-3 items-end flex-wrap">
                <div className="space-y-1 flex-1 min-w-[180px]">
                  <Label htmlFor={`label-${i}`} className="text-[11px] text-muted-foreground">Nom de la formule</Label>
                  <Input id={`label-${i}`} value={row.label} onChange={(e) => update(i, { label: e.target.value, ...(row.isNew && !row.packType ? { code: slug(e.target.value) } : {}) })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`interval-${i}`} className="text-[11px] text-muted-foreground">Périodicité</Label>
                  <select
                    id={`interval-${i}`}
                    className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={row.billing_interval}
                    onChange={(e) => update(i, { billing_interval: e.target.value as "month" | "year" })}
                  >
                    <option value="year">{t("uiGuildEuroPlansSettings.parAn")}</option>
                    <option value="month">Par mois</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-sm pb-2">
                  <Switch checked={row.active} onCheckedChange={(v) => update(i, { active: v })} /> Proposée
                </label>
                <label className="flex items-center gap-2 text-sm pb-2">
                  <Switch checked={row.invoice} onCheckedChange={(v) => update(i, { invoice: v })} /> {t("invoiceOrders.allowed")}
                </label>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label htmlFor={`pack-${i}`} className="text-[11px] text-muted-foreground">{t("membershipPacks.settings.type")}</Label>
                  <select
                    id={`pack-${i}`}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={row.packType}
                    onChange={(e) => update(i, { packType: e.target.value as PlanRow["packType"] })}
                  >
                    <option value="">{t("membershipPacks.settings.classic")}</option>
                    {PACK_TYPES.map((p) => <option key={p} value={p}>{t(`membershipPacks.types.${p}.name`)}</option>)}
                  </select>
                </div>
                {money(i, "base", "Montant de base (€)")}
                {!row.packType && (
                  <>
                    {money(i, "perPerson", "Par personne en plus (€)")}
                    {money(i, "perSmallPlace", "Par lieu < 20 usagers (€)")}
                    {money(i, "perLargePlace", "Par lieu ≥ 20 usagers (€)")}
                  </>
                )}
                {row.packType && packHasPlaces(row.packType) && (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor={`included-${i}`} className="text-[11px] text-muted-foreground">{t("membershipPacks.settings.included")}</Label>
                      <Input id={`included-${i}`} type="number" min={1} max={MAX_PLACES} value={row.included} onChange={(e) => update(i, { included: e.target.value })} />
                    </div>
                    {money(i, "perPerson", t("membershipPacks.settings.extraPlace"))}
                    <div className="col-span-2 space-y-1">
                      <Label htmlFor={`seat-${i}`} className="text-[11px] text-muted-foreground">{t("membershipPacks.settings.seatPlan")}</Label>
                      <select
                        id={`seat-${i}`}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={row.seatPlan}
                        onChange={(e) => update(i, { seatPlan: e.target.value })}
                      >
                        <option value="">{t("uiGuildEuroMembershipCard.choisir")}</option>
                        {seatOptions(row).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
                      </select>
                    </div>
                  </>
                )}
              </div>
              {!row.packType && !row.active && rows.some((x) => x.packType) && (
                <div className="max-w-sm space-y-1">
                  <Label htmlFor={`replaced-${i}`} className="text-[11px] text-muted-foreground">{t("membershipPacks.settings.replacedBy")}</Label>
                  <select
                    id={`replaced-${i}`}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={row.replacedBy}
                    onChange={(e) => update(i, { replacedBy: e.target.value })}
                  >
                    <option value="">{t("membershipPacks.settings.notReplaced")}</option>
                    {rows.filter((x) => x.packType && x.code).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
                  </select>
                </div>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor={`desc-${i}`} className="text-[11px] text-muted-foreground">Pour qui (description)</Label>
                  <Textarea id={`desc-${i}`} rows={3} value={row.description} onChange={(e) => update(i, { description: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`benef-${i}`} className="text-[11px] text-muted-foreground">Avantages et accès (un par ligne)</Label>
                  <Textarea id={`benef-${i}`} rows={3} value={row.benefits} onChange={(e) => update(i, { benefits: e.target.value })} />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">{t("uiGuildEuroPlansSettings.identifiant")} {row.code || slug(row.label) || "—"} (stable, ne change plus après l'enregistrement)</p>
            </div>
          ))
        )}
      </div>

      <Button onClick={save} disabled={saving} className="w-full">
        {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
        Enregistrer la cotisation en euros
      </Button>
    </section>
  );
}
