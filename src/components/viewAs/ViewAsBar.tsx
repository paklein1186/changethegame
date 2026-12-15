import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eye, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VIEW_AS_OPTIONS, currentViewAs, withViewAs, type PreviewMode, type ViewAs } from "@/lib/viewAs";

/**
 * « Voir en tant que : Admin · Membre · Public », pour qui administre la guilde ou la quête, et le bandeau de
 * l'aperçu en cours. La vue vit dans l'adresse (?vue=), pour partager le lien ; pour une autre personne, le
 * sélecteur n'existe pas et le paramètre n'a aucun effet (previewModeFor).
 */
export function ViewAsBar({ canAdminister, mode, entity }: {
  canAdminister: boolean;
  mode: PreviewMode | null;
  entity: "guild" | "quest";
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  if (!canAdminister) return null;
  const current = currentViewAs(mode);
  const choose = (view: ViewAs) => setParams((prev) => withViewAs(prev, view), { replace: true });

  return (
    <div className="mb-4 space-y-2" data-preview-allowed="">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Eye className="h-4 w-4" /> {t("viewAs.label")}
        </span>
        <div role="group" aria-label={t("viewAs.label")} className="inline-flex items-center gap-1 rounded-lg bg-muted p-1">
          {VIEW_AS_OPTIONS.map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={current === view}
              onClick={() => choose(view)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                current === view ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(`viewAs.options.${view}`)}
            </button>
          ))}
        </div>
      </div>
      {mode && (
        <div role="status" className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t(`viewAs.banner.${mode}`)}</p>
            <p className="text-xs text-muted-foreground">{t(`viewAs.hint.${mode}.${entity}`)}</p>
          </div>
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => choose("admin")}>
            <Undo2 className="h-4 w-4 mr-1" /> {t("viewAs.back")}
          </Button>
        </div>
      )}
    </div>
  );
}
