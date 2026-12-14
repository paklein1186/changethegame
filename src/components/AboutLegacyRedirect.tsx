import { Navigate, useLocation } from "react-router-dom";
import { aboutRedirectUrl } from "@/lib/aboutRedirects";

/** Ancienne page de l'espace « À propos » → onglet de /about qui la remplace (table `ABOUT_REDIRECTS`). */
export default function AboutLegacyRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={aboutRedirectUrl(pathname, search, hash) ?? "/about"} replace />;
}
