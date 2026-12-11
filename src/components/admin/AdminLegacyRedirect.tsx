import { Navigate, useLocation } from "react-router-dom";
import { adminRedirectTarget } from "@/lib/adminNav";

/** Ancienne adresse du super admin → page et onglet d'aujourd'hui ; adresse inconnue → accueil de l'admin. */
export default function AdminLegacyRedirect() {
  const { pathname, search } = useLocation();
  const old = pathname.replace(/^\/admin\/?/, "").replace(/\/$/, "");
  return <Navigate to={adminRedirectTarget(old, search) ?? "/admin"} replace />;
}
