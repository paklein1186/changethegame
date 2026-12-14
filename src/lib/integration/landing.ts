/** Page publique /integrer : l'adresse du connecteur et le message à envoyer à un réseau. */

/** Le connecteur personnel (OAuth) : il agit comme la personne connectée, sous ses règles d'accès. */
export function connectorUrl(supabaseUrl: string | undefined): string {
  return `${(supabaseUrl ?? "").replace(/\/+$/, "")}/functions/v1/mcp`;
}

/** Le message d'invitation porte le lien de la page, pour qu'un réseau n'ait qu'un lien à suivre. */
export function integrationInvite(template: string, origin: string): string {
  return template.replace("{link}", `${origin.replace(/\/+$/, "")}/integrer`);
}

/**
 * Une nouvelle discussion dans Claude, la demande déjà écrite mais pas envoyée (PA, 2026-12-14). Claude range
 * désormais les connecteurs parmi ses plug-ins : la personne doit encore activer Changethegame avant d'envoyer.
 */
export function claudeNewChatUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}
