import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { Navigate } from "react-router-dom";
import HomeFeed from "./HomeFeed";
import { readPortal } from "@/lib/portal";
import { pendingStartPath } from "@/lib/pendingStart";
import { useEffect } from "react";
import { clearPostAuthRedirect, readPostAuthRedirect } from "@/lib/postAuthRedirect";

export default function Index() {
  const { session, user, loading } = useAuth();

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );

  // Unlogged visitors land on the public home
  if (!session) return <Navigate to="/home" replace />;

  // Connexion depuis un site sœur en cours (retour de Google ou du lien de confirmation par e-mail) :
  // on reprend ce parcours, sans l'onboarding complet.
  const portal = readPortal();
  if (portal) return <Navigate to={portal.next} replace />;

  // Retour de Google ou du lien par e-mail au milieu d'un parcours commencé avant le compte (initiative,
  // compétences) : on enregistre d'abord ce que la personne a donné.
  const waiting = pendingStartPath();
  if (waiting) return <Navigate to={waiting} replace />;

  // Redirect to onboarding if not completed
  if (user && !user.hasCompletedOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  // Retour de Google ou du lien de confirmation (qui reviennent sur la racine) : la page d'où la personne est partie.
  const back = readPostAuthRedirect();
  if (back && back !== "/") return <RedirectOnce to={back} />;

  return <HomeFeed />;
}

/** Suit le retour demandé puis l'oublie (après le rendu : un double rendu ne doit pas le perdre). */
function RedirectOnce({ to }: { to: string }) {
  useEffect(() => { clearPostAuthRedirect(); }, []);
  return <Navigate to={to} replace />;
}
