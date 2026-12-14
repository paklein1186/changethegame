import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { capabilityLabel, groupCapabilities } from "@/lib/capabilityText";
import { topSectors } from "@/lib/capabilitySectors";
import { sectorNoteText, type SectorNote } from "@/lib/sectorNotes";
import { translateTopicName } from "@/lib/entityLabels";
import { useTopics } from "@/hooks/useSupabaseData";

const SHOWN_SKILLS = 3;

/**
 * Aperçu du profil (PA, 2026-12-14) : les 2-3 secteurs les plus fournis, avec leur phrase et quelques compétences ;
 * « Voir toutes les compétences » ouvre l'onglet Compétences et services, qui garde la liste complète. Secteurs
 * validés et compétences confirmées seulement, pour tout le monde, la personne comprise : c'est ce que voient les autres.
 */
export function ProfileTopSectors({ userId, onSeeAll }: { userId: string; onSeeAll: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { data } = useQuery({
    queryKey: ["profile-top-sectors", userId],
    queryFn: async () => {
      const caps = await (supabase as any).from("capabilities")
        .select("id, label, label_i18n, status, is_domain, sector_topic_id, sector_confirmed")
        .eq("owner_type", "profile").eq("owner_id", userId).eq("status", "confirmed");
      // Base sans secteurs : pas d'aperçu.
      if (caps.error) return { caps: [], notes: [] as SectorNote[] };
      const notes = await (supabase as any).from("capability_sector_notes")
        .select("topic_id, description, description_i18n, status").eq("owner_type", "profile").eq("owner_id", userId).eq("status", "confirmed");
      return { caps: (caps.data ?? []).filter((c: any) => !c.is_domain), notes: (notes.data ?? []) as SectorNote[] };
    },
    enabled: !!userId,
    staleTime: 60_000,
  });
  const { data: topics } = useTopics();
  const skills = groupCapabilities(data?.caps ?? [], lang);
  const top = topSectors(skills, 3);
  if (!top.length) return null;
  const sectorName = (id: string) => {
    const topic = (topics ?? []).find((x: any) => x.id === id);
    return topic ? translateTopicName(topic.name, t) : "";
  };

  return (
    <section aria-labelledby="profile-top-sectors">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="profile-top-sectors" className="font-display font-semibold">{t("profileTopSectors.title")}</h3>
        <Button size="sm" variant="ghost" className="gap-1 text-xs" onClick={onSeeAll}>
          {t("profileTopSectors.seeAll", { count: skills.length })}<ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {top.map((g) => {
          const note = (data?.notes ?? []).find((n) => n.topic_id === g.sectorId);
          const more = g.items.length - SHOWN_SKILLS;
          return (
            <button key={g.sectorId} type="button" onClick={onSeeAll}
              className="rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/30">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-display text-sm font-semibold">{sectorName(g.sectorId!)}</h4>
                <span className="text-[11px] tabular-nums text-muted-foreground">{t("capabilities.sectors.count", { count: g.items.length })}</span>
              </div>
              {note && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{sectorNoteText(note, lang)}</p>}
              <ul className="mt-2 space-y-0.5">
                {g.items.slice(0, SHOWN_SKILLS).map((c) => (
                  <li key={c.id} className="flex gap-1.5 text-xs leading-snug">
                    <span aria-hidden className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-primary/60" />{capabilityLabel(c, lang)}
                  </li>
                ))}
              </ul>
              {more > 0 && <p className="mt-1 text-[11px] text-primary">{t("profileTopSectors.more", { count: more })}</p>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
