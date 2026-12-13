import { useTranslation } from "react-i18next";
import { Checkbox } from "@/components/ui/checkbox";
import { pickedFields, type FieldChange, type PageField } from "@/lib/integration/pageUpdate";

const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/**
 * « Mettre à jour la fiche » : les champs du dossier qui diffèrent de la fiche existante. Un champ vide est coché
 * d'office ; un champ déjà rempli se remplace seulement si la personne le coche.
 */
export function PageUpdateBlock({ changes, picked, onToggle, loading }: {
  changes: FieldChange[];
  picked: Partial<Record<PageField, boolean>>;
  onToggle: (field: PageField, on: boolean) => void;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  if (loading) return null;
  if (changes.length === 0) return <p className="text-xs text-muted-foreground">{t("integrationReview.update.upToDate")}</p>;
  const on = new Set(pickedFields(changes, picked));
  return (
    <fieldset className="rounded-xl bg-muted/40 p-3 space-y-2">
      <legend className="px-1 text-sm font-medium">{t("integrationReview.update.title")}</legend>
      <p className="text-xs text-muted-foreground">{t("integrationReview.update.hint")}</p>
      {changes.map((c) => (
        <label key={c.field} className="flex items-start gap-3 rounded-lg border border-border/70 bg-background p-2.5 cursor-pointer">
          <Checkbox checked={on.has(c.field)} onCheckedChange={(v) => onToggle(c.field, v === true)} className="mt-0.5" />
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-sm font-medium">{t(`integrationReview.update.field.${c.field}`)}</span>
            {c.field === "logo_url"
              ? <img src={c.proposed} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 rounded-md border border-border bg-background object-contain" />
              : <span className="block whitespace-pre-line break-words text-xs">{clip(c.proposed)}</span>}
            <span className="block break-words text-xs text-muted-foreground">
              {c.current ? t("integrationReview.update.current", { value: clip(c.current, 120) }) : t("integrationReview.update.empty")}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
