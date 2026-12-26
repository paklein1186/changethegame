/**
 * XP, $CTG et Coins ne se montrent qu'aux personnes connectées (décision de PA du 26/12, audit design) : un visiteur ne
 * voit que les euros et le bénévolat. Les guildes en euros les cachent à tout le monde sur leur page
 * (`hidesInternalEconomy`), et chacun retrouve les siens dans Mon espace.
 */
export function showsInternalEconomy({ signedIn, euroGuild = false }: { signedIn: boolean; euroGuild?: boolean }): boolean {
  return signedIn && !euroGuild;
}
