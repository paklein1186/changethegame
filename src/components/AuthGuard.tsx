import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { readPortal } from "@/lib/portal";
import { pendingStartPath } from "@/lib/pendingStart";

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
    try {
      sessionStorage.setItem("postAuthRedirect", target);
    } catch { /* ignore */ }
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
    // Check for a redirect URL stored in sessionStorage (e.g. from invite links)
    const storedRedirect = sessionStorage.getItem("postAuthRedirect");

    // Connexion depuis un site sœur : retour au consentement, sans l'onboarding complet.
    const portal = readPortal();
    if (portal) return <Navigate to={portal.next} replace />;

    // Parcours commencé avant le compte (initiative, compétences) : il s'enregistre avant l'onboarding,
    // qui n'a plus rien à demander.
    const waiting = pendingStartPath();
    if (waiting) {
      sessionStorage.removeItem("postAuthRedirect");
      return <Navigate to={waiting} replace />;
    }

    if (user && !user.hasCompletedOnboarding) {
      // Keep the redirect stored so it's used after onboarding completes
      return <Navigate to="/onboarding" replace />;
    }

    if (storedRedirect) {
      sessionStorage.removeItem("postAuthRedirect");
      return <Navigate to={storedRedirect} replace />;
    }

    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
