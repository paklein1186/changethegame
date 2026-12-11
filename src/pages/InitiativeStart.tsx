import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Building2, Flag, Loader2, Mail, MapPin, Network, Sprout, Target, Trees, X } from "lucide-react";
import logoImg from "@/assets/logo.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useTerritories } from "@/hooks/useSupabaseData";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { matchesSearch } from "@/lib/searchText";
import { cn } from "@/lib/utils";
import {
  findSimilarInitiatives, INITIATIVE_FINISH_PATH, KINDS_BY_DOOR, NAME_MAX, PITCH_MAX, readPendingInitiative,
  savePendingInitiative, type InitiativeDoor, type InitiativeKind, type SimilarInitiative,
} from "@/lib/initiativeStart";

const KIND_ICONS: Record<InitiativeKind, typeof Sprout> = { project: Sprout, mission: Target, network: Network, place: Trees, structure: Building2 };
type Step = "what" | "found" | "account";

/**
 * « Faire connaître mon initiative » et « J'anime une communauté ou un lieu » (décisions de PA du 11/12) : ce que la
 * personne porte d'abord, les fiches qui existent déjà ensuite, le compte en dernier (Google ou e-mail, sans nom).
 * Rien n'est écrit en base avant le compte ; la création se fait sur /initiative/creer.
 */
