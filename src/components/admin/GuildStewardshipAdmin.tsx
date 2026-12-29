import { EntityStewardshipAdmin, GUILD_STEWARDSHIP } from "@/components/admin/EntityStewardshipAdmin";

/** Admin › Guildes › « Fiches que je tiens » : cocher les guildes à laisser reprendre (passées à Pi). */
export function GuildStewardshipAdmin() {
  return <EntityStewardshipAdmin kind={GUILD_STEWARDSHIP} />;
}
