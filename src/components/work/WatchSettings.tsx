import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lock, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AssistantWatch } from "@/lib/assistantWatch";

/**
 * Réglages d'une veille que l'assistant fait déjà passer (PA, 28/12 : ne plus proposer de brancher l'agent, c'est
 * fait ; proposer plutôt le paramétrage). L'assistant relit sources, quêtes et notes à chaque passage (get_watch),
 * donc un changement ici vaut dès le prochain passage, sans recopier la consigne.
 */
export function WatchSettings({ watch, nameOf, onUpdate }: {
  watch: AssistantWatch;
  nameOf: (key: string) => string;
  onUpdate: (patch: Partial<AssistantWatch>) => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [other, setOther] = useState(watch.other_sources ?? "");
  const validUrl = /^https:\/\/[^\s.]+\.[^\s]+$/.test(url.trim());
  const addSource = () => {
    const u = url.trim();
    if (!validUrl || watch.sources.some((s) => s.url === u)) return;
    onUpdate({ sources: [...watch.sources, { url: u }] });
    setUrl("");
  };
  // Une veille sans guilde doit garder au moins une quête (contrainte de la table).
  const canRemoveQuest = !!watch.guild_id || watch.quest_ids.length > 1;

  return (
    <div className="space-y-3 rounded-lg bg-muted/40 p-3">
      <div className="space-y-1.5">
        <p className="text-xs font-medium">{t("assistantTab.watches.settings.followed")}</p>
        <ul className="flex flex-wrap gap-1.5">
          {watch.guild_id && <li className="rounded-full border border-border bg-background px-2.5 py-1 text-xs">{nameOf(`g:${watch.guild_id}`)}</li>}
          {watch.quest_ids.map((q) => (
            <li key={q} className="inline-flex items-center gap-1 rounded-full border border-border bg-background py-1 pl-2.5 pr-1 text-xs">
              <span className="max-w-[16rem] truncate">{nameOf(`q:${q}`)}</span>
              {canRemoveQuest && (
                <button type="button" className="rounded-full p-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={t("assistantTab.watches.settings.removeQuest", { name: nameOf(`q:${q}`) })}
                  onClick={() => onUpdate({ quest_ids: watch.quest_ids.filter((x) => x !== q) })}><X className="h-3 w-3" /></button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium">{t("assistantTab.watches.settings.sources")}</p>
        {watch.sources.length > 0 && (
          <ul className="space-y-1">
            {watch.sources.map((s) => (
              <li key={s.url} className="flex items-center gap-2 text-xs">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-primary underline">{s.label || s.url.replace(/^https:\/\//, "")}</a>
                <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={t("assistantTab.watches.settings.removeSource")}
                  onClick={() => onUpdate({ sources: watch.sources.filter((x) => x.url !== s.url) })}><X className="h-3.5 w-3.5" /></Button>
              </li>
            ))}
          </ul>
        )}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addSource(); }}>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" className="h-9 text-sm"
            aria-label={t("assistantTab.watches.settings.addSource")} />
          <Button type="submit" size="sm" variant="outline" className="h-9 shrink-0 gap-1" disabled={!validUrl || watch.sources.length >= 40}>
            <Plus className="h-3.5 w-3.5" />{t("assistantTab.watches.settings.add")}
          </Button>
        </form>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`watch-other-${watch.id}`} className="flex items-center gap-1 text-xs font-medium"><Lock className="h-3 w-3" />{t("assistantTab.watches.settings.other")}</label>
        <Textarea id={`watch-other-${watch.id}`} rows={2} maxLength={1000} value={other} className="text-sm"
          placeholder={t("assistantTab.watches.settings.otherPlaceholder")}
          onChange={(e) => setOther(e.target.value)}
          onBlur={() => { const v = other.trim() || null; if (v !== (watch.other_sources ?? null)) onUpdate({ other_sources: v }); }} />
      </div>
      <p className="text-[11px] text-muted-foreground">{t("assistantTab.watches.settings.liveHint")}</p>
    </div>
  );
}
