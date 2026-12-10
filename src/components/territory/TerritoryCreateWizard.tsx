import i18n from "@/i18n/config";
import { useTranslation } from "react-i18next";
/**
 * TerritoryCreateWizard.tsx
 * Multi-step wizard for creating a territory.
 * Steps: 1) Type selection  2) Location details + geocoding  3) Confirm
 * If "Bioregion" is selected, redirects to /create/bioregion.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { nominatimSearchUrl, placementFromOsm, type Placement } from "@/lib/territoryPlacement";
import { findExistingTerritory, findParentTerritory } from "@/lib/territoryLookup";
import { territoryName } from "@/lib/territoryName";
import {
  MapPin, Globe, TreePine, Mountain, Building2, Search,
  CheckCircle2, ArrowRight, ArrowLeft, Loader2, Sparkles, Leaf,
} from "lucide-react";

/* ── Territory types ── */
const TERRITORY_TYPES = [
  {
    id: "location",
    get label() { return i18n.t("uiTerritoryCreateWizard.location"); },
    get description() { return i18n.t("uiTerritoryCreateWizard.aTownCityRegionOrCountry"); },
    icon: MapPin,
    color: "text-blue-500 bg-blue-500/10",
  },
  {
    id: "bioregion",
    get label() { return i18n.t("uiTerritoryCreateWizard.bioregion"); },
    get description() { return i18n.t("uiTerritoryCreateWizard.anEcologicalBioregionWatershedEcoregion"); },
    icon: Leaf,
    color: "text-emerald-500 bg-emerald-500/10",
  },
];

/* ── Level options with explanations ── */
const LOCATION_LEVELS = [
  { value: "TOWN", get label() { return i18n.t("uiTerritoryCreateWizard.townCity"); }, get description() { return i18n.t("uiTerritoryCreateWizard.aMunicipalityOrUrbanArea"); } },
  { value: "PROVINCE", get label() { return i18n.t("uiTerritoryCreateWizard.provinceCounty"); }, get description() { return i18n.t("uiTerritoryCreateWizard.aSubRegionalAdministrativeDivision"); } },
  { value: "REGION", get label() { return i18n.t("uiTerritoryCreateWizard.regionState"); }, get description() { return i18n.t("uiTerritoryCreateWizard.aMajorSubNationalArea"); } },
  { value: "NATIONAL", get label() { return i18n.t("uiTerritoryCreateWizard.country"); }, get description() { return i18n.t("uiTerritoryCreateWizard.aSovereignNation"); } },
  { value: "CONTINENT", get label() { return i18n.t("uiTerritoryCreateWizard.continent"); }, get description() { return i18n.t("uiTerritoryCreateWizard.aContinentalLandmass"); } },
];

/* ── Granularity options with explanations ── */
const GRANULARITY_OPTIONS = [
  { value: "DISTRICT_OR_COMMUNE", get label() { return i18n.t("uiTerritoryCreateWizard.districtCommune"); }, get description() { return i18n.t("uiTerritoryCreateWizard.mostPreciseMatchesASpecificMunicipality"); } },
  { value: "NUTS3", get label() { return i18n.t("uiTerritoryCreateWizard.nuts3CountyLevel"); }, get description() { return i18n.t("uiTerritoryCreateWizard.europeanStatisticalUnitEGArrondissement"); } },
  { value: "NUTS2", get label() { return i18n.t("uiTerritoryCreateWizard.nuts2ProvinceLevel"); }, description: "European statistical unit — e.g. département, Regierungsbezirk" },
  { value: "NUTS1", get label() { return i18n.t("uiTerritoryCreateWizard.nuts1RegionLevel"); }, description: "European statistical unit — e.g. Länder, grandes régions" },
  { value: "COUNTRY", get label() { return i18n.t("uiTerritoryCreateWizard.country"); }, get description() { return i18n.t("uiTerritoryCreateWizard.nationalBoundary"); } },
  { value: "CUSTOM_PERIMETER", get label() { return i18n.t("uiTerritoryCreateWizard.customPerimeter"); }, get description() { return i18n.t("uiTerritoryCreateWizard.manuallyDefinedArea"); } },
];

/* ── Geocoding hook ── */
function useGeocode(query: string) {
  return useQuery<any[]>({
    queryKey: ["territory-wizard-geocode", query],
    enabled: query.length >= 3,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(nominatimSearchUrl(query, 5));
      if (!res.ok) return [];
      return res.json();
    },
  });
}

