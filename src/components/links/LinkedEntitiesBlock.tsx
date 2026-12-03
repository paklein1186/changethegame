import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Network } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useEntityLinks } from "@/hooks/useEntityLinks";
import { entityPath, linkState } from "@/lib/entityLinks";

/** Page publique d'une guilde ou d'une organisation : ses liens validés et en cours. Rien si elle n'en a pas. */
export function LinkedEntitiesBlock({ entityType, entityId }: { entityType: "GUILD" | "COMPANY"; entityId: string }) {
  const { t } = useTranslation();
  const { data = [] } = useEntityLinks(entityType, entityId);
  const links = data.filter((l) => linkState(l) === "validated");
  const groups = [
    { key: "inside", items: links.filter((l) => l.side === "guild") },
    { key: "belongsTo", items: links.filter((l) => l.side === "entity") },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      {groups.map((group) => (
        <section key={group.key}>
          <h3 className="font-display font-semibold mb-2 flex items-center gap-1.5">
            <Network className="h-4 w-4 text-primary" /> {t(`entityLinks.${group.key}`)}
          </h3>
          <ul className="flex flex-wrap gap-2">
            {group.items.map((l) => (
              <li key={l.id}>
                <Link to={entityPath(l.other.type, l.other.id)} className="flex items-center gap-2 rounded-lg border border-border bg-card p-2 pr-3 hover:border-primary/30 transition-colors">
                  <Avatar className="h-7 w-7 rounded-md">
                    <AvatarImage src={l.other.logo_url ?? undefined} alt="" />
                    <AvatarFallback className="rounded-md text-xs">{l.other.name[0]}</AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-medium">{l.other.name}</span>
                  <span className="text-xs text-muted-foreground">{t(`entityLinks.types.${l.link_type}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
