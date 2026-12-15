import type { ReactNode, SyntheticEvent, KeyboardEvent } from "react";

/** Commandes qui peuvent agir : en aperçu, elles ne répondent pas. */
const ACTION_CONTROLS = [
  "button", "input", "select", "textarea", "label[for]",
  "[role='button']", "[role='menuitem']", "[role='menuitemcheckbox']", "[role='menuitemradio']",
  "[role='switch']", "[role='checkbox']", "[role='radio']", "[role='combobox']", "[role='option']", "[role='slider']",
  "[contenteditable='true']", "[contenteditable='']",
].join(", ");
/** Ce qui ne fait que regarder : liens, onglets, sections qui se déplient, et ce que la page autorise elle-même. */
const READ_CONTROLS = "a[href], [role='tab'], [data-preview-allowed]";

/**
 * Une commande reste utilisable en aperçu si elle ne fait que montrer : un lien, un onglet, un accordéon (sans menu
 * ni dialogue derrière), ou un élément que la page a marqué `data-preview-allowed`. Tout le reste est inerte.
 */
export function isAllowedInPreview(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest("[data-preview-allowed]")) return true;
  const control = target.closest(`${ACTION_CONTROLS}, ${READ_CONTROLS}`);
  if (!control) return true;
  if (control.matches(READ_CONTROLS)) return true;
  // Accordéons et sections repliables : aria-expanded sans aria-haspopup (un menu ou un dialogue en a un).
  if (control.matches("button[aria-expanded]:not([aria-haspopup])")) return true;
  return false;
}

const NAVIGATION_KEYS = new Set(["Tab", "Escape", "Shift", "Control", "Alt", "Meta"]);

/**
 * Filet de sécurité de l'aperçu (src/lib/viewAs.ts) : la page cache déjà ses boutons d'action, et tout ce qui
 * resterait dans ses composants (dialogues et menus compris, qui remontent ici par l'arbre React même dans un
 * portail) ne répond ni au clic, ni au clavier, ni à l'envoi d'un formulaire.
 */
export function PreviewGuard({ active, children }: { active: boolean; children: ReactNode }) {
  if (!active) return <>{children}</>;
  const block = (e: SyntheticEvent) => {
    if (isAllowedInPreview(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const blockKeys = (e: KeyboardEvent) => {
    if (NAVIGATION_KEYS.has(e.key) || isAllowedInPreview(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const blockAlways = (e: SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div
      data-preview-readonly=""
      onClickCapture={block}
      onPointerDownCapture={block}
      onMouseDownCapture={block}
      onKeyDownCapture={blockKeys}
      onBeforeInputCapture={block}
      onPasteCapture={block}
      onDropCapture={block}
      onSubmitCapture={blockAlways}
    >
      {children}
    </div>
  );
}