/* ── Step indicator ── */
function StepDots({ current, total }: { current: number; total: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 py-2">
      {Array.from({ length: total }, (_, i) => i + 1).map(n => (
        <div key={n} className="flex items-center gap-2">
          <div
            className={cn(
              "h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all",
              current > n
                ? "bg-primary border-primary text-primary-foreground"
                : current === n
                ? "bg-primary border-primary text-primary-foreground"
                : "bg-background border-border text-muted-foreground"
            )}
          >
            {current > n ? <CheckCircle2 className="h-3.5 w-3.5" /> : n}
          </div>
          {n < total && <div className={cn("h-0.5 w-8 rounded-full", current > n ? "bg-primary" : "bg-border")} />}
        </div>
      ))}
      <span className="ml-2 text-xs text-muted-foreground">{t("uiTerritoryCreateWizard.step")} {current} of {total}</span>
    </div>
  );
}

/* ── Main wizard ── */
interface TerritoryCreateWizardProps {
  open: boolean;
  onClose: () => void;
}

export function TerritoryCreateWizard({ open, onClose }: TerritoryCreateWizardProps) {
  const { t, i18n: i18nInstance } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [step, setStep] = useState(1);
  const [territoryType, setTerritoryType] = useState<"location" | "bioregion" | null>(null);

  // Step 2 — Location details
  const [name, setName] = useState("");
  const [level, setLevel] = useState("TOWN");
  const [granularity, setGranularity] = useState("DISTRICT_OR_COMMUNE");
  const [postalCode, setPostalCode] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGeo, setSelectedGeo] = useState<any>(null);
  const [showGeoResults, setShowGeoResults] = useState(false);
  const [description, setDescription] = useState("");

  // Geocoding
  const geocodeQuery = searchQuery || (postalCode && name ? `${postalCode} ${name}` : name);
  const { data: geoResults = [], isLoading: geoLoading } = useGeocode(geocodeQuery);
  const searchRef = useRef<HTMLInputElement>(null);

  // Reset on open
  useEffect(() => {
    if (open) {
      setStep(1);
      setTerritoryType(null);
      setName("");
      setLevel("TOWN");
      setGranularity("DISTRICT_OR_COMMUNE");
      setPostalCode("");
      setSearchQuery("");
      setSelectedGeo(null);
      setDescription("");
    }
  }, [open]);

  // Où ranger le territoire, et s'il existe déjà (même code officiel ou même nom au même niveau).
  const placement = selectedGeo ? placementFromOsm(selectedGeo, level) : null;
  const { data: placementCheck, isFetching: checkingPlacement } = useQuery({
    queryKey: ["territory-wizard-placement", selectedGeo?.place_id ?? null, level, name.trim()],
    enabled: open && step === 3 && !!name.trim(),
    queryFn: async () => {
      const p: Placement = placement ?? { level: level as Placement["level"], name: name.trim(), names: {}, officialCode: null, parentCodes: [] };
      const lookup = { ...p, name: name.trim() || p.name };
      const [existing, parent] = await Promise.all([findExistingTerritory(lookup), findParentTerritory(p.parentCodes)]);
      return { existing, parent };
    },
  });
  const existingTerritory = placementCheck?.existing ?? null;
  const parentTerritory = placementCheck?.parent ?? null;

  // Auto-infer level from geocode result
  const inferLevelFromGeo = useCallback((result: any) => {
    const type = result.addresstype || result.type;
    if (type === "country") setLevel("NATIONAL");
    else if (type === "state" || type === "region") setLevel("REGION");
    else if (type === "county" || type === "province") setLevel("PROVINCE");
    else setLevel("TOWN");
  }, []);

  const handleSelectGeo = useCallback((result: any) => {
    setSelectedGeo(result);
    setName(placementFromOsm(result).name || result.display_name.split(",")[0]);
    setShowGeoResults(false);
    inferLevelFromGeo(result);
  }, [inferLevelFromGeo]);

  // Step 1 → select type
  const handleTypeSelect = useCallback((type: "location" | "bioregion") => {
    setTerritoryType(type);
    if (type === "bioregion") {
      onClose();
      navigate("/create/bioregion");
    } else {
      setStep(2);
    }
  }, [navigate, onClose]);

  // Create territory mutation
  const createMutation = useMutation({
    mutationFn: async () => {
      const lat = selectedGeo ? parseFloat(selectedGeo.lat) : null;
      const lng = selectedGeo ? parseFloat(selectedGeo.lon) : null;
      if (existingTerritory) return { id: existingTerritory.id, existed: true };

      const { data, error } = await supabase
        .from("territories")
        .insert({
          name: name.trim(),
          name_i18n: placement?.names ?? {},
          official_code: placement?.officialCode ?? null,
          parent_id: parentTerritory?.id ?? null,
          level: level as any,
          granularity: granularity as any,
          summary: description.trim() || null,
          latitude: lat,
          longitude: lng,
        } as any)
        .select("id")
        .single();
      if (error?.code === "23505" && placement?.officialCode) {
        // Créé entre-temps par quelqu'un d'autre : on ouvre celui-là.
        const again = await findExistingTerritory(placement);
        if (again) return { id: again.id, existed: true };
      }
      if (error) throw error;
      return { id: data.id, existed: false };
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["admin-territories"] });
      qc.invalidateQueries({ queryKey: ["territory-leaderboard"] });
      qc.invalidateQueries({ queryKey: ["territories"] });
      toast(data.existed
        ? { title: t("uiTerritoryCreateWizard.alreadyExistsOpened") }
        : { title: t("uiTerritoryCreateWizard.territoryCreated"), description: name });
      onClose();
      navigate(`/territories/${data.id}`);
    },
    onError: (e: any) => {
      toast({ title: t("uiTerritoryCreateWizard.creationFailed"), description: e.message, variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />
            {step === 1 ? t("uiTerritoryCreateWizard.addNewTerritory") : step === 2 ? t("uiTerritoryCreateWizard.locationDetails") : t("uiTerritoryCreateWizard.confirm")}
          </DialogTitle>
        </DialogHeader>

        {step > 1 && <StepDots current={step} total={3} />}

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* ── Step 1: Type Selection ── */}
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t("uiTerritoryCreateWizard.whatTypeOfTerritoryDoYou")}</p>
              <div className="grid gap-3">
                {TERRITORY_TYPES.map(t => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      onClick={() => handleTypeSelect(t.id as any)}
                      className="flex items-center gap-4 p-4 rounded-xl border border-border hover:border-primary/40 hover:bg-primary/5 transition-all text-left group"
                    >
                      <div className={cn("h-11 w-11 rounded-xl flex items-center justify-center shrink-0", t.color)}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">{t.label}</p>
                        <p className="text-xs text-muted-foreground">{t.description}</p>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Step 2: Location Details ── */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Name */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t("uiTerritoryCreateWizard.name")}</Label>
                <Input
                  placeholder={t("uiTerritoryCreateWizard.eGMarseilleBavariaCostaRica")}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="text-sm"
                />
              </div>

              {/* Level */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t("uiTerritoryCreateWizard.level")}</Label>
                <Select value={level} onValueChange={setLevel}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LOCATION_LEVELS.map(l => (
                      <SelectItem key={l.value} value={l.value}>
                        <div className="flex flex-col">
                          <span>{l.label}</span>
                          <span className="text-[10px] text-muted-foreground">{l.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Granularity */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t("uiTerritoryCreateWizard.dataGranularity")}</Label>
                <Select value={granularity} onValueChange={setGranularity}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {GRANULARITY_OPTIONS.map(g => (
                      <SelectItem key={g.value} value={g.value}>
                        <div className="flex flex-col">
                          <span>{g.label}</span>
                          <span className="text-[10px] text-muted-foreground">{g.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Postal code + geocode search */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t("uiTerritoryCreateWizard.postalCodeOptionalHelpsLocatePrecisely")}</Label>
                <Input
                  placeholder="e.g. 13001"
                  value={postalCode}
                  onChange={e => setPostalCode(e.target.value)}
                  className="text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t("uiTerritoryCreateWizard.locateOnMap")}</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                  <Input
                    ref={searchRef}
                    value={searchQuery || (postalCode ? `${postalCode} ${name}` : name)}
                    onChange={e => { setSearchQuery(e.target.value); setShowGeoResults(true); }}
                    onFocus={() => setShowGeoResults(true)}
                    placeholder={t("uiTerritoryCreateWizard.searchLocation")}
                    className="pl-9 text-sm"
                  />

                  {showGeoResults && (searchQuery || name).length >= 3 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-xl shadow-lg z-50 max-h-48 overflow-y-auto">
                      {geoLoading ? (
                        <div className="flex items-center justify-center py-3">
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        </div>
                      ) : geoResults.length > 0 ? (
                        <div className="p-1.5">
                          {geoResults.map((r: any) => (
                            <button
                              key={r.place_id}
                              onClick={() => handleSelectGeo(r)}
                              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted/50 text-left text-sm transition-colors"
                            >
                              <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">{r.display_name}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground text-center py-3">{t("uiTerritoryCreateWizard.noResults")}</p>
                      )}
                    </div>
                  )}
                </div>

                {selectedGeo && (
                  <div className="flex items-center gap-2 mt-1.5 p-2 rounded-lg bg-success/5 border border-success/20">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                    <p className="text-xs text-success truncate">
                      📍 {selectedGeo.display_name} ({parseFloat(selectedGeo.lat).toFixed(4)}, {parseFloat(selectedGeo.lon).toFixed(4)})
                    </p>
                  </div>
                )}
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">{t("uiTerritoryCreateWizard.descriptionOptional")}</Label>
                <Textarea
                  placeholder={t("uiTerritoryCreateWizard.aBriefDescriptionOfThisTerritory")}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={2}
                  className="text-sm resize-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setStep(1)} className="gap-1.5">
                  <ArrowLeft className="h-3.5 w-3.5" /> {t("uiTerritoryCreateWizard.back")}
                </Button>
                <Button
                  size="sm"
                  className="flex-1 gap-1.5"
                  onClick={() => setStep(3)}
                  disabled={!name.trim()}
                >
                  {t("uiTerritoryCreateWizard.continue")} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* ── Step 3: Confirm ── */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border p-4 space-y-3">
                <h4 className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" /> {t("uiTerritoryCreateWizard.summary")}
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t("uiTerritoryCreateWizard.name2")}</p>
                    <p className="text-sm font-medium">{name}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t("uiTerritoryCreateWizard.level")}</p>
                    <p className="text-sm font-medium">{LOCATION_LEVELS.find(l => l.value === level)?.label}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t("uiTerritoryCreateWizard.granularity")}</p>
                    <p className="text-sm font-medium">{GRANULARITY_OPTIONS.find(g => g.value === granularity)?.label}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t("uiTerritoryCreateWizard.coordinates")}</p>
                    <p className="text-sm font-medium">
                      {selectedGeo
                        ? `${parseFloat(selectedGeo.lat).toFixed(3)}, ${parseFloat(selectedGeo.lon).toFixed(3)}`
                        : <span className="text-amber-500">{t("uiTerritoryCreateWizard.willBeAutoDetected")}</span>
                      }
                    </p>
                  </div>
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t("uiTerritoryCreateWizard.placedUnder")}</p>
                  <p className="text-sm font-medium">
                    {checkingPlacement
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                      : parentTerritory
                        ? territoryName(parentTerritory, i18nInstance.language)
                        : <span className="text-amber-500">{t("uiTerritoryCreateWizard.noParentFound")}</span>}
                  </p>
                </div>
                {description && (
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{t("uiTerritoryCreateWizard.description")}</p>
                    <p className="text-sm text-muted-foreground">{description}</p>
                  </div>
                )}
              </div>

              {existingTerritory && (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <p className="text-xs text-muted-foreground">
                    {t("uiTerritoryCreateWizard.alreadyExists", { name: territoryName(existingTerritory, i18nInstance.language) })}
                  </p>
                </div>
              )}

              {!selectedGeo && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 flex items-start gap-2">
                  <MapPin className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-muted-foreground">
                    {t("uiTerritoryCreateWizard.noCoordinatesSelectedWeLlTry")}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setStep(2)} className="gap-1.5">
                  <ArrowLeft className="h-3.5 w-3.5" /> {t("uiTerritoryCreateWizard.back")}
                </Button>
                <Button
                  size="sm"
                  className="flex-1 gap-1.5"
                  onClick={() => createMutation.mutate()}
                  disabled={createMutation.isPending || checkingPlacement || !name.trim()}
                >
                  {createMutation.isPending ? (
                    <><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("uiTerritoryCreateWizard.creating")}</>
                  ) : existingTerritory ? (
                    <><ArrowRight className="h-3.5 w-3.5" /> {t("uiTerritoryCreateWizard.openExisting")}</>
                  ) : (
                    <><Globe className="h-3.5 w-3.5" /> {t("uiTerritoryCreateWizard.createTerritory")}</>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
