import { useTranslation } from "react-i18next";
import { Shield } from "lucide-react";
import { AdminTabbedPage } from "@/components/admin/AdminTabbedPage";
import { GuildStewardshipAdmin } from "@/components/admin/GuildStewardshipAdmin";
import { GuildsTab } from "./tabs/ContentTabs";

export default function AdminCommunityGuilds() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold flex items-center gap-2">
        <Shield className="h-6 w-6 text-primary" /> {t("uiAdminCommunityGuilds.guilds")}
      </h2>
      <AdminTabbedPage tabs={[
        { key: "all", label: t("stewardship.tabAll"), element: <GuildsTab /> },
        { key: "intendance", label: t("stewardship.tab"), element: <GuildStewardshipAdmin /> },
      ]} />
    </div>
  );
}
