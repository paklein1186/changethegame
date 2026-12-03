import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Loader2, Mail, MailCheck } from "lucide-react";
import logoImg from "@/assets/logo.png";
import { Button } from "@/components/ui/button";
import { PageLanguageSwitcher } from "@/components/PageLanguageSwitcher";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { matchGuildByHost, portalBaseDomain, portalJoinGuildId, readPortal } from "@/lib/portal";

/**
 * /portail — connexion depuis un site sœur (ex. troistiers.space). Sans mot de passe : un lien magique par e-mail,
 * qui crée le compte s'il n'existe pas encore, ou Google. Le nom est demandé juste après, avec la guilde.
 * Une fois connecté, on rouvre la page de consentement OAuth mémorisée. Langue : celle du navigateur.
 */
export default function PortalAuth() {
  const { t } = useTranslation();
  const { session, loading } = useAuth();
  const portal = readPortal();
  const joinGuildId = portalJoinGuildId(portal?.next);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  // Le site sœur, reconnu à son adresse : son nom et son logo accueillent la personne.
  const { data: partner } = useQuery({
    queryKey: ["portal-partner", joinGuildId ?? portal?.host ?? null],
    enabled: !!portal?.host || !!joinGuildId,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      if (joinGuildId) return (await supabase.from("guilds").select("id, name, logo_url, website_url").eq("id", joinGuildId).maybeSingle()).data;
      const { data } = await supabase.from("guilds").select("id, name, logo_url, website_url")
        .ilike("website_url", `%${portalBaseDomain(portal!.host)}%`).eq("is_deleted", false).limit(5);
      return matchGuildByHost(data ?? [], portal!.host);
    },
  });

  // Connecté (ou déjà connecté en arrivant) : retour au consentement, qui enchaîne sur la guilde.
  useEffect(() => {
    if (!loading && session) window.location.replace(portal?.next ?? "/");
  }, [loading, session, portal?.next]);

  if (!portal) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="max-w-md space-y-3 text-center">
          <p className="text-sm text-muted-foreground">{t("portal.expired")}</p>
          <Button asChild variant="outline"><Link to="/login">{t("portal.toLogin")}</Link></Button>
        </div>
      </main>
    );
  }

  const site = partner?.name ?? portal.host ?? t("portal.aPartnerSite");

  const sendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    // Le lien ramène à l'accueil de l'application, qui reprend ce parcours (même dans un autre onglet).
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
    });
    setBusy(false);
    if (err) { setError(/rate|security purposes|seconds/i.test(err.message) ? t("portal.tooSoon") : err.message); return; }
    setSentTo(email.trim());
  };

  const google = async () => {
    setError(null);
    const { error: err } = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (err) setError(String(err));
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <PageLanguageSwitcher />
      <div className="w-full max-w-md space-y-6">
        <header className="text-center space-y-3">
          <div className="flex items-center justify-center gap-3">
            {partner?.logo_url && <img src={partner.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" />}
            {partner?.logo_url && <span className="text-muted-foreground">×</span>}
            <img src={logoImg} alt="changethegame" className="h-8 w-8" />
          </div>
          <h1 className="font-display text-2xl font-bold text-balance">{t(joinGuildId ? "portal.titleJoin" : "portal.title", { site })}</h1>
          <p className="text-sm text-muted-foreground text-balance">{t(joinGuildId ? "portal.oneAccountJoin" : "portal.oneAccount", { site })}</p>
        </header>

        {sentTo ? (
          <section className="rounded-2xl border border-border bg-card p-6 text-center space-y-3" aria-live="polite">
            <MailCheck className="h-8 w-8 text-primary mx-auto" />
            <h2 className="font-semibold">{t("portal.checkEmailTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("portal.checkEmailText", { email: sentTo, site })}</p>
            <Button variant="link" size="sm" onClick={() => setSentTo(null)}>{t("portal.otherEmail")}</Button>
          </section>
        ) : (
          <section className="rounded-2xl border border-border bg-card p-6 space-y-5">
            <form onSubmit={sendLink} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="portal-email">{t("portal.email")}</Label>
                <Input id="portal-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus placeholder={t("portal.emailPlaceholder")} />
              </div>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Mail className="h-4 w-4 mr-2" />}
                {t("portal.sendLink")}
              </Button>
              <p className="text-xs text-muted-foreground text-center">{t("portal.noPassword")}</p>
            </form>
            <div className="flex items-center gap-3">
              <Separator className="flex-1" />
              <span className="text-xs text-muted-foreground">{t("portal.or")}</span>
              <Separator className="flex-1" />
            </div>
            <Button type="button" variant="outline" className="w-full" onClick={google}>
              <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24" aria-hidden><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
              {t("portal.google")}
            </Button>
          </section>
        )}

        <p className="text-center text-xs text-muted-foreground text-balance">{t(joinGuildId ? "portal.nextJoin" : "portal.next", { site })}</p>
      </div>
    </main>
  );
}
