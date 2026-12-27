import { useTranslation } from "react-i18next";
import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Megaphone, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";

interface BroadcastMessageDialogProps {
  /** Array of member user IDs to message (excludes current user) */
  recipientIds: string[];
  /** Total member count shown in UI */
  recipientCount: number;
  guildId: string;
  guildName: string;
  trigger?: React.ReactNode;
}

export function BroadcastMessageDialog({
  recipientIds,
  recipientCount,
  guildId,
  guildName,
  trigger,
}: BroadcastMessageDialogProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const { session } = useAuth();
  const { toast } = useToast();

  const senderLabel = guildName;

  const handleSend = async () => {
    if (!content.trim() || !session?.user?.id || recipientIds.length === 0) return;
    setSending(true);
    setProgress(0);

    // La base écrit l'envoi au nom de la guilde, à ses membres seulement (send_broadcast, admins de la guilde).
    const { data: rows, error } = await supabase.rpc("send_broadcast", {
      p_sender_type: "guild",
      p_guild_id: guildId,
      p_subject: null,
      p_content: content.trim(),
      p_recipient_ids: recipientIds,
    });
    if (error) {
      toast({ title: t("uiBroadcastMessageDialog.broadcastFailed"), description: error.message, variant: "destructive" });
      setSending(false);
      return;
    }
    const delivered = rows ?? [];
    const sent = delivered.length;
    const failed = recipientIds.length - sent;
    // L'e-mail de chaque destinataire, cinq à la fois, avec la session de la personne (la clé publique était refusée).
    for (let i = 0; i < delivered.length; i += 5) {
      await Promise.all(delivered.slice(i, i + 5).map((r) =>
        fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-dm-notification`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ messageId: r.message_id, conversationId: r.conversation_id }),
        }).catch((): null => null)));
      setProgress(Math.round((Math.min(i + 5, delivered.length) / delivered.length) * 100));
    }

    toast({
      title: t("uiBroadcastMessageDialog.broadcastSent"),
      description: `Message delivered to ${sent} member${sent !== 1 ? "s" : ""}${failed > 0 ? ` (${failed} failed)` : ""} as ${senderLabel}.`,
    });

    setContent("");
    setSending(false);
    setProgress(0);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!sending) setOpen(o); }}>
      <DialogTrigger asChild>
        {trigger || (
          <Button size="sm" variant="outline">
            <Megaphone className="h-4 w-4 mr-1.5" />
            {t("uiBroadcastMessageDialog.messageAllMembers")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            {t("uiBroadcastMessageDialog.broadcastToAllMembers")}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {t("uiBroadcastMessageDialog.thisMessageWillBeSentAs")} <strong>{senderLabel}</strong> {t("commonText.to")}{" "}
          <strong>{t("commonText.memberCount", { count: recipientCount })}</strong>{t("uiBroadcastMessageDialog.eachMemberReceivesItInTheir")}
        </p>
        <Textarea
          placeholder={`Write your announcement to all ${senderLabel} members...`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={5}
          className="resize-none"
          disabled={sending}
        />
        {sending && (
          <div className="space-y-1.5">
            <Progress value={progress} className="h-2" />
            <p className="text-xs text-muted-foreground text-center">
              {t("uiBroadcastMessageDialog.sending")} {progress}%
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>
            {t("uiBroadcastMessageDialog.cancel")}
          </Button>
          <Button onClick={handleSend} disabled={!content.trim() || sending}>
            {sending ? (
              <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> {t("uiBroadcastMessageDialog.sending")}</>
            ) : (
              <><Megaphone className="h-4 w-4 mr-1" /> {t("uiBroadcastMessageDialog.sendTo")} {t("commonText.memberCount", { count: recipientCount })}</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
