import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { GeoJSON as Shape, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { bboxTileUrl, type PlaceView, type Point } from "@/lib/placePoint";

const pin = L.divIcon({
  className: "",
  html: `<svg width="34" height="42" viewBox="0 0 34 42" aria-hidden="true"><path d="M17 1C8.2 1 1 8 1 16.7 1 28 17 41 17 41s16-13 16-24.3C33 8 25.8 1 17 1z" fill="hsl(var(--primary))" stroke="white" stroke-width="2"/><circle cx="17" cy="16.5" r="5.5" fill="white"/></svg>`,
  iconSize: [34, 42],
  iconAnchor: [17, 41],
});

const BboxLayer = L.TileLayer.extend({
  getTileUrl(this: L.TileLayer & { _url: string }, c: L.Coords) { return bboxTileUrl(this._url, c.x, c.y, c.z); },
}) as unknown as new (url: string, options: L.TileLayerOptions) => L.TileLayer;

/**
 * Redemande une tuile refusée, deux fois au plus. L'IGN répond parfois « introuvable » à tort et laisse le navigateur
 * garder cette réponse trois semaines : la reprise change donc l'adresse, sinon elle relirait la même erreur.
 */
function retryTile(e: L.TileErrorEvent) {
  const tile = e.tile as HTMLImageElement;
  const tries = Number(tile.dataset.tries ?? 0) + 1;
  if (tries > 2) return;
  tile.dataset.tries = String(tries);
  const url = new URL(tile.src);
  url.searchParams.set("reprise", String(tries));
  window.setTimeout(() => { if (tile.isConnected) tile.src = url.href; }, 1000 * tries);
}

function BboxTiles({ view, opacity }: { view: PlaceView; opacity: number }): null {
  const map = useMap();
  const layer = useMemo(() => new BboxLayer(view.url, { attribution: view.attribution, maxZoom: 19, zIndex: 2 }), [view]);
  useEffect(() => { layer.on("tileerror", retryTile); layer.addTo(map); return () => { layer.remove(); }; }, [layer, map]);
  useEffect(() => { layer.setOpacity(opacity); }, [layer, opacity]);
  return null;
}

function Picker({ onPick }: { onPick: (lat: number, lon: number) => void }): null {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/** Recentre sur le point quand il vient d'ailleurs que d'un clic visible (recherche, position, lien). */
function Follow({ point }: { point: Point | null }): null {
  const map = useMap();
  useEffect(() => {
    if (!point) return;
    if (!map.getBounds().contains([point.lat, point.lon]) || map.getZoom() < 6) map.setView([point.lat, point.lon], Math.max(map.getZoom(), 14));
  }, [map, point]);
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export function PlaceMap({ point, view, opacity, onPick, outline }: { point: Point | null; /** Contour de la parcelle. */ outline: GeoJSON.Geometry | null; view: PlaceView | null; opacity: number; onPick: (lat: number, lon: number) => void }) {
  const { t } = useTranslation();
  return (
    <div className="isolate h-full w-full" role="region" aria-label={t("place.mapLabel")}>
      <MapContainer center={point ? [point.lat, point.lon] : [48.5, 4.5]} zoom={point ? 15 : 6} maxZoom={19} scrollWheelZoom className="h-full w-full cursor-crosshair">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
        {view && (view.bbox
          ? <BboxTiles view={view} opacity={opacity} />
          : <TileLayer key={view.id} url={view.url} attribution={view.attribution} maxNativeZoom={view.maxNativeZoom} maxZoom={19} opacity={opacity} zIndex={2} eventHandlers={{ tileerror: retryTile }} />)}
        <Picker onPick={onPick} />
        <Follow point={point} />
        {outline && <Shape key={JSON.stringify(point)} data={outline} interactive={false} style={{ color: "#facc15", weight: 3, fillColor: "#facc15", fillOpacity: 0.15 }} />}
        {point && <Marker position={[point.lat, point.lon]} icon={pin} interactive={false} />}
      </MapContainer>
    </div>
  );
}
