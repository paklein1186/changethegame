import { useTranslation } from "react-i18next";
import { useState, useRef, useCallback } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Megaphone, Loader2, Mail, Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BroadcastAudiencePicker, type AudienceSegment } from "@/components/broadcast/BroadcastAudiencePicker";
import { BroadcastToolbar } from "@/components/broadcast/BroadcastToolbar";
import { BroadcastAttachment } from "@/components/broadcast/BroadcastAttachment";
import logoImg from "@/assets/logo.png";

const SENDER_LABEL = "changethegame";

async function resolveRecipientIds(
  segments: AudienceSegment[],
  currentUserId: string
): Promise<string[]> {
  const idSets: Set<string>[] = [];

  for (const seg of segments) {
    switch (seg) {
      case "all": {
        // L'identifiant de compte (user_id), pas celui de la fiche : les envois d'avant ne touchaient personne.
        const { data } = await supabase.from("profiles").select("user_id").neq("user_id", currentUserId);
        idSets.push(new Set((data ?? []).map((p) => p.user_id)));
        break;
      }
      case "guild_admins": {
        const { data } = await supabase
          .from("guild_members")
          .select("user_id")
          .eq("role", "ADMIN" as any);
        idSets.push(new Set((data ?? []).map((m) => m.user_id)));
        break;
      }
      case "company_admins": {
        const { data } = await supabase
          .from("company_members")
          .select("user_id")
          .eq("role", "admin");
        idSets.push(new Set((data ?? []).map((m) => m.user_id)));
        break;
      }
      case "org_reps": {
        const { data } = await supabase
          .from("companies")
          .select("contact_user_id")
          .not("contact_user_id", "is", null);
        idSets.push(new Set((data ?? []).filter((c) => c.contact_user_id).map((c) => c.contact_user_id!)));
        break;
      }
      case "shareholders_a": {
        const { data } = await supabase
          .from("profiles")
          .select("user_id")
          .eq("is_cooperative_member", true)
          .gt("total_shares_a", 0);
        idSets.push(new Set((data ?? []).map((p) => p.user_id)));
        break;
      }
      case "shareholders_b": {
        const { data } = await supabase
          .from("profiles")
          .select("user_id")
          .eq("is_cooperative_member", true)
          .gt("total_shares_b", 0);
        idSets.push(new Set((data ?? []).map((p) => p.user_id)));
        break;
      }
    }
  }

  // Union all sets, remove current user
  const union = new Set<string>();
  idSets.forEach((s) => s.forEach((id) => union.add(id)));
  union.delete(currentUserId);
  return Array.from(union);
}

