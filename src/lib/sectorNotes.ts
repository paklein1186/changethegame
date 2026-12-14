/**
 * Une phrase par secteur (PA, 2026-12-13, migration 20270117110000_capability_sectors_only.sql) : ce que la personne
 * propose dans un secteur, au-dessus de ses compétences précises. Écrite par elle, ou proposée par son assistant
 * (`proposed`) et visible d'elle seule tant qu'elle ne l'a pas validée.
 */
export interface SectorNote {
  topic_id: string;
  description: string;
  description_i18n?: Record<string, string> | null;
  status: "confirmed" | "proposed";
  source?: "manual" | "assistant" | "domain";
}

/** La phrase dans la langue de l'interface, sinon telle qu'elle a été écrite. */
export function sectorNoteText(note: Pick<SectorNote, "description" | "description_i18n">, lang: string): string {
  const code = lang.slice(0, 2);
  return (note.description_i18n?.[code] || note.description || "").trim();
}
