import { useState, type ComponentType, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Menu latéral des pages de réglages. Sur ordinateur, la liste reste à gauche ; sur téléphone, elle s'empilait
 * au-dessus du contenu (une quinzaine d'entrées à faire défiler avant d'arriver à la section choisie). Elle est
 * repliée derrière un bouton qui montre la section en cours, et se referme dès qu'on en choisit une.
 */
export function ResponsiveSettingsNav({
  current,
  icon: Icon,
  className,
  listClassName,
  children,
}: {
  current: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  className?: string;
  listClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <nav className={className}>
      <button
        type="button"
        className="md:hidden w-full flex items-center gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-sm font-medium"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {Icon && <Icon className="h-4 w-4 shrink-0 text-primary" />}
        <span className="flex-1 truncate text-left">{current}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div
        className={cn(open ? "mt-2 block" : "hidden", "md:mt-0 md:block", listClassName)}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) setOpen(false);
        }}
      >
        {children}
      </div>
    </nav>
  );
}
