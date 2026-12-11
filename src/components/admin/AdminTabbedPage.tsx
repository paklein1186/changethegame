import { type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useUserRoles } from "@/lib/admin";

export type AdminTab = { key: string; label: string; element: ReactNode; superadminOnly?: boolean };

/** Onglet affiché : celui de `?tab=` s'il existe et est permis, sinon le premier. */
export function pickAdminTab(tabs: Pick<AdminTab, "key" | "superadminOnly">[], requested: string | null, isSuperAdmin: boolean) {
  const allowed = tabs.filter((t) => !t.superadminOnly || isSuperAdmin);
  return allowed.find((t) => t.key === requested)?.key ?? allowed[0]?.key ?? null;
}

/**
 * Page d'administration qui réunit plusieurs anciennes pages en onglets (lot 3 de l'audit du 11/12) : l'onglet
 * suit `?tab=`, que les anciennes adresses remplissent en redirigeant. Chaque onglet garde le titre de sa page.
 */
export function AdminTabbedPage({ tabs }: { tabs: AdminTab[] }) {
  const currentUser = useCurrentUser();
  const { isSuperAdmin } = useUserRoles(currentUser.id);
  const [params, setParams] = useSearchParams();
  const visible = tabs.filter((t) => !t.superadminOnly || isSuperAdmin);
  const active = pickAdminTab(tabs, params.get("tab"), isSuperAdmin);
  const select = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === visible[0]?.key) next.delete("tab"); else next.set("tab", key);
    setParams(next, { replace: true });
  };
  return (
    <div className="space-y-6">
      {visible.length > 1 && (
        <Tabs value={active ?? undefined} onValueChange={select}>
          <TabsList>
            {visible.map((t) => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      )}
      {visible.find((t) => t.key === active)?.element}
    </div>
  );
}
