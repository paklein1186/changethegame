/**
 * Un point sur la carte (`/carte`) : on touche un endroit, on voit son histoire, ses images anciennes et satellites,
 * sa nature, son sol et son climat. Ouverte sans compte ; le point est dans l'adresse (`?lat=&lon=&vue=`), donc la
 * page se partage. Rien n'est enregistré et rien ne vient de ChangeTheGame (décision de PA, 2027-01-02).
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ExternalLink, Link2, Loader2, LocateFixed, MapPin, Search } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { PlaceDetails } from "@/components/place/PlaceDetails";
import { PlaceMap } from "@/components/place/PlaceMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { defaultView, normalizePoint, pointFromParams, viewsFor, type PlaceView } from "@/lib/placePoint";
import { fetchParcel, fetchPlace, searchPlaces } from "@/lib/placeSources";

const PLAN = "plan";

export default function PlaceExplorer() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [opacity, setOpacity] = useState(100);
  const [locating, setLocating] = useState(false);
  const point = pointFromParams(params);

  const place = useQuery({
    queryKey: ["place-info", point?.lat, point?.lon, i18n.language], enabled: !!point, staleTime: 3_600_000, retry: 1, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => fetchPlace(point!, i18n.language, signal), placeholderData: keepPreviousData,
  });
  const hits = useQuery({
    queryKey: ["place-search", asked, i18n.language], enabled: !!asked, staleTime: 3_600_000, retry: 0,
    queryFn: ({ signal }) => searchPlaces(asked, i18n.language, signal),
  });

  // Pendant le chargement, les vues du lieu précédent restent affichées : la carte ne clignote pas d'un clic à l'autre.
  const views = viewsFor(place.data);
  const wanted = params.get("vue");
  const view = wanted === PLAN || !point || (!place.data && place.isPending) ? null : views.find((v) => v.id === wanted) ?? defaultView(views);
  const here = place.isPlaceholderData ? undefined : place.data;
  const placeReady = !!point && !place.isPlaceholderData && !place.isPending;

  const parcel = useQuery({
    queryKey: ["place-parcel", point?.lat, point?.lon], enabled: !!point && here?.country === "FR", staleTime: 3_600_000, retry: 1, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => fetchParcel(point!, signal),
  });

  const choose = (lat: number, lon: number) => {
    const p = normalizePoint(lat, lon);
    if (!p) return;
    setParams((prev) => { const next = new URLSearchParams(prev); next.set("lat", String(p.lat)); next.set("lon", String(p.lon)); return next; });
  };
  const show = (id: string) => setParams((prev) => { const next = new URLSearchParams(prev); next.set("vue", id); return next; }, { replace: true });

  const locate = () => {
    const failed = () => { setLocating(false); toast({ title: t("place.locateFailed"), variant: "destructive" }); };
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition((p) => { setLocating(false); choose(p.coords.latitude, p.coords.longitude); }, failed, { timeout: 15_000 });
  };
  const copy = async () => {
    await navigator.clipboard.writeText(window.location.href);
    toast({ title: t("place.linkCopied") });
  };
  const viewLabel = (v: PlaceView) => (v.id === "daily"
    ? t("place.view.daily", { date: new Date(`${v.years}T12:00:00Z`).toLocaleDateString(i18n.language, { day: "numeric", month: "short" }) })
    : v.years ?? t(`place.view.${v.id}`));

  return (
    <PageShell>
      <div className="space-y-5">
        <header className="max-w-2xl space-y-1.5">
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{t("place.title")}</h1>
          <p className="text-sm text-muted-foreground sm:text-base">{t("place.intro")}</p>
        </header>

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
            <div className="flex flex-wrap gap-2">
              <form className="relative min-w-[220px] flex-1" role="search" onSubmit={(e) => { e.preventDefault(); setAsked(text.trim()); }}>
                <Input value={text} onChange={(e) => { setText(e.target.value); setAsked(""); }} placeholder={t("place.search")} aria-label={t("place.search")} className="pr-10" />
                <Button type="submit" size="icon" variant="ghost" className="absolute right-0 top-0" aria-label={t("place.search")}>
                  {hits.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
                {asked && !hits.isFetching && (
                  <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
                    {(hits.data ?? []).map((h) => (
                      <li key={h.id}>
                        <button type="button" className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { choose(h.point.lat, h.point.lon); setAsked(""); setText(h.name); }}>
                          <span className="block font-medium">{h.name}</span><span className="block truncate text-xs text-muted-foreground">{h.detail}</span>
                        </button>
                      </li>
                    ))}
                    {!hits.data?.length && <li className="px-3 py-2 text-sm text-muted-foreground">{t(hits.isError ? "place.searchFailed" : "place.searchEmpty")}</li>}
                  </ul>
                )}
              </form>
              <Button variant="outline" onClick={locate} disabled={locating}>
                {locating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LocateFixed className="mr-2 h-4 w-4" />}{t("place.locate")}
              </Button>
            </div>

            <div className="h-[52vh] min-h-[320px] overflow-hidden rounded-xl border border-border lg:h-[62vh]">
              <PlaceMap point={point} view={view} opacity={opacity / 100} onPick={choose} outline={parcel.data?.geometry ?? null} />
            </div>

            {point && (
              <div className="space-y-3">
                <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={t("place.views")}>
                  {[{ id: PLAN, label: t("place.plan") }, ...views.map((v) => ({ id: v.id, label: viewLabel(v) }))].map((v) => {
                    const active = (view?.id ?? (place.isPending ? wanted : PLAN)) === v.id;
                    return <Button key={v.id} size="sm" variant={active ? "default" : "outline"} aria-pressed={active} className="shrink-0" onClick={() => show(v.id)}>{v.label}</Button>;
                  })}
                </div>
                {view && (
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span id="place-opacity">{t("place.opacity")}</span>
                    <Slider className="max-w-52" value={[opacity]} onValueChange={([v]) => setOpacity(v)} min={0} max={100} step={5} aria-labelledby="place-opacity" />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {t("place.viewGap")}{" "}
                  <a className="text-primary hover:underline" target="_blank" rel="noopener noreferrer" href={`https://browser.dataspace.copernicus.eu/?zoom=14&lat=${point.lat}&lng=${point.lon}`}>
                    {t("place.recentImages")} <ExternalLink className="inline h-3 w-3" aria-hidden />
                  </a>
                </p>
              </div>
            )}
          </div>

          {point ? (
            <div className="min-w-0 space-y-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0" aria-live="polite">
                  <h2 className="font-display text-2xl font-bold">{!placeReady ? t("place.loading") : here?.name || t("place.unknownPlace")}</h2>
                  {here?.label && <p className="text-sm text-muted-foreground">{here.label}</p>}
                  {place.isError && <p className="text-sm text-muted-foreground">{t("place.failed")} <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void place.refetch()}>{t("place.retry")}</Button></p>}
                </div>
                <Button variant="outline" size="sm" className="shrink-0" onClick={() => void copy()}><Link2 className="mr-1.5 h-4 w-4" />{t("place.copyLink")}</Button>
              </div>
              <PlaceDetails point={point} place={here ?? null} placeReady={placeReady} parcel={parcel} />
              <p className="text-xs text-muted-foreground">{t("place.privacy")}</p>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-8 text-center">
              <MapPin className="mx-auto mb-3 h-8 w-8 text-muted-foreground" aria-hidden />
              <h2 className="font-semibold">{t("place.emptyTitle")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("place.emptyText")}</p>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
