import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { MessagesSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CommentThread } from "@/components/CommentThread";
import { CommentTargetType } from "@/types/enums";

/**
 * Discussion publique d'un apport, sur sa fiche : le même fil que « Discuter » sous l'apport dans la quête (mêmes
 * commentaires, mêmes règles). La base dit qui la lit (contenu de la quête) et qui y écrit (quête ouverte, cadre
 * accepté) ; sans accès, rien n'est montré, plutôt qu'un fil faussement vide.
 */
export function NeedResponsePublicThread({ proposalId, questId, userId }: { proposalId: string; questId: string; userId: string }) {
  const { t } = useTranslation();
  const { data: rights } = useQuery({
    queryKey: ["proposal-thread-rights", questId, userId],
    queryFn: async () => {
      const [read, write] = await Promise.all([
        supabase.rpc("can_access_quest", { _quest_id: questId }),
        supabase.rpc("quest_accepts_writes", { _quest_id: questId, _user_id: userId }),
      ]);
      if (read.error) throw read.error;
      if (write.error) throw write.error;
      return { read: read.data === true, write: write.data === true };
    },
  });

  if (!rights?.read) return null;
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <MessagesSquare className="h-4 w-4 text-primary" /> {t("needResponse.publicTitle")}
      </h2>
      <p className="text-xs text-muted-foreground">{t(rights.write ? "needResponse.publicHint" : "needResponse.publicReadOnly")}</p>
      <CommentThread targetType={CommentTargetType.QUEST_PROPOSAL} targetId={proposalId} readOnly={!rights.write} />
    </section>
  );
}
