import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";

export function DraftBanner() {
  const { t } = useTranslation();
  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm font-medium text-warning-foreground ">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      {t("uiDraftBanner.draftOnlyVisibleToYou")}
    </div>
  );
}
