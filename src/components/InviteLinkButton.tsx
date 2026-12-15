import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link2, Check, Copy, UserPlus, Mail, Loader2, Send, RefreshCw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { getInviteUrl, type ShareEntityType } from "@/lib/shareUrl";
import { UserSearchInput } from "@/components/UserSearchInput";
import { notifyUnitInvite } from "@/lib/membershipNotifications";
import { createInvitation, type JoinEntityType } from "@/lib/joinEntity";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/integrations/supabase/client";

type EntityType = "guild" | "pod" | "quest" | "company";

interface Props {
  entityType: EntityType;
  entityId: string;
  entityName: string;
  /** User IDs to exclude from search (already members) */
  excludeUserIds?: string[];
}

/**
 * Inviter dans une guilde, un pod ou une organisation : la base enregistre l'invitation (create_entity_invitation),
 * nominative pour une personne choisie, ou un lien à usage unique (jeton, 14 jours) pour le lien copié et l'e-mail.
 * C'est elle qui permet ensuite d'entrer, même sur invitation seulement (join_entity). Une quête garde son lien
 * simple : on y entre par son cadre (join_quest).
 */
export function InviteLinkButton({ entityType, entityId, entityName, excludeUserIds = [] }: Props) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [invitedUsers, setInvitedUsers] = useState<string[]>([]);
  const [tokenUrl, setTokenUrl] = useState<string | null>(null);
  const [creatingLink, setCreatingLink] = useState(false);
  const currentUser = useCurrentUser();
  const { toast } = useToast();

  const withToken = entityType !== "quest";
  const inviteUrl = withToken ? tokenUrl : getInviteUrl(entityType as ShareEntityType, entityId);

  // Un nouveau lien à usage unique ; null (et un message) si la base refuse.
  const newTokenUrl = async (): Promise<string | null> => {
    const { token, error } = await createInvitation(entityType as JoinEntityType, entityId);
    if (error || !token) {
      toast({ title: t("uiInviteLinkButton.failedToCreateLink"), variant: "destructive" });
      return null;
    }
    return getInviteUrl(entityType as ShareEntityType, entityId, token);
  };

  const createLink = async () => {
    setCreatingLink(true);
    const url = await newTokenUrl();
    setCreatingLink(false);
    if (url) { setTokenUrl(url); setCopied(false); }
  };

  const copyToClipboard = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast({ title: t("uiInviteLinkButton.linkCopied"), description: t("uiInviteLinkButton.linkCopiedHint", { name: entityName }) });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: t("uiInviteLinkButton.failedToCopy"), variant: "destructive" });
    }
  };

  const handleUserSelect = async (selectedUser: { user_id: string; display_name: string | null }) => {
    if (invitedUsers.includes(selectedUser.user_id)) {
      toast({ title: t("uiInviteLinkButton.alreadyInvited"), variant: "default" });
      return;
    }

    // L'invitation nominative lui permet d'entrer ; la notification (texte, nom, lien) est écrite par la base.
    if (withToken) {
      const { error } = await createInvitation(entityType as JoinEntityType, entityId, selectedUser.user_id);
      if (error) {
        toast({ title: t("uiInviteLinkButton.failedToInvite"), variant: "destructive" });
        return;
      }
    }
    await notifyUnitInvite(entityType, entityId, selectedUser.user_id);

    setInvitedUsers((prev) => [...prev, selectedUser.user_id]);
    toast({
      title: t("uiInviteLinkButton.invitationSent"),
      description: t("uiInviteLinkButton.userNotified", { name: selectedUser.display_name || t("uiInviteLinkButton.someone") }),
    });
  };

  const handleSendEmail = async () => {
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast({ title: t("uiInviteLinkButton.pleaseEnterAValidEmail"), variant: "destructive" });
      return;
    }

    setSendingEmail(true);
    try {
      // Chaque e-mail porte son propre lien à usage unique.
      const url = withToken ? await newTokenUrl() : inviteUrl;
      if (!url) return;
      const inviterName = currentUser.name || currentUser.email || "Someone";
      const { error } = await supabase.functions.invoke("send-invite-email", {
        body: {
          email: trimmed,
          inviterName,
          entityType,
          entityId,
          entityName,
          inviteUrl: url,
        },
      });

      if (error) throw error;

      setEmailSent(true);
      setEmail("");
      toast({ title: t("uiInviteLinkButton.emailSent"), description: t("uiInviteLinkButton.emailSentTo", { email: trimmed }) });
      setTimeout(() => setEmailSent(false), 3000);
    } catch (err) {
      console.error("[InviteEmail] Failed:", err);
      toast({ title: t("uiInviteLinkButton.failedToSendEmail"), description: t("uiInviteLinkButton.pleaseTryAgainLater"), variant: "destructive" });
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <Link2 className="h-4 w-4 mr-1" /> {t("uiInviteLinkButton.invite")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="end">
        <div className="space-y-3">
          {/* Section 1: Copy link */}
          <div>
            <p className="text-sm font-medium mb-1 flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 text-muted-foreground" /> {t("uiInviteLinkButton.shareInviteLink")}
            </p>
            <p className="text-xs text-muted-foreground mb-2">
              {withToken ? t("uiInviteLinkButton.oneUseLinkHint") : <>{t("uiInviteLinkButton.anyoneWithThisLinkCanView")}{entityName}"</>}
            </p>
            {inviteUrl ? (
              <div className="flex gap-2">
                <Input
                  value={inviteUrl}
                  readOnly
                  className="text-xs h-8"
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                />
                <Button size="sm" variant="secondary" className="shrink-0 h-8 w-8 p-0" onClick={copyToClipboard} aria-label={t("uiInviteLinkButton.copyLink")}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
                {withToken && (
                  <Button size="sm" variant="ghost" className="shrink-0 h-8 w-8 p-0" onClick={createLink} disabled={creatingLink} aria-label={t("uiInviteLinkButton.createAnotherLink")}>
                    {creatingLink ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  </Button>
                )}
              </div>
            ) : (
              <Button size="sm" variant="secondary" className="w-full" onClick={createLink} disabled={creatingLink}>
                {creatingLink ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Link2 className="h-3.5 w-3.5 mr-1" />}
                {t("uiInviteLinkButton.createLink")}
              </Button>
            )}
          </div>

          <Separator />

          {/* Section 2: Invite existing user */}
          <div>
            <p className="text-sm font-medium mb-1 flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5 text-muted-foreground" /> {t("uiInviteLinkButton.inviteAMember")}
            </p>
            <p className="text-xs text-muted-foreground mb-2">
              {t("uiInviteLinkButton.searchForAnExistingUserTo")}
            </p>
            <UserSearchInput
              onSelect={handleUserSelect}
              placeholder={t("uiInviteLinkButton.searchByName")}
              excludeUserIds={[...excludeUserIds, ...invitedUsers]}
            />
          </div>

          <Separator />

          {/* Section 3: Invite by email */}
          <div>
            <p className="text-sm font-medium mb-1 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-muted-foreground" /> {t("uiInviteLinkButton.inviteByEmail")}
            </p>
            <p className="text-xs text-muted-foreground mb-2">
              {t("uiInviteLinkButton.sendAnInvitationLinkToSomeone")}
            </p>
            <div className="flex gap-2">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("uiInviteLinkButton.emailExampleCom")}
                className="text-xs h-8"
                onKeyDown={(e) => e.key === "Enter" && handleSendEmail()}
              />
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 h-8 w-8 p-0"
                onClick={handleSendEmail}
                disabled={sendingEmail || !email.trim()}
              >
                {sendingEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : emailSent ? (
                  <Check className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
