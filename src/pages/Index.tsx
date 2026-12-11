import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { Navigate } from "react-router-dom";
import HomeFeed from "./HomeFeed";
import { readPortal } from "@/lib/portal";
import { INITIATIVE_FINISH_PATH, initiativeWaiting, readPendingInitiative } from "@/lib/initiativeStart";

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

  // Retour de Google ou du lien par e-mail au milieu du parcours « initiative » : on crée d'abord ce qu'elle porte.
  if (initiativeWaiting(readPendingInitiative())) return <Navigate to={INITIATIVE_FINISH_PATH} replace />;

  // Redirect to onboarding if not completed
  if (user && !user.hasCompletedOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return <HomeFeed />;
}
