"use client";

import "leaflet/dist/leaflet.css";

import L from "leaflet";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, Polyline, TileLayer, useMap } from "react-leaflet";
import type { OneMapRouteType } from "@/lib/one-map-content.zh-SG";
import { oneMapContent } from "@/lib/one-map-content.zh-SG";
import styles from "./one-map-panel.module.css";

type MarkerData = {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  subtitle?: string;
  href?: string;
};

type MapStyle = keyof typeof oneMapContent.styles;
type Coordinate = { latitude: number; longitude: number; label: string };
type SearchResult = { address: string; latitude: number; longitude: number; postal?: string };
type NearbyStop = { id?: string | number; name?: string; lat?: number; lon?: number; road?: string };
type RouteData = { points: [number, number][]; distance?: number; time?: number };

const SINGAPORE_CENTER: [number, number] = [1.3521, 103.8198];
const tileStyles: Record<MapStyle, string> = {
  default: "Default",
  original: "Original",
  grey: "Grey",
  night: "Night",
};

function markerIcon(kind: "school" | "origin" | "nearby") {
  const className = kind === "school" ? styles.schoolMarker : kind === "origin" ? styles.originMarker : styles.nearbyMarker;
  return L.divIcon({ className: styles.markerIcon, html: `<span class="${className}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] });
}

const schoolMarkerIcon = markerIcon("school");
const originMarkerIcon = markerIcon("origin");
const nearbyMarkerIcon = markerIcon("nearby");

function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    latitude += (result & 1) ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    longitude += (result & 1) ? ~(result >> 1) : result >> 1;
    points.push([latitude / 1e5, longitude / 1e5]);
  }
  return points;
}

function parseSearchResults(payload: unknown): SearchResult[] {
  if (!payload || typeof payload !== "object") return [];
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const value = item as Record<string, unknown>;
    const latitude = Number(value.LATITUDE);
    const longitude = Number(value.LONGITUDE);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    return [{ address: String(value.ADDRESS || value.SEARCHVAL || ""), latitude, longitude, postal: String(value.POSTAL || "") || undefined }];
  });
}

function parseRoute(payload: unknown): RouteData | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as { route_geometry?: unknown; route_summary?: { total_distance?: unknown; total_time?: unknown } };
  if (typeof value.route_geometry !== "string") return null;
  const points = decodePolyline(value.route_geometry);
  return points.length > 1 ? { points, distance: Number(value.route_summary?.total_distance), time: Number(value.route_summary?.total_time) } : null;
}

function FitBounds({ markers, origin, route }: { markers: MarkerData[]; origin?: Coordinate | null; route?: RouteData | null }) {
  const map = useMap();
  useEffect(() => {
    const points: [number, number][] = markers.map((item) => [item.latitude, item.longitude]);
    if (origin) points.push([origin.latitude, origin.longitude]);
    if (route?.points.length) points.push(...route.points);
    if (points.length === 1) map.setView(points[0], 15);
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
  }, [map, markers, origin, route]);
  return null;
}

function formatMinutes(minutes?: number) {
  if (!Number.isFinite(minutes)) return "—";
  const rounded = Math.max(1, Math.round(minutes as number));
  return rounded >= 60 ? `${Math.floor(rounded / 60)} 小时 ${rounded % 60} 分钟` : `${rounded} 分钟`;
}

function formatDistance(meters?: number) {
  if (!Number.isFinite(meters)) return "—";
  return (meters as number) >= 1000 ? `${((meters as number) / 1000).toFixed(1)} 公里` : `${Math.round(meters as number)} 米`;
}

export function OneMapPanel({ markers, detail = false }: { markers: MarkerData[]; detail?: boolean }) {
  const [mapStyle, setMapStyle] = useState<MapStyle>("default");
  const [origin, setOrigin] = useState<Coordinate | null>(null);
  const [searchValue, setSearchValue] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [routeType, setRouteType] = useState<OneMapRouteType>("pt");
  const [route, setRoute] = useState<RouteData | null>(null);
  const [nearby, setNearby] = useState<NearbyStop[]>([]);
  const [nearbyType, setNearbyType] = useState<"mrt" | "bus">("mrt");
  const [busy, setBusy] = useState<"search" | "location" | "route" | "nearby" | null>(null);
  const [error, setError] = useState("");

  const destination = markers.length === 1 ? markers[0] : null;
  const mapCenter = useMemo<[number, number]>(() => destination ? [destination.latitude, destination.longitude] : markers.length ? [markers[0].latitude, markers[0].longitude] : SINGAPORE_CENTER, [destination, markers]);

  async function readJSON(path: string) {
    const response = await fetch(path, { cache: "no-store" });
    const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    if (!response.ok) throw new Error(payload?.error?.message || oneMapContent.mapError);
    return payload;
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!searchValue.trim()) return;
    setBusy("search");
    setError("");
    try {
      const payload = await readJSON(`/api/maps/search?searchVal=${encodeURIComponent(searchValue.trim())}`);
      setSearchResults(parseSearchResults(payload));
    } catch {
      setSearchResults([]);
      setError(oneMapContent.mapError);
    } finally {
      setBusy(null);
    }
  }

  async function chooseCurrentLocation() {
    if (!navigator.geolocation) {
      setError(oneMapContent.locationError);
      return;
    }
    setBusy("location");
    setError("");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const coordinate: Coordinate = { latitude: coords.latitude, longitude: coords.longitude, label: oneMapContent.useCurrentLocation };
      try {
        const payload = await readJSON(`/api/maps/reverse-geocode?latitude=${coords.latitude}&longitude=${coords.longitude}&buffer=40`);
        const first = payload && typeof payload === "object" && Array.isArray((payload as { GeocodeInfo?: unknown }).GeocodeInfo) ? (payload as { GeocodeInfo: Record<string, unknown>[] }).GeocodeInfo[0] : undefined;
        if (first) coordinate.label = String(first.BUILDINGNAME || first.ADDRESS || `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
      } catch {
        // The coordinates are still useful even when reverse geocoding is unavailable.
      }
      setOrigin(coordinate);
      setBusy(null);
    }, () => {
      setError(oneMapContent.locationError);
      setBusy(null);
    }, { enableHighAccuracy: false, timeout: 10000 });
  }

  function chooseSearchResult(result: SearchResult) {
    setOrigin({ latitude: result.latitude, longitude: result.longitude, label: result.address });
    setSearchResults([]);
    setSearchValue(result.address);
  }

  async function planRoute() {
    if (!origin || !destination) return;
    setBusy("route");
    setError("");
    try {
      const start = `${origin.latitude},${origin.longitude}`;
      const end = `${destination.latitude},${destination.longitude}`;
      const payload = await readJSON(`/api/maps/route?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&routeType=${routeType}`);
      const nextRoute = parseRoute(payload);
      if (!nextRoute) throw new Error(oneMapContent.routeError);
      setRoute(nextRoute);
      setNearby([]);
    } catch {
      setRoute(null);
      setError(oneMapContent.routeError);
    } finally {
      setBusy(null);
    }
  }

  async function loadNearby(kind: "mrt" | "bus" = nearbyType) {
    if (!destination) return;
    setNearbyType(kind);
    setBusy("nearby");
    setError("");
    try {
      const payload = await readJSON(`/api/maps/nearby?type=${kind}&latitude=${destination.latitude}&longitude=${destination.longitude}&radius_in_meters=2000`);
      setNearby(Array.isArray(payload) ? payload as NearbyStop[] : []);
    } catch {
      setNearby([]);
      setError(oneMapContent.mapError);
    } finally {
      setBusy(null);
    }
  }

  if (!markers.length) {
    return <section className={styles.empty}><p className="eyebrow">{oneMapContent.eyebrow}</p><p>{oneMapContent.noCoordinates}</p></section>;
  }

  return <section className={styles.panel} aria-label={oneMapContent.eyebrow}>
    <header className={styles.heading}>
      <div><p className="eyebrow">{oneMapContent.eyebrow}</p><h2>{detail ? oneMapContent.detailTitle : oneMapContent.directoryTitle}</h2><p>{detail ? oneMapContent.detailIntro : oneMapContent.directoryIntro}</p></div>
      <label className={styles.styleSelect}>{oneMapContent.mapStyle}<select value={mapStyle} onChange={(event) => setMapStyle(event.target.value as MapStyle)}>{Object.entries(oneMapContent.styles).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
    </header>
    <div className={styles.body}>
      <div className={styles.mapWrap}>
        <MapContainer center={mapCenter} zoom={12} minZoom={11} maxZoom={19} scrollWheelZoom className={styles.map}>
          <TileLayer url={`https://www.onemap.gov.sg/maps/tiles/${tileStyles[mapStyle]}/{z}/{x}/{y}.png`} maxZoom={19} minZoom={11} detectRetina attribution='<a href="https://www.onemap.gov.sg/" target="_blank" rel="noreferrer">OneMap</a> © contributors | <a href="https://www.sla.gov.sg/" target="_blank" rel="noreferrer">Singapore Land Authority</a>' />
          <FitBounds markers={markers} origin={origin} route={route} />
          {markers.map((marker) => <Marker key={marker.id} position={[marker.latitude, marker.longitude]} icon={schoolMarkerIcon}><Popup><strong>{marker.title}</strong>{marker.subtitle && <small className={styles.popupSubtitle}>{marker.subtitle}</small>}{marker.href && <Link href={marker.href}>{oneMapContent.openSchool} →</Link>}</Popup></Marker>)}
          {origin && <Marker position={[origin.latitude, origin.longitude]} icon={originMarkerIcon}><Popup><strong>{oneMapContent.origin}</strong><small className={styles.popupSubtitle}>{origin.label}</small></Popup></Marker>}
          {nearby.map((stop, index) => typeof stop.lat === "number" && typeof stop.lon === "number" ? <Marker key={`${stop.id || stop.name}-${index}`} position={[stop.lat, stop.lon]} icon={nearbyMarkerIcon}><Popup><strong>{stop.name || "Transport stop"}</strong>{stop.road && <small className={styles.popupSubtitle}>{stop.road}</small>}</Popup></Marker> : null)}
          {route && <Polyline positions={route.points} pathOptions={{ color: "#e5532d", weight: 5, opacity: 0.86 }} />}
        </MapContainer>
        <div className={styles.attribution}>{oneMapContent.attribution}</div>
      </div>
      <aside className={styles.tools}>
        <form onSubmit={search} className={styles.searchForm}><label htmlFor="one-map-search">{oneMapContent.searchPlaceholder}</label><div><input id="one-map-search" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder={oneMapContent.searchPlaceholder} /><button type="submit" disabled={busy === "search"}>{busy === "search" ? oneMapContent.searching : oneMapContent.search}</button></div></form>
        {searchResults.length > 0 && <div className={styles.searchResults}><span>{oneMapContent.searchResults}</span>{searchResults.slice(0, 5).map((result) => <button type="button" key={`${result.address}-${result.latitude}`} onClick={() => chooseSearchResult(result)}><strong>{result.address}</strong>{result.postal && <small>{result.postal}</small>}</button>)}</div>}
        <button className={styles.locationButton} type="button" onClick={() => void chooseCurrentLocation()} disabled={busy === "location"}>{busy === "location" ? oneMapContent.locating : oneMapContent.useCurrentLocation}</button>
        {origin && <div className={styles.origin}><span>{oneMapContent.origin}</span><strong>{origin.label}</strong></div>}
        {destination && <div className={styles.routeBox}><span>{oneMapContent.schoolDestination}</span><strong>{destination.title}</strong><div className={styles.routeModes}>{(Object.keys(oneMapContent.routeType) as OneMapRouteType[]).map((type) => <button type="button" className={routeType === type ? styles.activeMode : ""} key={type} onClick={() => setRouteType(type)}>{oneMapContent.routeType[type]}</button>)}</div><button className={styles.routeButton} type="button" onClick={() => void planRoute()} disabled={!origin || busy === "route"}>{busy === "route" ? oneMapContent.routing : oneMapContent.route}</button>{route && <p className={styles.routeSummary}>{oneMapContent.routeSummary(formatDistance(route.distance), formatMinutes(route.time))}</p>}</div>}
        {destination && <div className={styles.nearbyBox}><span>{oneMapContent.nearby}</span><div className={styles.nearbyActions}><button type="button" onClick={() => void loadNearby("mrt")} disabled={busy === "nearby"}>{oneMapContent.nearbyMrt}</button><button type="button" onClick={() => void loadNearby("bus")} disabled={busy === "nearby"}>{oneMapContent.nearbyBus}</button></div>{nearby.length > 0 && <ul>{nearby.slice(0, 5).map((stop, index) => <li key={`${stop.id || stop.name}-${index}`}><strong>{stop.name || "—"}</strong><small>{stop.road || ""}</small></li>)}</ul>}{nearby.length === 0 && busy !== "nearby" && <small>{oneMapContent.noNearbyResults}</small>}</div>}
        {error && <p className={styles.error} role="status">{error}</p>}
      </aside>
    </div>
  </section>;
}

export type { MarkerData };
