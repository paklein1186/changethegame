import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLanguageSwitcher } from "@/components/PageLanguageSwitcher";
import { supabase } from "@/integrations/supabase/client";
import logoImg from "@/assets/logo.png";
import { PortalWelcome, type PortalGuild } from "@/components/portal/PortalWelcome";
import { joinPath } from "@/lib/joinGuild";
import { clearPortal, isStaleAuthorization, matchGuildByHost, portalBaseDomain, portalHost, portalKnownMember, readPortal, savePortal, withSiteNext } from "@/lib/portal";

type OAuthNamespace = {
  getAuthorizationDetails: (id: string) => Promise<{ data: any; error: any }>;
  approveAuthorization: (id: string, options?: { skipBrowserRedirect?: boolean }) => Promise<{ data: any; error: any }>;
  denyAuthorization: (id: string, options?: { skipBrowserRedirect?: boolean }) => Promise<{ data: any; error: any }>;
};

const oauth = () => (supabase.auth as unknown as { oauth: OAuthNamespace }).oauth;

/** Demande de connexion laissée pour adhérer sur /rejoindre : au retour, on rend la main au site sans redemander. */
const AFTER_JOIN = "ctg_portal_after_join";
const readAfterJoin = () => { try { return sessionStorage.getItem(AFTER_JOIN); } catch { return null; } };
const writeAfterJoin = (id: string | null) => {
  try { if (id) sessionStorage.setItem(AFTER_JOIN, id); else sessionStorage.removeItem(AFTER_JOIN); } catch { /* navigation privée */ }
};

