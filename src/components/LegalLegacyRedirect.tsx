import { Navigate, useLocation } from "react-router-dom";
import { legalRedirectUrl } from "@/lib/legalRedirects";

/** Ancienne page de l'espace « Légal » (/cookies, /security…) → onglet de /legal qui la contient (`LEGAL_REDIRECTS`). */
export default function LegalLegacyRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={legalRedirectUrl(pathname, search, hash) ?? "/legal"} replace />;
}
