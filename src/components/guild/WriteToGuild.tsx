import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Loader2, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any; // fonction de 20261219090000_guild_inbox.sql, absente des types générés

const ERRORS = ["invalid_message", "unknown_guild", "too_many_messages"] as const;
export function guildMessageError(message: string | null | undefined): (typeof ERRORS)[number] | "other" {
  return ERRORS.find((code) => (message ?? "").includes(code)) ?? "other";
}

/**
 * « Écrire à la guilde » : le message arrive à tous ses admins (20261219090000_guild_inbox.sql) et la réponse revient
 * dans la messagerie de la personne (/inbox). `prefill` pré-remplit le message, par exemple pour demander un badge.
 */
export function WriteToGuild({ guildId, guildName, prefill = "", trigger }: {
  guildId: string; guildName: string; prefill?: string; trigger?: (open: () => void) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentIn, setSentIn] = useState<string | null>(null);
  const start = () => { setBody(prefill); setSentIn(null); setOpen(true); };

  const send = async () => {
    setBusy(true);
    const { data, error } = await db.rpc("message_guild", { p_guild_id: guildId, p_body: body });
    setBusy(false);
    if (error) { toast({ title: t(`guildInbox.errors.${guildMessageError(error.message)}`), variant: "destructive" }); return; }
    setSentIn(data as string);
  };

  return (
    <>
      {trigger ? trigger(start) : (
        <Button size="sm" variant="outline" onClick={start}><MessageSquare className="mr-1.5 h-4 w-4" />{t("guildInbox.write", { guild: guildName })}</Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("guildInbox.write", { guild: guildName })}</DialogTitle>
            <DialogDescription>{t("guildInbox.hint")}</DialogDescription>
          </DialogHeader>
          {sentIn ? (
            <div className="space-y-3 text-sm" role="status">
              <p>{t("guildInbox.sent")}</p>
              <Button size="sm" asChild><Link to={`/inbox?c=${sentIn}`}>{t("guildInbox.open")}</Link></Button>
            </div>
          ) : (
            <>
              <Textarea rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} aria-label={t("guildInbox.message")} placeholder={t("guildInbox.placeholder")} />
              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(false)}>{t("joinGuild.back")}</Button>
                <Button disabled={busy || !body.trim()} onClick={send}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{t("guildInbox.send")}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
