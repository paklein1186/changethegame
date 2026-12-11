import { INITIATIVE_FINISH_PATH, initiativeWaiting, readPendingInitiative } from "@/lib/initiativeStart";
import { readPendingSkills, SKILLS_FINISH_PATH } from "@/lib/skillsStart";

/**
 * Un parcours commencé avant le compte attend d'être enregistré (initiative, compétences) : la home et la sortie de
 * connexion y mènent avant l'onboarding, qui n'a alors plus rien à demander.
 */
export function pendingStartPath(): string | null {
  if (initiativeWaiting(readPendingInitiative())) return INITIATIVE_FINISH_PATH;
  const skills = readPendingSkills();
  if (skills && !skills.saved) return SKILLS_FINISH_PATH;
  return null;
}
