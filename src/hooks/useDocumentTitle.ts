import { useEffect } from "react";

export const SITE_NAME = "changethegame";

/**
 * Le titre d'onglet d'une page : « Titre de la page · changethegame ». Un titre vide, ou qui n'est que le nom du site
 * (la page d'accueil publique), donne le nom du site seul.
 */
export function documentTitle(title: string | undefined | null): string {
  const clean = (title ?? "").trim();
  if (!clean || clean === SITE_NAME) return SITE_NAME;
  return `${clean} · ${SITE_NAME}`;
}

/**
 * Sets the browser tab title for the current page, restoring the previous
 * title on unmount so navigating away (or between tabs of an SPA route)
 * never leaves a stale title behind. Pass the page's translated title; a page
 * that shows a record passes its name once loaded (null until then).
 */
export function useDocumentTitle(title: string | undefined | null): void {
  useEffect(() => {
    if (!title || !title.trim()) return;
    const previous = document.title;
    document.title = documentTitle(title);
    return () => {
      document.title = previous;
    };
  }, [title]);
}
