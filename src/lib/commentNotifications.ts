import { supabase } from "@/integrations/supabase/client";

/**
 * Notifications de commentaires, votes et mentions : les écrans ne les rédigent plus.
 *
 * Chaque fonction est appelée après l'écriture de l'action (commentaire, message, vote) et
 * nomme seulement cette ligne : la base relit l'action, vérifie que l'appelant en est l'auteur,
 * lit les mentions dans le texte enregistré, choisit les destinataires et écrit les textes
 * (clés notif.* traduites à l'affichage), une fois par action et par destinataire.
 * @membres / @abonnés ne partent que si l'auteur parle pour l'entité (admin, hôte, lui-même).
 * Ne lève jamais : une notification manquée ne doit pas casser l'action qui l'a causée.
 */
async function announce(fn: string, args: Record<string, string>): Promise<number> {
  try {
    const { data, error } = await supabase.rpc(fn as any, args);
    if (error) {
      console.warn(`[${fn}] Notification not sent`, error.message);
      return 0;
    }
    return (data as { inserted?: number } | null)?.inserted ?? 0;
  } catch (err) {
    console.warn(`[${fn}] Notification not sent`, err);
    return 0;
  }
}

/** Un commentaire qu'on vient d'écrire : responsable de la cible, parent, mentions, @membres / @abonnés. */
export const notifyComment = (commentId: string) => announce("notify_comment", { p_comment_id: commentId });

/** Un message de discussion d'unité qu'on vient d'écrire : ses mentions. */
export const notifyChatMentions = (messageId: string) => announce("notify_chat_mentions", { p_message_id: messageId });

/** Un vote qu'on vient d'enregistrer sur un commentaire (une fois par 24 heures). */
export const notifyCommentUpvote = (commentId: string) => announce("notify_comment_upvote", { p_comment_id: commentId });

/** Un vote qu'on vient d'enregistrer sur une publication (une fois par 24 heures). */
export const notifyPostUpvote = (postId: string) => announce("notify_post_upvote", { p_post_id: postId });
