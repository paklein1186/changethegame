import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  RETURN_DESCRIPTION_MAX, RETURN_KINDS, RETURN_TEXT_MAX, returnErrorKey, returnReady, sendQuestReturn,
  type ReturnDraft, type ReturnTask,
} from "@/lib/questReturns";

/** Écrire à la quête d'origine : ce qu'on a appris, une tâche qui manque, ou un meilleur texte pour une tâche. */
export function QuestReturnDialog({ questId, tasks, sourceClosed, onClose, onSent }: {
  questId: string;
  tasks: ReturnTask[];
  sourceClosed: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<ReturnDraft>({ kind: "learning", worked: "", failed: "", taskId: "", title: "", description: "" });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ReturnDraft>) => setDraft((d) => ({ ...d, ...patch }));
  // Une quête close n'attend plus de nouvelle tâche ; sans tâche visible, il n'y a rien à corriger.
  const kinds = RETURN_KINDS.filter((k) => (k === "task_new" ? !sourceClosed : k === "task_edit" ? tasks.length > 0 : true));

  const submit = async () => {
    setBusy(true);
    try {
      await sendQuestReturn(questId, draft);
      toast.success(t("questReturns.sentToast"), { description: t("questReturns.sentHint") });
      onSent();
      onClose();
    } catch (e: any) {
      const key = returnErrorKey(e?.message);
      toast.error(t("questReturns.failed"), { description: key ? t(key) : e?.message });
    } finally {
      setBusy(false);
    }
  };

  const area = (id: "worked" | "failed" | "description", max: number) => (
    <div className="space-y-1.5">
      <label htmlFor={`return-${id}`} className="text-sm font-medium">{t(`questReturns.fields.${id}`)}</label>
      <Textarea id={`return-${id}`} rows={3} maxLength={max} value={draft[id]} onChange={(e) => set({ [id]: e.target.value })} />
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("questReturns.action")}</DialogTitle>
          <DialogDescription>{t("questReturns.intro")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <fieldset className="space-y-1">
            <legend className="mb-1 text-sm font-medium">{t("questReturns.kindLabel")}</legend>
            {kinds.map((k) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                <input type="radio" name="return-kind" className="accent-primary" checked={draft.kind === k}
                  onChange={() => set({ kind: k, taskId: "", title: "", description: "" })} />
                {t(`questReturns.kinds.${k}`)}
              </label>
            ))}
          </fieldset>
          {draft.kind === "learning" ? (
            <>{area("worked", RETURN_TEXT_MAX)}{area("failed", RETURN_TEXT_MAX)}</>
          ) : (
            <>
              {draft.kind === "task_edit" && (
                <div className="space-y-1.5">
                  <label htmlFor="return-task" className="text-sm font-medium">{t("questReturns.fields.task")}</label>
                  <select id="return-task" value={draft.taskId} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    onChange={(e) => {
                      const task = tasks.find((x) => x.id === e.target.value);
                      set({ taskId: e.target.value, title: task?.title ?? "", description: task?.description ?? "" });
                    }}>
                    <option value="">{t("questReturns.fields.taskNone")}</option>
                    {tasks.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                  </select>
                </div>
              )}
              {(draft.kind === "task_new" || draft.taskId) && (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="return-title" className="text-sm font-medium">{t("questReturns.fields.title")}</label>
                    <Input id="return-title" maxLength={200} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
                  </div>
                  {area("description", RETURN_DESCRIPTION_MAX)}
                </>
              )}
            </>
          )}
          <p className="text-xs text-muted-foreground">{t("questReturns.privacy")}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t("questReturns.cancel")}</Button>
          <Button onClick={submit} disabled={busy || !returnReady(draft, tasks)}>
            {busy && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}{t("questReturns.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
