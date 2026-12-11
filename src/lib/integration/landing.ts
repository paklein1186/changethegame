/** Page publique /integrer : l'adresse du connecteur et le message à envoyer à un réseau. */

/** Le connecteur personnel (OAuth) : il agit comme la personne connectée, sous ses règles d'accès. */
export function connectorUrl(supabaseUrl: string | undefined): string {
  return `${(supabaseUrl ?? "").replace(/\/+$/, "")}/functions/v1/mcp`;
}

/** Le message d'invitation porte le lien de la page, pour qu'un réseau n'ait qu'un lien à suivre. */
export function integrationInvite(template: string, origin: string): string {
  return template.replace("{link}", `${origin.replace(/\/+$/, "")}/integrer`);
}
