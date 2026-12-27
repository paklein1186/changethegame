import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Globe, Linkedin, Link2, Building2, Users, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PersonaType } from "@/lib/personaLabels";
import { getLabel } from "@/lib/personaLabels";
import { matchesSearch } from "@/lib/searchText";

export interface AffiliationLink {
  website: string;
  linkedin: string;
  other: string;
}

export interface ManualAffiliation {
  name: string;
  role: string;
}

interface Props {
  persona: PersonaType;
  links: AffiliationLink;
  onLinksChange: (links: AffiliationLink) => void;
  manualAffiliations: ManualAffiliation[];
  onAffiliationsChange: (affiliations: ManualAffiliation[]) => void;
  existingGuilds: Array<{ id: string; name: string; enable_membership?: boolean; euro_membership_enabled?: boolean }>;
  existingCompanies: Array<{ id: string; name: string }>;
  selectedEntityIds: string[];
  onToggleEntity: (id: string) => void;
}

export function AffiliationsStep({
  persona,
  links,
  onLinksChange,
  manualAffiliations,
  onAffiliationsChange,
  existingGuilds,
  existingCompanies,
  selectedEntityIds,
  onToggleEntity,
}: Props) {
  const { t } = useTranslation();
  const [entitySearch, setEntitySearch] = useState("");
  const guildLabel = getLabel("guild.label", persona);
  const companyLabel = getLabel("company.label", persona);

  const stepTitle =
    persona === "CREATIVE"
      ? t("commonText.affiliations.titleCreative")
      : persona === "IMPACT"
        ? t("commonText.affiliations.titleImpact")
        : t("commonText.affiliations.titleDefault");

  const addAffiliation = () => {
    onAffiliationsChange([...manualAffiliations, { name: "", role: "" }]);
  };

  const removeAffiliation = (index: number) => {
    onAffiliationsChange(manualAffiliations.filter((_, i) => i !== index));
  };

  const updateAffiliation = (index: number, field: keyof ManualAffiliation, value: string) => {
    const updated = [...manualAffiliations];
    updated[index] = { ...updated[index], [field]: value };
    onAffiliationsChange(updated);
  };

  const filteredEntities = [...existingGuilds.map(g => ({ ...g, type: "guild" as const })), ...existingCompanies.map(c => ({ ...c, type: "company" as const }))]
    .filter(e => !entitySearch || matchesSearch(e.name, entitySearch))
    .slice(0, 12);

  return (
    <div className="space-y-5 overflow-y-auto max-h-[500px] pr-1">
      <div>
        <h2 className="font-display text-2xl font-bold">{stepTitle} 🔗</h2>
        <p className="text-sm text-muted-foreground mt-1">
          {t("uiAffiliationsStep.whereCanWeLearnMoreAbout")}
        </p>
      </div>

      {/* Part A: Links */}
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          {t("uiAffiliationsStep.optionalAdd13LinksWe")} {persona === "CREATIVE" ? t("uiAffiliationsStep.skillSessions") : "services"} {t("uiAffiliationsStep.youCouldOfferYouWillBe")}
        </p>

        <div>
          <label className="text-sm font-medium mb-1 flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5" /> {t("uiAffiliationsStep.websitePortfolio")}
          </label>
          <Input
            value={links.website}
            onChange={(e) => onLinksChange({ ...links, website: e.target.value })}
            placeholder="https://yoursite.com"
            maxLength={500}
          />
        </div>

        <div>
          <label className="text-sm font-medium mb-1 flex items-center gap-1.5">
            <Linkedin className="h-3.5 w-3.5" /> LinkedIn
          </label>
          <Input
            value={links.linkedin}
            onChange={(e) => onLinksChange({ ...links, linkedin: e.target.value })}
            placeholder="https://linkedin.com/in/…"
            maxLength={500}
          />
        </div>

        <div>
          <label className="text-sm font-medium mb-1 flex items-center gap-1.5">
            <Link2 className="h-3.5 w-3.5" /> {t("uiAffiliationsStep.otherLinkInstagramGithubPortfolio")}
          </label>
          <Input
            value={links.other}
            onChange={(e) => onLinksChange({ ...links, other: e.target.value })}
            placeholder="https://instagram.com/… or github.com/…"
            maxLength={500}
          />
        </div>
      </div>

      {/* Part B: Manual affiliations */}
      <div className="space-y-3 pt-2 border-t border-border">
        <div>
          <p className="text-sm font-medium">
            {t("uiAffiliationsStep.areYouAlreadyPartOfAny")} {persona === "CREATIVE" ? t("uiAffiliationsStep.traditionalOrganizationCollectiveOrStudio") : t("uiAffiliationsStep.traditionalOrganizationGuildOrCollective")}?
          </p>
        </div>

        {manualAffiliations.map((aff, i) => (
          <div key={i} className="flex gap-2 items-start">
            <div className="flex-1 space-y-1.5">
              <Input
                value={aff.name}
                onChange={(e) => updateAffiliation(i, "name", e.target.value)}
                placeholder={persona === "CREATIVE" ? t("uiAffiliationsStep.studioCollectiveName") : t("uiAffiliationsStep.organizationName")}
                maxLength={200}
              />
              <Input
                value={aff.role}
                onChange={(e) => updateAffiliation(i, "role", e.target.value)}
                placeholder={t("uiAffiliationsStep.yourRoleThere")}
                maxLength={100}
              />
            </div>
            <Button variant="ghost" size="icon" className="shrink-0 mt-1" onClick={() => removeAffiliation(i)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}

        <Button variant="outline" size="sm" onClick={addAffiliation} className="gap-1">
          <Plus className="h-3.5 w-3.5" /> {t("uiAffiliationsStep.addAffiliation")}
        </Button>
      </div>

      {/* Part C: Search existing entities */}
      <div className="space-y-3 pt-2 border-t border-border">
        <p className="text-sm font-medium">
          {t("uiAffiliationsStep.searchForYour")} {guildLabel.toLowerCase()} {t("commonText.or")} {companyLabel.toLowerCase()} {t("uiAffiliationsStep.onThePlatform")}
        </p>
        <Input
          value={entitySearch}
          onChange={(e) => setEntitySearch(e.target.value)}
          placeholder={t("uiAffiliationsStep.searchByName")}
          maxLength={100}
        />
        {filteredEntities.length > 0 && (
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
            {filteredEntities.map((e) => (
              <button
                key={e.id}
                onClick={() => onToggleEntity(e.id)}
                className={cn(
 "px-3 py-1.5 rounded-full border text-xs font-medium transition-all flex items-center gap-1",
                  selectedEntityIds.includes(e.id)
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:border-primary/40"
                )}
              >
                {e.type === "guild" ? <Users className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                {e.name}
              </button>
            ))}
          </div>
        )}
        {(() => {
          const withMembership = existingGuilds.filter(
            (g) => selectedEntityIds.includes(g.id) && (g.euro_membership_enabled || g.enable_membership),
          );
          if (!withMembership.length) return null;
          return (
            <p className="text-xs text-muted-foreground rounded-md border border-border bg-muted/30 p-2.5">
              {withMembership.map((g) => g.name).join(", ")}{" "}
              {withMembership.length > 1 ? "proposent" : "propose"} une adhésion avec cotisation. En rejoignant, vous êtes
              d'abord observateur ; vous pourrez devenir adhérent depuis la page de la guilde.
            </p>
          );
        })()}
      </div>

      <p className="text-xs text-muted-foreground italic">
        {t("uiAffiliationsStep.weOnlyUseYourLinksTo")}
      </p>
    </div>
  );
}
