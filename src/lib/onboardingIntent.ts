/**
 * Inscription par l'intention (décision de PA, 11/12) : « Qu'est-ce qui vous amène ? » ouvre le parcours concerné ;
 * le reste de l'inscription se réduit à langue, territoire et centres d'intérêt. Le détail (photo, liens, affiliations
 * suggérées, projet, service) se complète ensuite, à son rythme, depuis l'inscription complète ou le profil.
 */
export const INTENTS = ["join_guild", "register_org", "claim", "network", "join_quest", "skills", "discover"] as const;
export type Intent = (typeof INTENTS)[number];

const DESTINATIONS: Record<Intent, string> = {
  join_guild: "/explore?tab=guilds",
  register_org: "/onboarding/organization",
  claim: "/explore?tab=guilds",
  network: "/integrer",
  join_quest: "/explore?tab=quests",
  skills: "/profile/enrich",
  discover: "/",
};

export function isIntent(value: string | null | undefined): value is Intent {
  return (INTENTS as readonly string[]).includes(value ?? "");
}

/** Où aller après l'inscription : la page d'où l'on venait (lien d'invitation, /rejoindre…) passe avant l'intention. */
export function destinationAfterOnboarding(intent: Intent | null, pendingRedirect: string | null): string {
  if (pendingRedirect && pendingRedirect.startsWith("/") && !pendingRedirect.startsWith("//")) return pendingRedirect;
  return intent ? DESTINATIONS[intent] : "/";
}

/** Persona et rôle déduits de l'intention ; une persona déjà choisie (assistant d'accueil) est gardée. */
export function profileFromIntent(intent: Intent | null, currentPersona: string | null | undefined): {
  persona_type: "IMPACT" | "CREATIVE" | "HYBRID";
  role: "GAMECHANGER" | "ECOSYSTEM_BUILDER";
} {
  const kept = currentPersona === "IMPACT" || currentPersona === "CREATIVE" || currentPersona === "HYBRID" ? currentPersona : null;
  const fromIntent = intent === "skills" || intent === "discover" || intent === null ? "HYBRID" : "IMPACT";
  return {
    persona_type: kept ?? fromIntent,
    role: intent === "register_org" || intent === "network" || intent === "claim" ? "ECOSYSTEM_BUILDER" : "GAMECHANGER",
  };
}