export default function InitiativeStart() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { session, signUp } = useAuth();
  const [params] = useSearchParams();
  const door: InitiativeDoor = params.get("pour") === "communaute" ? "community" : "initiative";
  useDocumentTitle(t(`initiativeStart.${door}.pageTitle`));
  const kinds = KINDS_BY_DOOR[door];

  const saved = useMemo(() => readPendingInitiative(), []);
  const [step, setStep] = useState<Step>("what");
  const [kind, setKind] = useState<InitiativeKind | null>(saved && kinds.includes(saved.kind) ? saved.kind : null);
  const [name, setName] = useState(saved?.name ?? "");
  const [pitch, setPitch] = useState(saved?.pitch ?? "");
  const [territory, setTerritory] = useState<{ id: string; name: string } | null>(
    saved?.territoryId ? { id: saved.territoryId, name: saved.territoryName ?? "" } : null,
  );
  const [territorySearch, setTerritorySearch] = useState("");
  const { data: territories = [] } = useTerritories();
  const territoryMatches = useMemo(() => {
    const q = territorySearch.trim();
    return q ? territories.filter((tr) => matchesSearch(tr.name, q)).slice(0, 6) : [];
  }, [territories, territorySearch]);

  const [similar, setSimilar] = useState<SimilarInitiative[]>([]);
  const [searching, setSearching] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const keep = (claimGuildId: string | null = null) => {
    if (!kind) return;
    savePendingInitiative({
      kind, name: name.trim(), pitch: pitch.trim(), territoryId: territory?.id ?? null, territoryName: territory?.name ?? null,
      claimGuildId, created: null,
    });
  };

  /** Le compte existe déjà : on crée tout de suite. Sinon, l'étape du compte. */
  const goOn = (claimGuildId: string | null = null) => {
    keep(claimGuildId);
    if (session) navigate(INITIATIVE_FINISH_PATH);
    else setStep("account");
  };

  const submitWhat = async () => {
    if (!kind || !name.trim()) return;
    setSearching(true);
    const found = await findSimilarInitiatives(supabase, name).catch((): SimilarInitiative[] => []);
    setSearching(false);
    setSimilar(found);
    if (found.length) { keep(); setStep("found"); } else goOn();
  };

  const google = async () => {
    const { error } = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (error) toast({ title: t("auth.googleSignUpFailed"), description: String(error), variant: "destructive" });
  };

  const magicLink = async () => {
    const address = email.trim();
    if (!address) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) {
      toast({ title: /rate|security purposes|seconds/i.test(error.message) ? t("auth.magicLink.tooSoon") : t("auth.signupFailed"), variant: "destructive" });
      return;
    }
    setSentTo(address);
  };

  const withPassword = async () => {
    const address = email.trim();
    if (!address || password.length < 6) {
      toast({ title: t("auth.passwordMinLength"), variant: "destructive" });
      return;
    }
    setBusy(true);
    // Le nom vient juste après la création de l'initiative (décision de PA du 11/12).
    const { error } = await signUp(address, password, "", "GAMECHANGER");
    setBusy(false);
    if (error) { toast({ title: t("auth.signupFailed"), description: error, variant: "destructive" }); return; }
    setSentTo(address);
  };

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-xl">
        <Link to="/home" className="inline-flex items-center gap-2 font-display text-lg font-bold">
          <img src={logoImg} alt="" className="h-6 w-6" /> changethegame
        </Link>

        {step === "what" && (
          <section className="mt-8 space-y-6" aria-labelledby="initiative-what">
            <div>
              <h1 id="initiative-what" className="font-display text-2xl font-bold text-balance">{t(`initiativeStart.${door}.title`)}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("initiativeStart.whatHint")}</p>
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">{t("initiativeStart.kindLabel")}</legend>
              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
                {kinds.map((k) => {
                  const Icon = KIND_ICONS[k];
                  const on = kind === k;
                  return (
                    <button
                      key={k} type="button" role="radio" aria-checked={on} onClick={() => setKind(k)}
                      className={cn("rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        on ? "border-primary bg-primary/10" : "border-border hover:border-primary/40")}
                    >
                      <Icon className={cn("h-5 w-5", on ? "text-primary" : "text-muted-foreground")} />
                      <span className="mt-2 block text-sm font-medium">{t(`initiativeStart.kinds.${k}.label`)}</span>
                      <span className="block text-xs text-muted-foreground">{t(`initiativeStart.kinds.${k}.desc`)}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-2">
              <Label htmlFor="initiative-name">{t("initiativeStart.nameLabel")}</Label>
              <Input id="initiative-name" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)}
                placeholder={t(`initiativeStart.namePlaceholder.${kind ?? kinds[0]}`)} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="initiative-pitch">{t("initiativeStart.pitchLabel")}</Label>
              <Textarea id="initiative-pitch" value={pitch} maxLength={PITCH_MAX} onChange={(e) => setPitch(e.target.value)}
                className="min-h-[72px] resize-none" placeholder={t("initiativeStart.pitchPlaceholder")} />
              <p className="text-xs text-muted-foreground">{t("initiativeStart.pitchHint")}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="initiative-territory">{t("initiativeStart.territoryLabel")}</Label>
              {territory ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-sm">
                  <MapPin className="h-3.5 w-3.5 text-primary" />{territory.name}
                  <button type="button" onClick={() => setTerritory(null)} aria-label={t("initiativeStart.removeTerritory")}><X className="h-3.5 w-3.5" /></button>
                </span>
              ) : (
                <>
                  <Input id="initiative-territory" value={territorySearch} onChange={(e) => setTerritorySearch(e.target.value)}
                    placeholder={t("initiativeStart.territoryPlaceholder")} autoComplete="off" />
                  {territoryMatches.length > 0 && (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {territoryMatches.map((tr) => (
                        <li key={tr.id}>
                          <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted/50"
                            onClick={() => { setTerritory({ id: tr.id, name: tr.name }); setTerritorySearch(""); }}>
                            {tr.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <Link to={door === "community" ? "/home/territoire" : "/home/initiative"} className="text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="mr-1 inline h-3.5 w-3.5" />{t("initiativeStart.back")}
              </Link>
              <Button onClick={submitWhat} disabled={!kind || !name.trim() || searching}>
                {searching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t("initiativeStart.continue")}<ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </div>
          </section>
        )}

        {step === "found" && (
          <section className="mt-8 space-y-5" aria-labelledby="initiative-found">
            <div>
              <h1 id="initiative-found" className="font-display text-2xl font-bold text-balance">{t("initiativeStart.found.title", { name: name.trim() })}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("initiativeStart.found.hint")}</p>
            </div>
            <ul className="space-y-2">
              {similar.map((s) => (
                <li key={`${s.entity}-${s.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{s.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.claimable ? t("initiativeStart.found.claimable") : t(`initiativeStart.found.${s.entity}`)}
                    </p>
                  </div>
                  {s.claimable ? (
                    <Button size="sm" onClick={() => goOn(s.id)}><Flag className="mr-1.5 h-3.5 w-3.5" />{t("initiativeStart.found.claim")}</Button>
                  ) : (
                    <Button size="sm" variant="outline" asChild>
                      <Link to={s.entity === "guild" ? `/guilds/${s.id}` : `/quests/${s.id}`}>{t("initiativeStart.found.open")}</Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => setStep("what")}><ArrowLeft className="mr-1 h-4 w-4" />{t("initiativeStart.back")}</Button>
              <Button onClick={() => goOn()}>{t("initiativeStart.found.mineIsNew")}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>
            </div>
          </section>
        )}

        {step === "account" && (
          <section className="mt-8 space-y-5" aria-labelledby="initiative-account">
            {sentTo ? (
              <div className="rounded-2xl border border-border bg-card p-6 text-center">
                <Mail className="mx-auto h-8 w-8 text-primary" />
                <h1 id="initiative-account" className="mt-3 font-display text-xl font-bold">{t("initiativeStart.account.sentTitle")}</h1>
                <p className="mt-2 text-sm text-muted-foreground">{t("initiativeStart.account.sentHint", { email: sentTo, name: name.trim() })}</p>
              </div>
            ) : (
              <>
                <div>
                  <h1 id="initiative-account" className="font-display text-2xl font-bold text-balance">{t("initiativeStart.account.title", { name: name.trim() })}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">{t("initiativeStart.account.hint")}</p>
                </div>
                <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
                  <Button type="button" variant="outline" className="w-full" onClick={google}>{t("auth.continueWithGoogle")}</Button>
                  <div className="flex items-center gap-3"><Separator className="flex-1" /><span className="text-xs text-muted-foreground">{t("common.or")}</span><Separator className="flex-1" /></div>
                  <div className="space-y-2">
                    <Label htmlFor="initiative-email">{t("auth.email")}</Label>
                    <Input id="initiative-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("uiSignup.youExampleCom")} />
                  </div>
                  <Button className="w-full" onClick={magicLink} disabled={busy || !email.trim()}>
                    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}{t("initiativeStart.account.magicLink")}
                  </Button>
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground">{t("initiativeStart.account.withPassword")}</summary>
                    <div className="mt-3 space-y-2">
                      <Label htmlFor="initiative-password">{t("auth.password")}</Label>
                      <Input id="initiative-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("auth.minChars", { n: 6 })} />
                      <Button variant="secondary" className="w-full" onClick={withPassword} disabled={busy || !email.trim()}>{t("auth.createAccount")}</Button>
                    </div>
                  </details>
                </div>
                <p className="text-center text-sm text-muted-foreground">
                  {t("auth.alreadyHaveAccount")}{" "}
                  <Link to={`/login?redirect=${encodeURIComponent(INITIATIVE_FINISH_PATH)}`} className="font-medium text-primary hover:underline">{t("nav.login")}</Link>
                </p>
                <Button variant="ghost" onClick={() => setStep("what")}><ArrowLeft className="mr-1 h-4 w-4" />{t("initiativeStart.back")}</Button>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
