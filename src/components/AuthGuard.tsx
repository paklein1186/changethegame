import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { readPortal } from "@/lib/portal";
import { pendingStartPath } from "@/lib/pendingStart";
import { clearPostAuthRedirect, readPostAuthRedirect, savePostAuthRedirect } from "@/lib/postAuthRedirect";

/** Redirects to /login if user is not authenticated, preserving the target page */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!session) {
    const target = `${location.pathname}${location.search}${location.hash}`;
    savePostAuthRedirect(target);
    return <Navigate to={`/login?redirect=${encodeURIComponent(target)}`} replace />;
  }
  return <>{children}</>;
}


/** Redirects authenticated users away from login/signup */
export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { session, user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  if (session) {
    // Retour demandé avant la connexion (invitation, « Je peux aider »…), une heure au plus.
    const storedRedirect = readPostAuthRedirect();

    // Connexion depuis un site sœur : retour au consentement, sans l'onboarding complet.
    const portal = readPortal();
    if (portal) return <Navigate to={portal.next} replace />;

    // Parcours commencé avant le compte (initiative, compétences) : il s'enregistre avant l'onboarding,
    // qui n'a plus rien à demander.
    const waiting = pendingStartPath();
    if (waiting) {
      clearPostAuthRedirect();
      return <Navigate to={waiting} replace />;
    }

    if (user && !user.hasCompletedOnboarding) {
      // Keep the redirect stored so it's used after onboarding completes
      return <Navigate to="/onboarding" replace />;
    }

    if (storedRedirect) {
      clearPostAuthRedirect();
      return <Navigate to={storedRedirect} replace />;
    }

    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
