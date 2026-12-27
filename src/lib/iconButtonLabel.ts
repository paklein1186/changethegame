import { Children, isValidElement, type ReactNode } from "react";

/**
 * Libellé d'un bouton qui n'affiche qu'une icône (audit design du 26/12 : 110 sur 138 n'en avaient aucun pour les
 * lecteurs d'écran). Le bouton garde son `aria-label` ou son `title` s'il en a un ; sinon on nomme l'action d'après
 * l'icône lucide qu'il contient (clé `iconLabels.<Icône>`).
 */
export const ICON_LABEL_KEYS: Record<string, string> = {
  Trash: "delete", Trash2: "delete", X: "close", XIcon: "close", Pencil: "edit", PencilLine: "edit", Edit: "edit", Edit2: "edit",
  Check: "confirm", CheckIcon: "confirm", Send: "send", SendHorizontal: "send", Plus: "add", PlusIcon: "add", Minus: "remove",
  ChevronLeft: "previous", ChevronLeftIcon: "previous", ArrowLeft: "back", ChevronRight: "next", ChevronRightIcon: "next",
  ChevronDown: "expand", ChevronUp: "collapse", MoreVertical: "moreActions", MoreHorizontal: "moreActions",
  EllipsisVertical: "moreActions", Ellipsis: "moreActions", Link: "copyLink", LinkIcon: "copyLink", Link2: "copyLink",
  Copy: "copy", Shuffle: "shuffle", SlidersHorizontal: "filters", Filter: "filters", Paperclip: "attach",
  ImagePlus: "addImage", RotateCcw: "undo", RefreshCw: "refresh", LayoutList: "listView", LayoutGrid: "gridView",
  Heart: "like", PanelLeft: "toggleSidebar", Search: "search", Mail: "message", Eye: "view", EyeOff: "hide",
  ArrowUpRight: "open", ExternalLink: "open", CalendarPlus: "addToCalendar", Pin: "pin", PinOff: "unpin",
  Download: "download", Upload: "upload", Settings: "settings", Share2: "share", Star: "feature", GripVertical: "move",
  Maximize2: "expand", Minimize2: "collapse", Mic: "dictate", Smile: "emoji", Save: "save", Bell: "notifications",
};

/** La clé de traduction pour l'icône du bouton, ou null s'il n'en contient pas de connue. */
export function iconLabelKey(children: ReactNode): string | null {
  let found: string | null = null;
  Children.forEach(children, (child) => {
    if (found || !isValidElement(child)) return;
    const type = child.type as { displayName?: string } | string;
    const name = typeof type === "string" ? null : type?.displayName ?? null;
    if (name && ICON_LABEL_KEYS[name]) found = `iconLabels.${ICON_LABEL_KEYS[name]}`;
  });
  return found;
}
