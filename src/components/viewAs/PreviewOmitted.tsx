import { useTranslation } from "react-i18next";
import { EyeOff } from "lucide-react";
import { useViewAs } from "./ViewAsContext";

/**
 * À la place d'une partie de page que l'aperçu ne reproduit pas : en vue Public, ce qui ne passe pas par le client
 * sans session (on ne montre jamais plus qu'un anonyme) ; en vue Membre, ce qui agirait au nom de la personne.
 */
export function PreviewOmitted() {
  const { t } = useTranslation();
  const { mode } = useViewAs();
  return (
    <p className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
      <EyeOff className="h-4 w-4 shrink-0" />
      {t(mode === "public" ? "viewAs.omitted.public" : "viewAs.omitted.member")}
    </p>
  );
}
