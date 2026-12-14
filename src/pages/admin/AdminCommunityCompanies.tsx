import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Building2, Shield } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SortableTableHead } from "@/components/ui/sortable-table-head";
import { Button } from "@/components/ui/button";
import { CompanyToGuildDialog } from "@/components/admin/CompanyToGuildDialog";
import { useAllCompanies } from "@/hooks/useEntityQueries";
import { useTableSort } from "@/hooks/useTableSort";

export default function AdminCommunityCompanies() {
  const { t } = useTranslation();
  const { data: allCompanies = [], isLoading } = useAllCompanies();
  const { sorted, sort, toggle } = useTableSort(allCompanies);
  // Organisation à transformer en guilde (réseau, lieu, collectif) : l'aperçu s'ouvre avant toute écriture.
  const [converting, setConverting] = useState<{ id: string; name: string } | null>(null);

  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Building2 className="h-6 w-6 text-primary" /> {t("uiAdminCommunityCompanies.traditionalOrganizations")}
      </h2>
      <div className="rounded-xl border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead sortKey="name" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityCompanies.name")}</SortableTableHead>
              <SortableTableHead sortKey="sector" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityCompanies.sector")}</SortableTableHead>
              <SortableTableHead sortKey="size" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityCompanies.size")}</SortableTableHead>
              <TableHead className="text-right">{t("uiAdminCommunityCompanies.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">
                  <Link to={`/companies/${c.id}`} target="_blank" className="hover:text-primary">{c.name}</Link>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{c.sector ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{c.size ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" onClick={() => setConverting({ id: c.id, name: c.name })}>
                    <Shield className="mr-1 h-4 w-4" />{t("uiAdminCommunityCompanies.toGuild")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {!isLoading && allCompanies.length === 0 && (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-8">{t("uiAdminCommunityCompanies.noTraditionalOrganizations")}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {converting && (
        <CompanyToGuildDialog
          companyId={converting.id}
          companyName={converting.name}
          open
          onOpenChange={(o) => { if (!o) setConverting(null); }}
        />
      )}
    </div>
  );
}