/** Demande à send-dm-notification l'e-mail de chaque destinataire servi, cinq à la fois. */
async function emailRecipients(
  rows: { message_id: string; conversation_id: string }[],
  accessToken: string | undefined,
  onProgress: (pct: number) => void,
) {
  if (!accessToken || rows.length === 0) { onProgress(100); return; }
  let done = 0;
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(rows.slice(i, i + 5).map((r) =>
      fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-dm-notification`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: r.message_id, conversationId: r.conversation_id }),
      }).catch((): null => null)));
    done += Math.min(5, rows.length - i);
    onProgress(Math.round((done / rows.length) * 100));
  }
}

export function PlatformBroadcastDialog() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [audiences, setAudiences] = useState<AudienceSegment[]>(["all"]);
  const [attachment, setAttachment] = useState<{ url: string; name: string; size: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stats, setStats] = useState<{ total: number; sent: number; failed: number } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { session } = useAuth();
  const { toast } = useToast();

  const handleContentInsert = useCallback((newVal: string) => {
    setContent(newVal);
  }, []);

  const buildMessageBody = () => {
    let body = content.trim();
    if (linkUrl.trim()) {
      body += `\n\n🔗 [Read more](${linkUrl.trim()})`;
    }
    if (attachment) {
      body += `\n\n📎 [${attachment.name}](${attachment.url})`;
    }
    return body;
  };

  const handleSend = async () => {
    if (!content.trim() || !session?.user?.id || audiences.length === 0) return;
    setSending(true);
    setProgress(0);
    setStats(null);

    const userId = session.user.id;
    const messageBody = buildMessageBody();

    try {
      const recipientIds = await resolveRecipientIds(audiences, userId);

      if (recipientIds.length === 0) {
        toast({ title: t("uiPlatformBroadcastDialog.noRecipients"), description: t("uiPlatformBroadcastDialog.noUsersMatchTheSelectedAudience"), variant: "destructive" });
        setSending(false);
        return;
      }

      // La base écrit l'envoi, une conversation et le message par destinataire (send_broadcast, superadmins seulement).
      const { data: rows, error: sendError } = await supabase.rpc("send_broadcast", {
        p_sender_type: "platform",
        p_guild_id: null,
        p_subject: subject.trim() || null,
        p_content: messageBody,
        p_recipient_ids: recipientIds,
        p_link_url: linkUrl.trim() || null,
        p_attachment_url: attachment?.url || null,
        p_attachment_name: attachment?.name || null,
        p_audience: audiences,
      });
      if (sendError) throw sendError;
      const delivered = rows ?? [];
      const total = recipientIds.length;
      const sent = delivered.length;
      const failed = total - sent;
      setStats({ total, sent, failed });
      await emailRecipients(delivered, session.access_token, setProgress);

      toast({
        title: t("uiPlatformBroadcastDialog.broadcastComplete"),
        description: `Message delivered to ${sent} user${sent !== 1 ? "s" : ""}${failed > 0 ? ` (${failed} failed)` : ""}.`,
      });

      resetForm();
      setOpen(false);
    } catch (err: any) {
      toast({ title: t("uiPlatformBroadcastDialog.broadcastFailed"), description: err?.message ?? t("uiPlatformBroadcastDialog.anUnexpectedErrorOccurred"), variant: "destructive" });
      setSending(false);
    }
  };

  const resetForm = () => {
    setContent("");
    setSubject("");
    setLinkUrl("");
    setAudiences(["all"]);
    setAttachment(null);
    setSending(false);
    setProgress(0);
    setStats(null);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!sending) setOpen(o); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Megaphone className="h-4 w-4" />
          {t("uiPlatformBroadcastDialog.broadcastToUsers")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            {t("uiPlatformBroadcastDialog.platformBroadcast")}
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1 -mx-6 px-6">
          <div className="space-y-4 pb-2">
            <p className="text-sm text-muted-foreground">
              {t("uiPlatformBroadcastDialog.sendAnOfficialMessageFrom")}{" "}
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <img src={logoImg} alt="changethegame" className="h-4 w-4 rounded-sm inline-block" />
                {SENDER_LABEL}
              </span>{t("uiPlatformBroadcastDialog.eachRecipientReceivesItInTheir")}
            </p>

            {/* Audience picker */}
            <BroadcastAudiencePicker selected={audiences} onChange={setAudiences} disabled={sending} />

            {/* Subject */}
            <div>
              <Label htmlFor="broadcast-subject" className="text-sm font-medium">
                {t("uiPlatformBroadcastDialog.subject")} <span className="text-muted-foreground font-normal">{t("uiPlatformBroadcastDialog.optional")}</span>
              </Label>
              <Input
                id="broadcast-subject"
                placeholder={t("uiPlatformBroadcastDialog.eGImportantPlatformUpdate")}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={sending}
              />
            </div>

            {/* Message with formatting toolbar */}
            <div>
              <Label htmlFor="broadcast-content" className="text-sm font-medium">
                {t("uiPlatformBroadcastDialog.message")}
              </Label>
              <BroadcastToolbar textareaRef={textareaRef} disabled={sending} onInsert={handleContentInsert} />
              <Textarea
                ref={textareaRef}
                id="broadcast-content"
                placeholder={t("uiPlatformBroadcastDialog.writeYourAnnouncementMarkdownSupported")}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={6}
                className="resize-none mt-1.5 font-mono text-sm"
                disabled={sending}
              />
            </div>

            {/* URL */}
            <div>
              <Label htmlFor="broadcast-url" className="text-sm font-medium flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5" /> {t("uiPlatformBroadcastDialog.linkUrl")} <span className="text-muted-foreground font-normal">{t("uiPlatformBroadcastDialog.optional")}</span>
              </Label>
              <Input
                id="broadcast-url"
                type="url"
                placeholder="https://…"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                disabled={sending}
              />
            </div>

            {/* Attachment */}
            <BroadcastAttachment attachment={attachment} onAttach={setAttachment} disabled={sending} />

            {/* Progress */}
            {sending && (
              <div className="space-y-1.5">
                <Progress value={progress} className="h-2" />
                <p className="text-xs text-muted-foreground text-center">
                  {t("uiPlatformBroadcastDialog.sending")} {progress}%
                  {stats && ` (${stats.sent} sent, ${stats.failed} failed of ${stats.total})`}
                </p>
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>
            {t("uiPlatformBroadcastDialog.cancel")}
          </Button>
          <Button onClick={handleSend} disabled={!content.trim() || sending || audiences.length === 0}>
            {sending ? (
              <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> {t("uiPlatformBroadcastDialog.broadcasting")}</>
            ) : (
              <><Megaphone className="h-4 w-4 mr-1" /> {t("uiPlatformBroadcastDialog.sendBroadcast")}</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
