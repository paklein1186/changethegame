import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Copy, DoorOpen, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { joinPath, parseReturnSites } from "@/lib/joinGuild";

/** Textes et adresse de la page « Je veux rejoindre … » de la guilde. */
export function GuildJoinPageSettings({ guild, guildId }: { guild: any; guildId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [title, setTitle] = useState<string>(guild.join_page?.title ?? "");
  const [intro, setIntro] = useState<string>(guild.join_page?.intro ?? "");
  const [sites, setSites] = useState<string>((guild.join_page?.return_sites ?? []).join("\n"));
  const [busy, setBusy] = useState(false);
  const url = `${window.location.origin}${joinPath(guildId)}`;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const return_sites = parseReturnSites(sites);
    setSites(return_sites.join("\n"));
    const { error } = await supabase.from("guilds").update({ join_page: { title: title.trim(), intro: intro.trim(), return_sites } } as any).eq("id", guildId);
    setBusy(false);
    if (error) { toast({ title: t("joinPageSettings.failed"), description: error.message, variant: "destructive" }); return; }
    toast({ title: t("joinPageSettings.saved") });
    qc.invalidateQueries({ queryKey: ["guild-settings", guildId] });
    qc.invalidateQueries({ queryKey: ["join-guild", guildId] });
  };
  const copy = () => navigator.clipboard.writeText(url).then(() => toast({ title: t("joinPageSettings.copied") }), () => toast({ title: url }));

  return (
    <form onSubmit={save} className="space-y-4">
      <header>
        <h3 className="flex items-center gap-2 font-semibold"><DoorOpen className="h-4 w-4" /> {t("joinPageSettings.title")}</h3>
        <p className="text-sm text-muted-foreground">{t("joinPageSettings.hint")}</p>
      </header>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" asChild><Link to={joinPath(guildId)} target="_blank"><ExternalLink className="mr-1.5 h-3.5 w-3.5" />{t("joinPageSettings.see")}</Link></Button>
        <Button type="button" size="sm" variant="outline" onClick={copy}><Copy className="mr-1.5 h-3.5 w-3.5" />{t("joinPageSettings.copy")}</Button>
      </div>
      <div className="space-y-1">
        <Label htmlFor="join-page-title" className="text-xs">{t("joinPageSettings.pageTitle")}</Label>
        <Input id="join-page-title" value={title} maxLength={120} placeholder={t("joinGuild.title", { guild: guild.name })} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="join-page-intro" className="text-xs">{t("joinPageSettings.intro")}</Label>
        <Textarea id="join-page-intro" value={intro} maxLength={1500} rows={4} onChange={(e) => setIntro(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="join-page-sites" className="text-xs">{t("joinPageSettings.returnSites")}</Label>
        <Textarea id="join-page-sites" value={sites} maxLength={1000} rows={2} onChange={(e) => setSites(e.target.value)} />
        <p className="text-xs text-muted-foreground">{t("joinPageSettings.returnSitesHint")}</p>
      </div>
      <Button type="submit" size="sm" disabled={busy}>{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t("joinPageSettings.save")}</Button>
    </form>
  );
}
