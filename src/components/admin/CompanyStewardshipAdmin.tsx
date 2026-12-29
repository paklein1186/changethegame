import { COMPANY_STEWARDSHIP, EntityStewardshipAdmin } from "@/components/admin/EntityStewardshipAdmin";

/** Admin › Organisations › « Fiches que je tiens » : cocher les organisations à laisser reprendre (PA, 2026-12-29). */
export function CompanyStewardshipAdmin() {
  return <EntityStewardshipAdmin kind={COMPANY_STEWARDSHIP} />;
}
