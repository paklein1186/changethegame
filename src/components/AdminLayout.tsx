import { useTranslation } from "react-i18next";
import { Navigate, Outlet, useLocation, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ChevronRight, Menu, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useUserRoles } from "@/lib/admin";
import { AppNav } from "@/components/AppNav";
import { useState } from "react";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { ADMIN_NAV, isAdminNavActive, SUPERADMIN_ROUTES } from "@/lib/adminNav";

export default function AdminLayout() {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { isAdmin, isSuperAdmin, isLoading: rolesLoading } = useUserRoles(currentUser.id);
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Wait for the roles query before deciding to redirect — otherwise every
  // hard navigation/refresh briefly sees isAdmin:false (query hasn't resolved
  // yet) and bounces a real admin straight back to "/".
  if (rolesLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  // Pages système : la navigation les cachait aux admins, l'adresse tapée à la main aussi désormais.
  if (!isSuperAdmin && SUPERADMIN_ROUTES.some((to) => isAdminNavActive(to, pathname))) {
    return <Navigate to="/admin" replace />;
  }

  const visibleClusters = ADMIN_NAV
    .map((g) => ({
      label: t(g.labelKey),
      icon: g.icon,
      items: g.items.filter((i) => !i.superadminOnly || isSuperAdmin).map((i) => ({ to: i.to, label: t(i.labelKey), icon: i.icon })),
    }))
    .filter((g) => g.items.length > 0);

  const isActive = (to: string) => isAdminNavActive(to, pathname);

  const sidebar = (
    <nav className="flex flex-col gap-1 py-4 px-3">
      {visibleClusters.map((cluster) => (
        <div key={cluster.label} className="mb-2">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold px-3 mb-1">
            {cluster.label}
          </p>
          {cluster.items.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm transition-colors",
                isActive(item.to)
                  ? "bg-primary text-primary-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <item.icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <AppNav />

      {/* Mobile top nav - horizontal scrollable chips */}
      <div className="lg:hidden sticky top-14 z-30 bg-card/95 backdrop-blur border-b border-border overflow-x-auto">
        <div className="flex items-center gap-1 px-2 py-2 min-w-max">
          {visibleClusters.map((cluster) => (
            <DropdownMenu key={cluster.label}>
              <DropdownMenuTrigger asChild>
                <button
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0",
                    cluster.items.some((i) => isActive(i.to))
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  )}
                >
                  <cluster.icon className="h-3.5 w-3.5" />
                  {cluster.label}
                  <ChevronRight className="h-3 w-3 rotate-90" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                {cluster.items.map((item) => (
                  <DropdownMenuItem key={item.to} asChild>
                    <Link
                      to={item.to}
                      className={cn(
                        "cursor-pointer",
                        isActive(item.to) && "bg-primary/10 font-medium"
                      )}
                    >
                      <item.icon className="h-3.5 w-3.5 mr-2" />
                      {item.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ))}
        </div>
      </div>

      <div className="flex flex-1">
        {/* Desktop sidebar */}
        <aside className="hidden lg:flex w-56 shrink-0 border-r border-border bg-card/50 overflow-y-auto sticky top-14 h-[calc(100vh-3.5rem)]">
          {sidebar}
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 overflow-x-auto">
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
