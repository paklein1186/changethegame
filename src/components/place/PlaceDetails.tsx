import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ClimateFutureTable } from "@/components/place/ClimateFutureTable";
import { fetchClimateFuture } from "@/lib/climateFuture";
import { dateLabel, RISK_PLANS, type Easement, type PlaceInfo, type Point } from "@/lib/placePoint";
import {
  fetchAltitude, fetchArticle, fetchClimate, fetchDatedPlaces, fetchGeology, fetchNearbyArticles, fetchPhotos, fetchPlanning, fetchProtectedAreas, fetchRisks, fetchSpecies, type Parcel,
} from "@/lib/placeSources";

const FRESH = { staleTime: 3_600_000, retry: 1, refetchOnWindowFocus: false } as const;

function External({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">{children}</a>;
}

/** Une partie de la fiche : chargement, source muette et absence de données se lisent différemment. */
function Section<T>({ title, source, result, isEmpty, failed, children }: {
  title: string; source: string; failed?: string; result: UseQueryResult<T>; isEmpty: (data: T) => boolean; children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation();
  const { data, isError, refetch } = result;
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {failed ?? t("place.failed")} <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void refetch()}>{t("place.retry")}</Button>
        </p>
      ) : data === undefined ? (
        <div className="space-y-2" role="status" aria-label={t("place.loading")}><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
      ) : isEmpty(data) ? <p className="text-sm text-muted-foreground">{t("place.nothing")}</p> : children(data)}
      <p className="text-xs text-muted-foreground">{t("place.source", { name: source })}</p>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium tabular-nums">{children}</dd></div>;
}

function LongText({ text }: { text: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p className={`whitespace-pre-line text-sm leading-relaxed ${open ? "" : "line-clamp-6"}`}>{text}</p>
      {text.length > 350 && <Button variant="link" size="sm" className="h-auto p-0 pt-1" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? "place.showLess" : "place.showMore")}</Button>}
    </div>
  );
}