export default function OAuthConsent() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";
  const [details, setDetails] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Guilde du site sœur qui demande la connexion (reconnue à son adresse de retour) : accueil dédié.
  const [portalGuild, setPortalGuild] = useState<PortalGuild | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  // Rendre la main au site sans rien redemander : retour de /rejoindre, ou personne déjà membre de la guilde.
  const [autoApprove, setAutoApprove] = useState<"join" | "member" | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    (async () => {
      if (!authorizationId) {
        setError(t("uiOAuthConsent.missingAuthorization"));
        return;
      }
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        // Pas encore de compte, le plus souvent : page d'accueil des sites sœurs (créer un compte d'abord),
        // qui revient ici une fois connecté. Le site d'origine (referrer) sert à l'accueillir par son nom.
        const next = window.location.pathname + window.location.search;
        const from = portalHost(document.referrer);
        savePortal({ next, host: from && from !== portalHost(window.location.href) ? from : readPortal()?.host ?? null });
        window.location.href = "/portail";
        return;
      }
      setUserId(sess.session.user.id);
      const { data, error: err } = await oauth().getAuthorizationDetails(authorizationId);
      if (!active) return;
      if (err) {
        setError(isStaleAuthorization(err.message) ? t("uiOAuthConsent.staleAuthorization") : err.message);
        return;
      }
      const immediate = data?.redirect_url ?? data?.redirect_to;
      if (immediate && !data?.client) {
        window.location.href = immediate;
        return;
      }
      // Site sœur : la guilde dont le site web est celui de l'adresse de retour enregistrée par l'application.
      const host = portalHost(data?.redirect_uri) ?? portalHost(data?.client?.uri);
      if (host) {
        const { data: guilds } = await supabase.from("guilds")
          .select("id, name, logo_url, website_url, join_policy, euro_membership_enabled, application_questions")
          .ilike("website_url", `%${portalBaseDomain(host)}%`).eq("is_deleted", false).limit(5);
        const guild = matchGuildByHost((guilds ?? []) as any[], host);
        if (guild) {
          // Le site à relancer si la demande expire (le referrer manque quand la personne était déjà connectée).
          savePortal({ next: window.location.pathname + window.location.search, host });
          // Déjà membre ou adhérente, nom donné : l'accueil (nom, « devenir membre ») ne lui apprend rien.
          // Sans ce raccourci, une demande expirée pendant le paiement faisait tout rejouer au retour du site.
          const uid = sess.session.user.id;
          const [{ data: level }, { data: profile }] = await Promise.all([
            (supabase as any).rpc("guild_member_level", { _guild_id: guild.id, _user_id: uid }),
            supabase.from("profiles").select("name").eq("user_id", uid).maybeSingle(),
          ]);
          if (!active) return;
          setPortalGuild(guild as PortalGuild);
          if (portalKnownMember(level, profile?.name)) setAutoApprove("member");
        }
      }
      if (!active) return;
      setDetails(data);
      if (readAfterJoin() === authorizationId) setAutoApprove("join");
    })();
    return () => {
      active = false;
    };
  }, [authorizationId]);

  // Retour de /rejoindre (adhésion payée, ou abandonnée) ou personne déjà membre : on rend la main au site.
  useEffect(() => {
    if (!autoApprove || !details) return;
    writeAfterJoin(null);
    void decide(true);
  }, [autoApprove, details]); // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(approve: boolean, sitePath: string | null = null) {
    setBusy(true);
    // Sans skipBrowserRedirect, le client Supabase part tout de suite vers le site, avant qu'on ajoute la suite choisie
    // (ctg_suite, ex. payer la formule) : la personne arrivait dans son espace sans passer par le paiement.
    const { data, error: err } = approve
      ? await oauth().approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await oauth().denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (err) {
      setBusy(false);
      setError(err.message);
      return;
    }
    const target = data?.redirect_url ?? data?.redirect_to;
    if (!target) {
      setBusy(false);
      setError(t("uiOAuthConsent.noRedirect"));
      return;
    }
    clearPortal();
    window.location.href = approve ? withSiteNext(target, sitePath) : target;
  }

  const clientName = details?.client?.name ?? t("uiOAuthConsent.thisApplication");
  const portalReturn = readPortal()?.host ?? null;

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <PageLanguageSwitcher />
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 space-y-6">
        <div className="flex items-center gap-2 font-display text-xl font-bold">
          <img src={logoImg} alt="changethegame" className="h-7 w-7" /> changethegame
        </div>

        {error ? (
          <div className="space-y-3">
            <h1 className="text-lg font-semibold">{t("uiOAuthConsent.authorizationUnavailable")}</h1>
            <p className="text-sm text-muted-foreground">{error}</p>
            {/* Demande expirée (ex. compte confirmé tard par e-mail) : repartir du site sœur relance la connexion. */}
            {portalReturn && (
              <Button asChild className="w-full"><a href={`https://${portalReturn}`} onClick={() => clearPortal()}>{t("uiOAuthConsent.backToSite", { site: portalReturn })}</a></Button>
            )}
          </div>
        ) : !details || autoApprove ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            {autoApprove === "member" && portalGuild
              ? t("uiOAuthConsent.alreadyMember", { guild: portalGuild.name, site: clientName })
              : t("uiOAuthConsent.loadingAuthorizationRequest")}
          </div>
        ) : portalGuild && userId ? (
          <PortalWelcome
            guild={portalGuild}
            site={clientName}
            clientName={clientName}
            userId={userId}
            onDone={(sitePath) => decide(true, sitePath)}
            onJoin={() => {
              writeAfterJoin(authorizationId);
              navigate(joinPath(portalGuild.id, { retour: window.location.pathname + window.location.search }));
            }}
          />
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="text-lg font-semibold flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                {t("uiOAuthConsent.connect")} {clientName}
              </h1>
              <p className="text-sm text-muted-foreground">
                {clientName} {t("uiOAuthConsent.isAskingToUseChangethegameAs")}
              </p>
            </div>
            <div className="flex gap-3">
              <Button className="flex-1" disabled={busy} onClick={() => decide(true)}>
                {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} {t("uiOAuthConsent.approve")}
              </Button>
              <Button variant="outline" className="flex-1" disabled={busy} onClick={() => decide(false)}>
                {t("uiOAuthConsent.deny")}
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
