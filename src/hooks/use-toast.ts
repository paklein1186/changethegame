import type { ReactNode } from "react";
import { toast as sonner } from "sonner";

/**
 * Un seul système de messages éphémères (audit design du 26/12) : l'ancienne API shadcn `toast({ title, description,
 * variant })`, appelée par près de 200 fichiers, passe désormais par sonner, déjà utilisé ailleurs. Les deux systèmes
 * s'affichaient à deux endroits avec deux styles.
 */
export interface ToastOptions {
  title?: ReactNode;
  description?: ReactNode;
  /** « destructive » : message d'erreur. */
  variant?: "default" | "destructive";
  /** Un bouton dans le message (« Annuler »…). */
  action?: { label: string; onClick: () => void };
  duration?: number;
}

function toast({ title, description, variant, action, duration }: ToastOptions) {
  const options = {
    description,
    duration,
    action: action ? { label: action.label, onClick: action.onClick } : undefined,
  };
  const message = title ?? description ?? "";
  if (title === undefined) options.description = undefined;
  const id = variant === "destructive" ? sonner.error(message, options) : sonner(message, options);
  return {
    id: String(id),
    dismiss: () => sonner.dismiss(id),
    update: (next: ToastOptions) => {
      sonner.dismiss(id);
      return toast(next);
    },
  };
}

function useToast() {
  return {
    toast,
    dismiss: (toastId?: string | number) => sonner.dismiss(toastId),
    toasts: [] as const,
  };
}

export { useToast, toast };
