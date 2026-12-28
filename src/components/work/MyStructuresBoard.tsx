import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePendingActions } from "@/hooks/usePendingActions";
import { pendingHref } from "@/lib/pendingActions";
import { groupStructures, isAdminRole, pendingFor, type StructureGroup, type StructureItem } from "@/lib/structureBoard";
import guildPattern from "@/assets/patterns/guild-pattern.jpg";
import companyPattern from "@/assets/patterns/company-pattern.jpg";

/**
 * Mon espace › Structures (PA, 28/12) : lignes compactes avec le logo, ce qui attend la personne dans chaque structure
 * (candidatures, liens, badges… depuis `home_pending_actions()`), un menu de raccourcis pour les admins, et les
 * structures dont elle est seulement membre repliées quand elles sont nombreuses.
 */
export function MyStructuresBoard({ userId, teams, typeLabel }: { userId: string; teams: any[]; typeLabel: (type: "guild" | "company") => string }) {
  const { t } = useTranslation();
  const { data: actions } = usePendingActions(userId);

  const items: StructureItem[] = teams.flatMap((item) => {
    const type: "guild" | "company" = item._type === "guild" ? "guild" : "company";
    const id = type === "guild" ? item.guild_id : item.companyId;
    const name = type === "guild" ? item.guilds?.name : item.company?.name;
    if (!id || !name) return [];
    return [{ type, id, name, logo: (type === "guild" ? item.guilds?.logo_url : item.company?.logo_url) ?? null, role: item.role ?? null, pending: pendingFor(type, id, actions) }];
  });
  const groups = groupStructures(items);

  const shortcuts = (s: StructureItem) => s.type === "guild"
    ? [{ to: `/guilds/${s.id}/settings`, label: t("work.shortcuts.settings") }]
    : [
      { to: `/companies/${s.id}/settings`, label: t("work.shortcuts.settings") },
      { to: `/companies/${s.id}?tab=partnerships`, label: t("work.shortcuts.partners") },
      { to: `/organizations/${s.id}/next-steps`, label: t("work.shortcuts.nextSteps") },
      { to: "/ecosystem?tab=funding", label: t("work.shortcuts.funding") },
    ];

  const row = (s: StructureItem) => {
    const route = s.type === "guild" ? `/guilds/${s.id}` : `/companies/${s.id}`;
    return (
      <li key={`${s.type}-${s.id}`} className="px-3 py-2.5">
        <div className="flex items-center gap-3">
          <Link to={route} className="flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <img src={s.logo || (s.type === "guild" ? guildPattern : companyPattern)} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover bg-muted" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground hover:text-primary">{s.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {[typeLabel(s.type), s.role ? t(`work.roles.${isAdminRole(s.role) ? "admin" : "member"}`) : null].filter(Boolean).join(" · ")}
              </span>
            </span>
          </Link>
          {isAdminRole(s.role) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={t("work.shortcuts.menu", { name: s.name })}>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {shortcuts(s).map((l) => <DropdownMenuItem key={l.to} asChild><Link to={l.to}>{l.label}</Link></DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {s.pending.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5 pl-[3.25rem]">
            {s.pending.map((a) => (
              <li key={a.kind}>
                <Link to={pendingHref(a)} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {t(`homePending.kinds.${a.kind}`, { count: a.total })}<ChevronRight className="h-3 w-3" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  const block = (g: StructureGroup) => {
    const header = (
      <span className="flex items-center gap-2">
        <span className="text-sm font-semibold text-foreground">{t(`work.structureGroups.${g.key}`)}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{g.items.length}</span>
      </span>
    );
    const list = <ul className="divide-y divide-border rounded-xl border border-border bg-card">{g.items.map(row)}</ul>;
    if (g.collapsed) {
      return (
        <details key={g.key} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 py-1 [&::-webkit-details-marker]:hidden">
            {header}<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-2">{list}</div>
        </details>
      );
    }
    return <section key={g.key} className="space-y-2"><h3>{header}</h3>{list}</section>;
  };

  return <div className="space-y-5">{groups.map(block)}</div>;
}
