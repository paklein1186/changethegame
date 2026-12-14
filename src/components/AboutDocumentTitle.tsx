import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ABOUT_TAB_LABELS, resolveAboutTab } from "@/lib/aboutRedirects";

/**
 * Titre d'onglet de /about, qui suit l'onglet du hub (« Coopérative · À propos · changethegame »). Posé à côté du hub
 * dans App.tsx pour laisser le contenu de AboutHub aux lots qui le réécrivent.
 */
export default function AboutDocumentTitle(): null {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const tab = resolveAboutTab(params.get("tab"));
  useDocumentTitle(`${t(ABOUT_TAB_LABELS[tab])} · ${t("aboutHub.title")}`);
  return null;
}
