import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Compass, Shuffle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { realLogo, guildInitials } from "@/lib/guildCard";
import { inspirationHref, inspirationReasons, pickInspirations, type Inspiration } from "@/lib/inspirations";

const SHOWN = 4;

/**
 * « Inspirations » : des quêtes et des guildes proches des siennes, dont on ne fait pas partie (PA, 2026-12-13).
 * Lues par `my_inspirations()` seulement ; caché quand il n'y a rien de proche.
 */
export function Inspirations({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 4294967296));
  const { data = [] } = useQuery({
    queryKey: ["my-inspirations", userId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("my_inspirations", { p_limit: 24 });
      if (error) throw error;
      return (data ?? []) as Inspiration[];
    },
    staleTime: 10 * 60_000,
  });
  const shown = useMemo(() => pickInspirations(data, seed, SHOWN), [data, seed]);
  if (!shown.length) return null;

  return (
    <section aria-labelledby="inspirations-title">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 id="inspirations-title" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Compass className="h-4 w-4 text-primary" />{t("inspirations.title")}
        </h2>
        {data.length > SHOWN && (
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSeed((s) => (s + 1) >>> 0)}
            title={t("inspirations.other")} aria-label={t("inspirations.other")}>
            <Shuffle className="h-4 w-4" />
          </Button>
        )}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{t("inspirations.subtitle")}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {shown.map((item) => {
          const picture = item.kind === "guild" ? realLogo(item.picture) : item.picture;
          return (
            <li key={`${item.kind}:${item.id}`}>
              <Link to={inspirationHref(item)} className="flex h-full gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40">
                {picture ? (
                  <img src={picture} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" />
                ) : (
                  <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold text-muted-foreground">
                    {guildInitials(item.name)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {t(`inspirations.kind.${item.kind}`)}{item.guild_name ? ` · ${item.guild_name}` : ""}
                  </p>
                  <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                  {item.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>}
                  <ul className="mt-1.5 flex flex-wrap gap-1">
                    {inspirationReasons(item).map(({ reason, labels }) => (
                      <li key={reason} className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                        {t(`inspirations.reason.${reason}`, { labels: labels.join(", ") })}
                      </li>
                    ))}
                  </ul>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
