/**
 * Porte « Je contribue » : ce que la personne sait faire d'abord (compétences tapées, LinkedIn, ou une présentation
 * collée), le compte ensuite (décisions de PA du 11/12, mêmes règles que /initiative). Rien n'est écrit en base avant
 * le compte : tout attend dans le navigateur, sept jours au plus.
 *
 * Les compétences tapées par la personne sont les siennes : elles sont enregistrées confirmées, donc réservables
 * comme services (décision du 11/12 : seules les compétences confirmées deviennent un service). La présentation
 * collée est analysée comme un CV : ce que le moteur en tire reste à confirmer par elle.
 */
export interface PendingSkills {
  skills: string[];
  linkedinUrl: string;
  cvText: string;
  territoryId: string | null;
  territoryName: string | null;
  savedAt: string;
  /** Rempli une fois enregistré : un rechargement ne réécrit rien. */
  saved?: boolean;
}

const KEY = "pendingSkills";
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export const SKILL_MAX = 60;
export const SKILLS_MAX = 10;
export const CV_MAX = 4000;
export const SKILLS_FINISH_PATH = "/competences/creer";

/** Une adresse de profil LinkedIn, ou rien. */
export function cleanLinkedinUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return "";
    return `https://www.linkedin.com${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

/** Ajoute une compétence tapée : sans doublon (casse et accents ignorés), dix au plus. */
export function addSkill(list: string[], raw: string): string[] {
  const label = raw.trim().replace(/\s+/g, " ").slice(0, SKILL_MAX);
  if (!label || list.length >= SKILLS_MAX) return list;
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return list.some((s) => norm(s) === norm(label)) ? list : [...list, label];
}

/** Assez pour continuer : une compétence, un LinkedIn valide ou une présentation. */
export function hasSomething(p: Pick<PendingSkills, "skills" | "linkedinUrl" | "cvText">): boolean {
  return p.skills.length > 0 || !!cleanLinkedinUrl(p.linkedinUrl) || p.cvText.trim().length >= 40;
}

export function parsePendingSkills(raw: string | null, now = Date.now()): PendingSkills | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    const saved = Date.parse(p?.savedAt);
    if (!Number.isFinite(saved) || now - saved > MAX_AGE_MS) return null;
    const skills = Array.isArray(p.skills) ? p.skills.filter((s: unknown) => typeof s === "string").reduce(addSkill, [] as string[]) : [];
    const out: PendingSkills = {
      skills,
      linkedinUrl: typeof p.linkedinUrl === "string" ? cleanLinkedinUrl(p.linkedinUrl) : "",
      cvText: typeof p.cvText === "string" ? p.cvText.trim().slice(0, CV_MAX) : "",
      territoryId: typeof p.territoryId === "string" ? p.territoryId : null,
      territoryName: typeof p.territoryName === "string" ? p.territoryName : null,
      savedAt: p.savedAt,
      saved: p.saved === true,
    };
    return hasSomething(out) ? out : null;
  } catch {
    return null;
  }
}

export function readPendingSkills(): PendingSkills | null {
  try { return parsePendingSkills(localStorage.getItem(KEY)); } catch { return null; }
}

export function savePendingSkills(p: Omit<PendingSkills, "savedAt"> & { savedAt?: string }): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...p, savedAt: p.savedAt ?? new Date().toISOString() })); } catch { /* rien */ }
}

export function clearPendingSkills(): void {
  try { localStorage.removeItem(KEY); } catch { /* rien */ }
}

/** Les compétences déjà enregistrées par la personne ne sont pas recréées (même libellé, casse ignorée). */
export function newSkills(typed: string[], existing: string[]): string[] {
  const have = new Set(existing.map((s) => s.trim().toLowerCase()));
  return typed.filter((s) => !have.has(s.trim().toLowerCase()));
}
