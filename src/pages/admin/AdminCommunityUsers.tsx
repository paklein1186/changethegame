import { useTranslation } from "react-i18next";
import { attachEmails } from "@/lib/profileEmails";
import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { SortableTableHead } from "@/components/ui/sortable-table-head";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Users, ExternalLink, Trash2, Loader2 } from "lucide-react";
import { SendOfficialMessageDialog } from "@/components/SendOfficialMessageDialog";
import { useToast } from "@/hooks/use-toast";
import { useTableSort } from "@/hooks/useTableSort";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useUserRoles } from "@/lib/admin";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { matchesSearch } from "@/lib/searchText";
import { UseCaseCoverageCard } from "@/components/admin/UseCaseCoverageCard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AccountDeletionBlockerList } from "@/components/settings/AccountDeletionSection";
import type { AccountDeletionBlocker } from "@/lib/accountDeletion";
import { callFunction } from "@/lib/callFunction";

export default function AdminCommunityUsers() {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ name: string; blockers: AccountDeletionBlocker[] } | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();
  // Écrire au nom de la plateforme est réservé aux superadmins (la base refuse les autres).
  const currentUser = useCurrentUser();
  const { isSuperAdmin } = useUserRoles(currentUser.id);

  const { data: profiles = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-community-users"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("user_id, name, avatar_url, role, xp, contribution_index, created_at")
        .order("created_at", { ascending: false });
      // Une lecture qui échoue n'est pas une liste vide : l'écran le dit.
      if (error) throw error;
      return attachEmails(data);
    },
  });

  const filtered = profiles.filter(
    (p) =>
      !search ||
      matchesSearch(p.name, search) ||
      matchesSearch(p.email, search)
  );

  const { sorted, sort, toggle } = useTableSort(filtered);

  // Même chemin que « Supprimer mon compte » (admin-delete-user → _shared/account-deletion.ts) : s'il reste quelque
  // chose à régler, la fonction répond 409 avec la liste, affichée ici.
  const handleDeleteUser = async (userId: string, userName: string) => {
    setDeletingId(userId);
    try {
      const result = await callFunction<{ success: boolean }>("admin-delete-user", { userId });
      if (!result.error) {
        toast({ title: `User "${userName}" deleted successfully` });
        qc.invalidateQueries({ queryKey: ["admin-community-users"] });
        return;
      }
      const raw = (result.error.body as { blockers?: unknown } | null)?.blockers;
      if (result.error.code === "blocked" && Array.isArray(raw)) {
        setBlocked({ name: userName, blockers: raw as AccountDeletionBlocker[] });
        return;
      }
      const description = result.error.code === "auth_delete_failed"
        ? t("accountDeletion.authFailed")
        : result.error.message ?? undefined;
      toast({ title: t("uiAdminCommunityUsers.failedToDeleteUser"), description, variant: "destructive" });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Users className="h-6 w-6 text-primary" /> {t("uiAdminCommunityUsers.users")}
      </h2>
      <UseCaseCoverageCard />
      <Input
        placeholder={t("uiAdminCommunityUsers.searchByNameOrEmail")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />
      <div className="rounded-xl border border-border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead sortKey="name" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityUsers.name")}</SortableTableHead>
              <SortableTableHead sortKey="email" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityUsers.email")}</SortableTableHead>
              <SortableTableHead sortKey="role" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityUsers.role")}</SortableTableHead>
              <SortableTableHead sortKey="xp" currentKey={sort.key} direction={sort.direction} onSort={toggle} className="text-right">XP</SortableTableHead>
              <SortableTableHead sortKey="created_at" currentKey={sort.key} direction={sort.direction} onSort={toggle}>{t("uiAdminCommunityUsers.joined")}</SortableTableHead>
              <th className="h-12 px-4 w-20"></th>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((p) => (
              <TableRow key={p.user_id}>
                <TableCell className="font-medium">
                  <Link to={`/users/${p.user_id}`} className="text-primary hover:underline inline-flex items-center gap-1">
                    {p.name}
                    <ExternalLink className="h-3 w-3 opacity-50" />
                  </Link>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{p.email}</TableCell>
                <TableCell>
                  <Badge variant="secondary" className="capitalize text-xs">
                    {p.role?.toLowerCase().replace(/_/g, " ")}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">{p.xp}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(p.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    {isSuperAdmin && (
                      <SendOfficialMessageDialog
                        recipientUserId={p.user_id}
                        recipientName={p.name || "User"}
                        senderType="platform"
                      />
                    )}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive">
                          {deletingId === p.user_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t("uiAdminCommunityUsers.deleteUserPermanently")}</AlertDialogTitle>
                          <AlertDialogDescription>
                            {t("uiAdminCommunityUsers.thisWillRemove")} <strong>{p.name || p.email}</strong> {t("uiAdminCommunityUsers.fromTheAuthenticationSystemAndDatabase")}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t("uiAdminCommunityUsers.cancel")}</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDeleteUser(p.user_id, p.name || p.email || "User")}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            {t("uiAdminCommunityUsers.deletePermanently")}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin inline" />
                  ) : isError ? (
                    <span className="inline-flex items-center gap-3 text-destructive">
                      {t("uiAdminCommunityUsers.loadFailed")}
                      <Button variant="outline" size="sm" onClick={() => refetch()}>
                        {t("uiAdminCommunityUsers.retry")}
                      </Button>
                    </span>
                  ) : (
                    t("uiAdminCommunityUsers.noUsersFound")
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!blocked} onOpenChange={(o) => { if (!o) setBlocked(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("accountDeletion.adminBlockedTitle")}</DialogTitle>
            <DialogDescription>{blocked?.name} — {t("accountDeletion.adminBlockedIntro")}</DialogDescription>
          </DialogHeader>
          {blocked && <AccountDeletionBlockerList blockers={blocked.blockers} />}
          <Button variant="outline" onClick={() => setBlocked(null)}>{t("accountDeletion.close")}</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