function Easements({ list }: { list: Easement[] }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-2">
      {list.map((e) => (
        <li key={e.type} className="text-sm">
          {e.known ? t(`place.easement.${e.type}`) : t("place.easementOther", { code: e.type.toUpperCase() })}
          {e.names.length > 0 && (
            <span className="block text-xs text-muted-foreground">
              {e.names.slice(0, 4).join(", ")}{e.names.length > 4 && ` ${t("place.andMore", { count: e.names.length - 4 })}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function PlaceDetails({ point, place, placeReady, parcel }: { point: Point; place: PlaceInfo | null; placeReady: boolean; parcel: UseQueryResult<Parcel | null> }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const inFrance = place?.country === "FR";
  const key = [point.lat, point.lon] as const;
  const number = (n: number, digits = 0) => n.toLocaleString(lng, { maximumFractionDigits: digits, minimumFractionDigits: digits });

  const article = useQuery({ queryKey: ["place-article", ...key, lng], enabled: placeReady, queryFn: ({ signal }) => (place ? fetchArticle(point, place, lng, signal) : null), ...FRESH });
  const dates = useQuery({ queryKey: ["place-dates", ...key, lng], queryFn: ({ signal }) => fetchDatedPlaces(point, lng, signal), ...FRESH });
  const nearby = useQuery({ queryKey: ["place-nearby", ...key, lng], queryFn: ({ signal }) => fetchNearbyArticles(point, lng, signal), ...FRESH });
  const photos = useQuery({ queryKey: ["place-photos", ...key], queryFn: ({ signal }) => fetchPhotos(point, signal), ...FRESH });
  const species = useQuery({ queryKey: ["place-species", ...key, lng], queryFn: ({ signal }) => fetchSpecies(point, lng, signal), ...FRESH });
  const areas = useQuery({ queryKey: ["place-areas", ...key], enabled: inFrance, queryFn: ({ signal }) => fetchProtectedAreas(point, signal), ...FRESH });
  const altitude = useQuery({ queryKey: ["place-altitude", ...key], enabled: placeReady, queryFn: ({ signal }) => fetchAltitude(point, place?.country ?? null, signal), ...FRESH });
  const planning = useQuery({ queryKey: ["place-planning", ...key], enabled: inFrance, queryFn: ({ signal }) => fetchPlanning(point, signal), ...FRESH });
  const risks = useQuery({ queryKey: ["place-risks", ...key], enabled: inFrance, queryFn: ({ signal }) => fetchRisks(point, signal), ...FRESH });
  const riskPlans = (planning.data?.easements ?? []).filter((e) => RISK_PLANS.includes(e.type));
  const geology = useQuery({ queryKey: ["place-geology", ...key], queryFn: ({ signal }) => fetchGeology(point, signal), ...FRESH });
  const climate = useQuery({ queryKey: ["place-climate", ...key], queryFn: ({ signal }) => fetchClimate(point, signal), ...FRESH });
  const future = useQuery({ queryKey: ["place-climate-future", ...key], queryFn: ({ signal }) => fetchClimateFuture(point, signal), ...FRESH });

  return (
    <div className="space-y-6">
      <Section title={t("place.section.history")} source="Wikipédia (CC BY-SA)" result={article} isEmpty={(a) => !a}>
        {(a) => a && (
          <div className="space-y-3">
            <LongText key={a.url} text={a.history || a.intro} />
            {!a.history && <p className="text-xs text-muted-foreground">{t("place.noHistory")}</p>}
            <p className="text-sm"><External href={a.url}>{t("place.readMore")} <ExternalLink className="inline h-3 w-3" aria-hidden /></External></p>
          </div>
        )}
      </Section>

      <Section title={t("place.section.dates")} source="Wikidata (CC0)" result={dates} isEmpty={(d) => !d.length}>
        {(list) => (
          <ol className="space-y-1.5">
            {list.map((d) => (
              <li key={d.id} className="grid grid-cols-[6.5rem_1fr] gap-3 text-sm">
                <span className="tabular-nums text-muted-foreground">{dateLabel(d, lng)}</span>
                <External href={`https://www.wikidata.org/wiki/${d.id}`}>{d.label}</External>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title={t("place.section.photos")} source="Wikimedia Commons" result={photos} isEmpty={(p) => !p.length}>
        {(list) => (
          <ul className="grid grid-cols-3 gap-2">
            {list.map((p) => (
              <li key={p.id} className="min-w-0">
                <a href={p.page} target="_blank" rel="noopener noreferrer" title={p.title}>
                  <img src={p.thumb} alt={p.title} loading="lazy" className="aspect-square w-full rounded-md bg-muted object-cover" />
                </a>
                <p className="mt-1 truncate text-[11px] text-muted-foreground" title={p.credit}>{p.credit}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("place.section.nearby")} source="Wikipédia" result={nearby} isEmpty={(n) => !n.length}>
        {(list) => (
          <ul className="space-y-1.5">
            {list.map((n) => (
              <li key={n.url} className="flex items-baseline justify-between gap-3 text-sm">
                <External href={n.url}>{n.title}</External><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{number(n.km, 1)} km</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("place.section.nature")} source="iNaturalist" result={species} isEmpty={(s) => !s.total}>
        {(s) => (
          <div className="space-y-3">
            <p className="text-sm">{t("place.species", { count: s.total, formatted: number(s.total) })}</p>
            <ul className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {s.top.map((x) => (
                <li key={x.id} className="flex min-w-0 items-center gap-2.5 text-sm">
                  {x.photo ? <img src={x.photo} alt="" title={x.credit} loading="lazy" className="h-10 w-10 shrink-0 rounded-md object-cover" /> : <span className="h-10 w-10 shrink-0 rounded-md bg-muted" aria-hidden />}
                  <span className="min-w-0">
                    <a href={`https://www.inaturalist.org/taxa/${x.id}`} target="_blank" rel="noopener noreferrer" className="block truncate font-medium first-letter:uppercase hover:underline">{x.name}</a>
                    <span className="block truncate text-xs text-muted-foreground">{t("place.observations", { count: x.count })}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {inFrance && (
        <Section title={t("place.section.protected")} source="INPN, IGN" result={areas} isEmpty={(a) => !a.length}>
          {(list) => (
            <ul className="space-y-2">
              {list.map((a) => (
                <li key={a.kind + a.name} className="text-sm">
                  {a.url ? <External href={a.url}>{a.name}</External> : a.name}
                  <span className="block text-xs text-muted-foreground">{t(`place.area.${a.kind}`)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <section className="space-y-2 border-t border-border pt-5">
        <h3 className="font-display text-lg font-semibold">{t("place.section.ground")}</h3>
        <dl className="divide-y divide-border">
          <Fact label={t("place.coordinates")}>{point.lat}, {point.lon}</Fact>
          {place?.population && <Fact label={t("place.population")}>{place.population.year ? t("place.populationYear", { value: number(place.population.count), year: place.population.year }) : number(place.population.count)}</Fact>}
          {altitude.data != null && <Fact label={t("place.altitude")}>{t("place.altitudeValue", { value: number(altitude.data) })}</Fact>}
          {parcel.data && <Fact label={t("place.parcel")}>{parcel.data.area ? t("place.parcelArea", { reference: parcel.data.reference, area: number(parcel.data.area) }) : parcel.data.reference}</Fact>}
          {geology.data && <Fact label={t("place.rocks")}>{t(geology.data.oldest < 1 ? "place.rocksRecent" : "place.rocksValue", { period: t(`place.period.${geology.data.period}`), youngest: number(geology.data.youngest, geology.data.youngest % 1 && geology.data.oldest < 10 ? 1 : 0), oldest: number(geology.data.oldest, geology.data.oldest < 10 ? 1 : 0) })}</Fact>}
        </dl>
        {(altitude.isError || parcel.isError || geology.isError) && (
          <p className="text-sm text-muted-foreground" role="status">{t("place.failed")} <Button variant="link" size="sm" className="h-auto p-0" onClick={() => [altitude, parcel, geology].filter((q) => q.isError).forEach((q) => void q.refetch())}>{t("place.retry")}</Button></p>
        )}
        <p className="text-xs text-muted-foreground">{t("place.source", { name: "OpenStreetMap, IGN, Terrain Tiles (AWS), Macrostrat (CC BY)" })}</p>
      </section>

      {inFrance && (
        <Section title={t("place.section.planning")} source={"Géoportail de l'urbanisme, IGN"} result={planning} isEmpty={() => false}>
          {(u) => {
            const others = u.easements.filter((e) => !RISK_PLANS.includes(e.type));
            return (
              <div className="space-y-4">
                {u.zone && (
                  <div>
                    <p className="text-sm font-medium">{u.zone.type ? t(`place.zoneType.${u.zone.type}`) : t("place.zone")} ({u.zone.code})</p>
                    {u.zone.name && <p className="text-sm text-muted-foreground">{u.zone.name}</p>}
                  </div>
                )}
                {u.document ? (
                  <dl className="divide-y divide-border">
                    {u.document.type && <Fact label={t("place.document")}>{u.document.type}</Fact>}
                    {u.approved && <Fact label={t("place.approved")}>{new Date(`${u.approved}T12:00:00`).toLocaleDateString(lng)}</Fact>}
                  </dl>
                ) : <p className="text-sm">{t(u.nationalRules ? "place.nationalRules" : "place.noDocument")}</p>}
                {u.document && <p className="text-sm"><External href={u.document.url}>{t("place.documentLink")} <ExternalLink className="inline h-3 w-3" aria-hidden /></External></p>}
                {others.length > 0 && <div className="space-y-2"><h4 className="text-sm font-semibold">{t("place.easements")}</h4><Easements list={others} /></div>}
                <p className="text-xs text-muted-foreground">{t("place.planningNote")}</p>
              </div>
            );
          }}
        </Section>
      )}

      {inFrance && (
        <div className="space-y-3">
          <Section title={t("place.section.risks")} source="Géorisques" result={risks} isEmpty={() => false} failed={t("place.riskFailed")}>
            {(list) => list.length ? (
              <ul className="space-y-2">
                {list.map((r) => (
                  <li key={r.key} className="text-sm">
                    <span className={r.here ? "font-medium" : ""}>{r.label}</span>
                    <span className="block text-xs text-muted-foreground">{r.level ? t(r.here ? "place.riskHere" : "place.riskTown", { level: r.level }) : t("place.riskTownOnly")}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">{t("place.noRisk")}</p>}
          </Section>
          {riskPlans.length > 0 && <Easements list={riskPlans} />}
          <p className="text-sm"><External href="https://www.georisques.gouv.fr">{t("place.riskOfficial")} <ExternalLink className="inline h-3 w-3" aria-hidden /></External></p>
        </div>
      )}

      <Section title={t("place.section.climate")} source="NASA POWER" result={climate} isEmpty={(c) => !c}>
        {(c) => c && (
          <div className="space-y-2">
            <dl className="divide-y divide-border">
              <Fact label={t("place.temperature")}>{t("place.temperatureValue", { value: number(c.temperature, 1) })}</Fact>
              {c.warming !== null && <Fact label={t("place.warming")}>{t("place.warmingValue", { value: `${c.warming > 0 ? "+" : ""}${number(c.warming, 1)}` })}</Fact>}
              <Fact label={t("place.rain")}>{t("place.rainValue", { value: number(c.rain) })}</Fact>
            </dl>
            <p className="text-xs text-muted-foreground">{t("place.climateNote", { from: c.from, to: c.to })}</p>
          </div>
        )}
      </Section>

      <Section title={t("place.section.future")} source={t("place.future.source")} result={future} isEmpty={(f) => !f}>
        {(f) => f && <ClimateFutureTable future={f} />}
      </Section>
    </div>
  );
}
