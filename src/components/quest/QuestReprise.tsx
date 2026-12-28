import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GitFork } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuestRepriseDialog } from "@/components/quest/QuestRepriseDialog";
import { useDataClient } from "@/components/viewAs/ViewAsContext";
import { fetchQuestLineage } from "@/lib/questReprise";
import { territoryName } from "@/lib/territoryName";

/**
 * Filiation d'une quête : « Inspirée de… », « Reprise N fois », et le bouton pour la reprendre ailleurs. Muet tant que
 * la base ne répond pas, et quand il n'y a rien à montrer.
 */
export function QuestReprise({ questId, userId, canReprise }: {
  questId: string;
  userId: string | undefined;
  /** Faux en aperçu et sans compte : la filiation se lit, le bouton ne se montre pas. */
  canReprise: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { client, key } = useDataClient();
  const { data } = useQuery({
    queryKey: ["quest-lineage", questId, userId ?? null, key],
    queryFn: () => fetchQuestLineage(questId, client),
    retry: false,
  });
  if (!data) return null;
  const button = canReprise && !!userId && data.can_reprise;
  if (!button && !data.is_reprise && data.count === 0) return null;

  return (
    <section className="mt-4 space-y-2 text-sm" aria-label={t("questReprise.section")}>
      {data.is_reprise && (
        <div>
          <p>
            <GitFork className="inline h-4 w-4 mr-1 text-muted-foreground" aria-hidden />
            {data.source ? (
              <>{t("questReprise.inspiredBy")} <Link to={`/quests/${data.source.id}`} className="text-primary hover:underline">{data.source.title}</Link></>
            ) : t("questReprise.inspiredByOther")}
          </p>
          {data.what_changes && (
            <p className="text-muted-foreground whitespace-pre-line">{t("questReprise.whatChangesHere")} {data.what_changes}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {button && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            <GitFork className="h-4 w-4 mr-1" aria-hidden />{t("questReprise.action")}
          </Button>
        )}
        {data.count > 0 && (
          <button type="button" className="text-muted-foreground underline-offset-2 hover:underline" aria-expanded={showAll}
            onClick={() => setShowAll((v) => !v)}>
            {t("questReprise.count", { count: data.count })}
          </button>
        )}
      </div>
      {showAll && data.count > 0 && (
        <ul className="max-w-2xl divide-y divide-border rounded-lg border border-border">
          {data.reprises.map((r) => (
            <li key={r.id} className="px-3 py-2">
              <Link to={`/quests/${r.id}`} className="font-medium hover:text-primary">{r.title}</Link>
              {r.territory && <span className="text-muted-foreground"> · {territoryName(r.territory, i18n.language)}</span>}
              <p className="text-xs text-muted-foreground line-clamp-2">{r.what_changes}</p>
            </li>
          ))}
        </ul>
      )}
      {open && userId && <QuestRepriseDialog questId={questId} userId={userId} onClose={() => setOpen(false)} />}
    </section>
  );
}
