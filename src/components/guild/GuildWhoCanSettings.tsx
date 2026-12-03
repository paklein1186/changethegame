import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { patchGuildFeatures } from "@/lib/guildFeatures";

type Features = { discussionTab?: boolean; discussionAccess?: string; discussionPostPermission?: string; decisionProposerRole?: string };

/**
 * « Qui peut… » : les règles d'action d'une guilde réunies dans un seul tableau. Chaque ligne garde la colonne où elle
 * était enregistrée (`features_config` ou `members_only_*`). Les règles « adhérents à jour » suivent `guildDuesGate` à
 * l'écran ; pour les quêtes et les événements, la base les impose aussi (`guild_members_only_allows`).
 * Qui voit les quêtes se règle juste en dessous (GuildQuestAccessSettings), avec ses niveaux.
 */
type WhoCanGuild = {
  id: string; features_config?: unknown; members_only_voting?: boolean | null; members_only_quests?: boolean | null;
  members_only_events?: boolean | null; euro_membership_enabled?: boolean | null; enable_membership?: boolean | null;
};

export function GuildWhoCanSettings({ guild }: { guild: WhoCanGuild }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const saved = (guild.features_config && typeof guild.features_config === "object" ? guild.features_config : {}) as Features;
  const [discussionAccess, setDiscussionAccess] = useState(saved.discussionAccess || "members");
  const [discussionPost, setDiscussionPost] = useState(saved.discussionPostPermission || "MEMBER");
  const [proposer, setProposer] = useState(saved.decisionProposerRole || "ADMIN");
  const [voting, setVoting] = useState(guild.members_only_voting ? "ADHERENTS" : "MEMBERS");
  const [quests, setQuests] = useState(guild.members_only_quests ? "ADHERENTS" : "MEMBERS");
  const [events, setEvents] = useState(guild.members_only_events ? "ADHERENTS" : "MEMBERS");
  const hasDues = !!(guild.euro_membership_enabled || guild.enable_membership);
  const [saving, setSaving] = useState(false);
  const discussionOn = saved.discussionTab !== false;

  const save = async () => {
    setSaving(true);
    const { error } = await patchGuildFeatures(guild.id, {
      discussionAccess, discussionPostPermission: discussionPost, decisionProposerRole: proposer,
    });
    const { error: votingError } = error ? { error: null }
      : await supabase.from("guilds").update({
        members_only_voting: voting === "ADHERENTS", members_only_quests: quests === "ADHERENTS", members_only_events: events === "ADHERENTS",
      }).eq("id", guild.id);
    setSaving(false);
    if (error || votingError) { toast.error(t("guildWhoCan.saveFailed"), { description: (error ?? votingError)?.message }); return; }
    toast.success(t("guildWhoCan.saved"));
    qc.invalidateQueries({ queryKey: ["guild-settings", guild.id] });
    qc.invalidateQueries({ queryKey: ["guild", guild.id] });
  };

  const rows: { key: string; value: string; set: (v: string) => void; options: string[]; disabled?: boolean; hint?: string }[] = [
    { key: "seeDiscussion", value: discussionAccess, set: setDiscussionAccess, options: ["public", "members"], disabled: !discussionOn,
      hint: discussionOn ? undefined : t("guildWhoCan.discussionOff") },
    { key: "postDiscussion", value: discussionPost, set: setDiscussionPost, options: ["MEMBER", "ADMIN"], disabled: !discussionOn },
    { key: "proposeDecisions", value: proposer, set: setProposer, options: ["MEMBER", "ADMIN"] },
    { key: "createQuests", value: quests, set: setQuests, options: ["MEMBERS", "ADHERENTS"] },
    { key: "createEvents", value: events, set: setEvents, options: ["MEMBERS", "ADHERENTS"] },
    { key: "vote", value: voting, set: setVoting, options: ["MEMBERS", "ADHERENTS"] },
  ];

  return (
    <section className="space-y-3" aria-labelledby="who-can-title">
      <div>
        <h2 id="who-can-title" className="text-base font-semibold">{t("guildWhoCan.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("guildWhoCan.hint")}</p>
        {!hasDues && <p className="text-xs text-muted-foreground">{t("guildWhoCan.noDues")}</p>}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-border first:border-t-0">
                <th scope="row" className="px-4 py-3 text-left font-medium align-top">
                  {t(`guildWhoCan.rows.${row.key}`)}
                  {row.hint && <span className="block text-xs font-normal text-muted-foreground">{row.hint}</span>}
                </th>
                <td className="px-4 py-2 text-right align-top">
                  <Select value={row.value} onValueChange={row.set} disabled={row.disabled || saving}>
                    <SelectTrigger className="ml-auto h-9 w-56" aria-label={t(`guildWhoCan.rows.${row.key}`)}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {row.options.map((o) => <SelectItem key={o} value={o}>{t(`guildWhoCan.options.${o}`)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button size="sm" onClick={save} disabled={saving}>
        {saving ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1 h-3.5 w-3.5" />}{t("guildWhoCan.save")}
      </Button>
    </section>
  );
}
