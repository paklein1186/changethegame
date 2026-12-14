import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Handshake, Landmark, MapPin, Network, Plus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { networkEntityPath, type NetworkPerson, type NetworkRole, type NetworkSection, type NetworkStructure } from "@/lib/guildNetwork";

const SECTION_ICONS: Record<NetworkSection, typeof Network> = {
  holder: Landmark, member: Network, partner: Handshake, territorial: MapPin, belongs_to: Building2,
};

function RoleChip({ role }: { role: NetworkRole }) {
  const { t } = useTranslation();
  const label = t(`guildNetwork.relations.${role.relation}`, { defaultValue: role.relation });
  if (!role.questId) return <Badge variant="outline" className="text-[10px] font-normal">{label}</Badge>;
  const text = role.via === "their_quest"
    ? t("guildNetwork.ofTheirQuest", { role: label.toLocaleLowerCase(), quest: role.questTitle ?? "" })
    : t("guildNetwork.forQuest", { role: label, quest: role.questTitle ?? "" });
  return (
    <Link to={`/quests/${role.questId}`} onClick={(e) => e.stopPropagation()}>
      <Badge variant="outline" className="text-[10px] font-normal hover:border-primary/40" title={role.unconfirmed ? t("questLinks.unconfirmedHint") : undefined}>
        {text}{role.unconfirmed && ` · ${t("guildNetwork.unconfirmed")}`}
      </Badge>
    </Link>
  );
}

/**
 * Onglet « Réseau » d'une guilde : les structures auxquelles elle est reliée, par section (structure porteuse, membres
 * du réseau, partenaires, soutiens territoriaux, réseaux dont elle fait partie). Une section vide ne s'affiche pas.
 */
export function GuildNetworkStructures({ guildId, isAdmin, sections }: {
  guildId: string; isAdmin: boolean; sections: { key: NetworkSection; items: NetworkStructure[] }[];
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const addAsMember = async (s: NetworkStructure) => {
    setBusy(`${s.type}:${s.id}`);
    try {
      const { data, error } = await (supabase as any).rpc("request_guild_link", {
        p_guild_id: guildId, p_entity_type: s.type, p_entity_id: s.id, p_link_type: "member",
      });
      if (error) throw error;
      toast.success(t(data === "validated" ? "guildNetwork.added" : "guildNetwork.requested", { name: s.name }));
      qc.invalidateQueries({ queryKey: ["guild-network", guildId] });
      qc.invalidateQueries({ queryKey: ["entity-links"] });
    } catch (e: any) {
      toast.error(t("guildNetwork.failed"), { description: e?.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {isAdmin && (
        <div className="flex justify-end">
          <Button asChild size="sm" variant="outline" className="gap-1">
            <Link to={`/guilds/${guildId}/settings?tab=partnerships`}><Plus className="h-3.5 w-3.5" />{t("guildNetwork.add")}</Link>
          </Button>
        </div>
      )}
      {sections.map(({ key, items }) => {
        const Icon = SECTION_ICONS[key];
        return (
          <section key={key} className="space-y-2">
            <h3 className="font-display font-semibold flex items-center gap-1.5">
              <Icon className="h-4 w-4 text-primary" /> {t(`guildNetwork.sections.${key}`)}
              <span className="text-sm font-normal text-muted-foreground">({items.length})</span>
            </h3>
            <ul className="grid gap-2 md:grid-cols-2">
              {items.map((s) => (
                <li key={`${s.type}:${s.id}`} className="rounded-lg border border-border bg-card p-3 space-y-2">
                  <Link to={networkEntityPath(s.type, s.id)} className="flex items-center gap-3 min-w-0 hover:text-primary">
                    <Avatar className="h-9 w-9 rounded-md">
                      <AvatarImage src={s.logoUrl ?? undefined} alt="" />
                      <AvatarFallback className="rounded-md text-xs">{s.name[0]}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium truncate">{s.name}</span>
                      <span className="block text-xs text-muted-foreground">{t(`entityLinks.entities.${s.type}`)}</span>
                    </span>
                  </Link>
                  <div className="flex flex-wrap gap-1">
                    {s.roles.filter((r) => r.relation !== "holder").map((r, i) => <RoleChip key={i} role={r} />)}
                    {s.toConfirm && <Badge variant="secondary" className="text-[10px] font-normal">{t("guildNetwork.toConfirm")}</Badge>}
                  </div>
                  {isAdmin && s.canJoinNetwork && (
                    <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" disabled={busy === `${s.type}:${s.id}`} onClick={() => addAsMember(s)}>
                      <UserPlus className="h-3.5 w-3.5" />{t("guildNetwork.addAsMember")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Les personnes engagées dans les quêtes de la guilde sans en être membres, avec leurs quêtes. */
export function GuildQuestPeople({ people }: { people: NetworkPerson[] }) {
  const { t } = useTranslation();
  if (people.length === 0) return null;
  return (
    <section className="space-y-2">
      <h4 className="text-sm font-semibold flex items-center gap-1.5">
        <Users className="h-4 w-4 text-primary" /> {t("guildNetwork.questPeople", { count: people.length })}
      </h4>
      <div className="grid gap-3 md:grid-cols-2">
        {people.map((p) => (
          <div key={p.userId} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
            <Link to={`/users/${p.userId}`} className="shrink-0">
              <Avatar className="h-10 w-10"><AvatarImage src={p.avatarUrl ?? undefined} /><AvatarFallback>{p.name[0]}</AvatarFallback></Avatar>
            </Link>
            <div className="min-w-0">
              <Link to={`/users/${p.userId}`} className="text-sm font-medium hover:text-primary">{p.name}</Link>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {p.quests.map((q) => (
                  <Link key={q.id} to={`/quests/${q.id}`}>
                    <Badge variant="outline" className="text-[10px] font-normal hover:border-primary/40">{t("guildNetwork.inQuest", { quest: q.title })}</Badge>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
