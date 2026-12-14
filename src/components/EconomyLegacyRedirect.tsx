import { Navigate, useLocation } from "react-router-dom";
import { economyRedirectUrl } from "@/lib/economyRedirects";
import { ECONOMY_PATH } from "@/lib/aboutContent";

/** Ancienne page de l'espace Économie (`/revenue-models`, `/credit-economy`) → onglet qui la remplace. */
export default function EconomyLegacyRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={economyRedirectUrl(pathname, search, hash) ?? ECONOMY_PATH} replace />;
}
