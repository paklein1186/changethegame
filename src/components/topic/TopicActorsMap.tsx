import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { actorPath, actorsByKind, clusterPlaces, mainPlaces, type PlaceCluster, type TopicPlace } from "@/lib/topicOverview";
import { territoryName } from "@/lib/territoryName";

function FitPlaces({ places }: { places: TopicPlace[] }): null {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const positions = mainPlaces(places).map((p): [number, number] => [p.latitude, p.longitude]);
    if (positions.length > 1) map.fitBounds(L.latLngBounds(positions), { padding: [32, 32], maxZoom: 9 });
    else if (positions.length === 1) map.setView(positions[0], 7);
  }, [places, map]);
  return null;
}

function placeIcon(total: number) {
  const size = Math.min(24 + total, 40);
  return L.divIcon({
    className: "",
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:hsl(var(--primary));border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:white;font-size:11px;font-weight:700;">${total}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Un point par lieu ; des lieux qui se chevauchent forment un point commun, qui s'ouvre en zoomant. */
function PlaceMarkers({ places }: { places: TopicPlace[] }) {
  const { t, i18n } = useTranslation();
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const clusters = useMemo(
    () => clusterPlaces(places, (p) => map.project([p.latitude, p.longitude], zoom)),
    [places, zoom, map],
  );
  // Au zoom maximal, des lieux confondus ne se séparent plus : leur point ouvre alors la liste.
  const canSplit = (c: PlaceCluster) => c.places.length > 1 && zoom < 12;

  return (
    <>
      {clusters.map((c) => {
        const label = c.places.length > 1 ? t("topicOverview.placesHere", { count: c.places.length }) : territoryName(c.places[0], i18n.language);
        return (
          <Marker key={c.key + canSplit(c)} position={[c.latitude, c.longitude]} icon={placeIcon(c.total)} title={label} alt={label}
            eventHandlers={canSplit(c) ? {
              click: () => map.fitBounds(L.latLngBounds(c.places.map((p): [number, number] => [p.latitude, p.longitude])), { padding: [48, 48], maxZoom: Math.max(zoom + 2, 9) }),
            } : undefined}>
            {!canSplit(c) && (
              <Popup maxWidth={260} minWidth={180}>
                <div className="max-h-52 overflow-y-auto space-y-2">
                  {c.places.map((p) => (
                    <div key={p.id} className="space-y-1">
                      <Link to={`/territories/${p.slug ?? p.id}`} className="block text-sm font-semibold">
                        {territoryName(p, i18n.language)} · {t("topicOverview.placeActors", { count: p.actors.length })}
                      </Link>
                      {actorsByKind(p.actors).map((g) => (
                        <div key={g.kind}>
                          <div className="text-[11px] text-muted-foreground">{t(`topicOverview.kind.${g.kind}`)}</div>
                          <ul>
                            {g.shown.map((a) => (
                              <li key={a.id}><Link to={actorPath(a)} className="text-xs leading-relaxed">{a.name}</Link></li>
                            ))}
                          </ul>
                          {g.more > 0 && <div className="text-[11px] text-muted-foreground">{t("topicOverview.moreActors", { count: g.more })}</div>}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </Popup>
            )}
          </Marker>
        );
      })}
    </>
  );
}

/** Les acteurs d'une thématique à leur lieu le plus précis. `isolate` : la carte reste sous l'en-tête et la barre du bas. */
export default function TopicActorsMap({ places }: { places: TopicPlace[] }) {
  return (
    <div className="relative isolate z-0 h-[300px] sm:h-[400px] rounded-2xl border border-border overflow-hidden">
      <MapContainer center={[46.5, 4]} zoom={4} scrollWheelZoom={false} style={{ height: "100%", width: "100%" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitPlaces places={places} />
        <PlaceMarkers places={places} />
      </MapContainer>
    </div>
  );
}
