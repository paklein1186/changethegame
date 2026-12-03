// Droits d'une clé MCP de guilde. « write » n'inclut pas la distribution de valeur : donner de l'XP ou des $CTG
// demande le droit séparé « economy », jamais accordé par défaut ni aux clés d'écriture déjà créées.
export const MCP_SCOPES = ["read", "write", "economy"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

/** Droits d'une nouvelle clé : lecture seule sans demande explicite ; « economy » suppose « write ». */
export function scopesForNewKey(asked: unknown): McpScope[] {
  const wanted = Array.isArray(asked) ? MCP_SCOPES.filter((s) => asked.includes(s)) : [];
  const write = wanted.includes("write");
  return MCP_SCOPES.filter((s) => s === "read" || (write && wanted.includes(s)));
}

/** Droits réels d'une clé : si la personne qui l'a créée n'administre plus la guilde, il ne reste que la lecture. */
export function effectiveScopes(stored: string[] | null | undefined, creatorIsAdmin: boolean): McpScope[] {
  const scopes = scopesForNewKey(stored ?? []);
  return creatorIsAdmin ? scopes : ["read"];
}

export function requireEconomy(scopes: readonly string[]): void {
  if (!scopes.includes("write") || !scopes.includes("economy")) {
    throw new Error("Token lacks 'economy' scope (XP and $CTG). Create a new key with this right.");
  }
}
