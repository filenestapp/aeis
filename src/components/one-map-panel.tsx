"use client";

import "leaflet/dist/leaflet.css";

import L from "leaflet";
import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, Polyline, TileLayer, useMap } from "react-leaflet";
import { useLocale } from "@/components/locale-provider";
import { getOneMapContent, type OneMapContent, type OneMapRouteType } from "@/lib/one-map-content";
import styles from "./one-map-panel.module.css";

type MarkerData = {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  subtitle?: string;
  level?: string;
  href?: string;
  distanceMeters?: number;
};

type MapStyle = keyof OneMapContent["styles"];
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

function markerIcon(kind: "school" | "selected" | "origin" | "nearby") {
  const className = kind === "school" ? styles.schoolMarker : kind === "selected" ? styles.selectedSchoolMarker : kind === "origin" ? styles.originMarker : styles.nearbyMarker;
  return L.divIcon({ className: styles.markerIcon, html: `<span class="${className}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] });
}

const schoolMarkerIcon = markerIcon("school");
const selectedSchoolMarkerIcon = markerIcon("selected");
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

function parseNearbySchools(payload: unknown): MarkerData[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const value = item as Record<string, unknown>;
    const latitude = Number(value.latitude);
    const longitude = Number(value.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || typeof value.slug !== "string") return [];
    const distanceMeters = Number(value.distanceMeters);
    return [{
      id: String(value.id || value.slug),
      latitude,
      longitude,
      title: String(value.name || value.slug),
      subtitle: [value.postalCode, value.address].filter((part) => typeof part === "string" && part).join(" · "),
      level: typeof value.level === "string" ? value.level : undefined,
      href: `/schools/${value.slug}`,
      distanceMeters: Number.isFinite(distanceMeters) ? distanceMeters : undefined,
    }];
  });
}

function parseRoute(payload: unknown): RouteData | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as { route_geometry?: unknown; route_summary?: { total_distance?: unknown; total_time?: unknown } };
  if (typeof value.route_geometry !== "string") return null;
  const points = decodePolyline(value.route_geometry);
  return points.length > 1 ? { points, distance: Number(value.route_summary?.total_distance), time: Number(value.route_summary?.total_time) } : null;
}

function FitBounds({ markers, origin, route, selectedMarkerId }: { markers: MarkerData[]; origin?: Coordinate | null; route?: RouteData | null; selectedMarkerId?: string | null }) {
  const map = useMap();
  useEffect(() => {
    const selectedMarker = selectedMarkerId ? markers.find((item) => item.id === selectedMarkerId) : undefined;
    if (selectedMarker) {
      map.setView([selectedMarker.latitude, selectedMarker.longitude], Math.max(map.getZoom(), 15), { animate: false });
      return;
    }
    const points: [number, number][] = markers.map((item) => [item.latitude, item.longitude]);
    if (origin) points.push([origin.latitude, origin.longitude]);
    if (route?.points.length) points.push(...route.points);
    if (points.length === 1) map.setView(points[0], 15);
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
  }, [map, markers, origin, route, selectedMarkerId]);
  return null;
}

function formatMinutes(minutes: number | undefined, content: ReturnType<typeof getOneMapContent>) {
  if (!Number.isFinite(minutes)) return "—";
  const rounded = Math.max(1, Math.round(minutes as number));
  return rounded >= 60 ? `${Math.floor(rounded / 60)} ${content.hoursUnit} ${rounded % 60} ${content.minutesUnit}` : `${rounded} ${content.minutesUnit}`;
}

function formatDistance(meters: number | undefined, content: ReturnType<typeof getOneMapContent>) {
  if (!Number.isFinite(meters)) return "—";
  return (meters as number) >= 1000 ? `${((meters as number) / 1000).toFixed(1)} ${content.kilometresUnit}` : `${Math.round(meters as number)} ${content.metresUnit}`;
}

function schoolLevelLabel(level: string | undefined, content: ReturnType<typeof getOneMapContent>) {
  if (!level) return "";
  return content.schoolTypes[level as keyof typeof content.schoolTypes] ?? level;
}

export function OneMapPanel({ markers, detail = false }: { markers: MarkerData[]; detail?: boolean }) {
  const locale = useLocale();
  const oneMapContent = getOneMapContent(locale);
  const [mapStyle, setMapStyle] = useState<MapStyle>("default");
  const [origin, setOrigin] = useState<Coordinate | null>(null);
  const [searchValue, setSearchValue] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(markers.length === 1 ? markers[0].id : null);
  const [routeType, setRouteType] = useState<OneMapRouteType>("pt");
  const [route, setRoute] = useState<RouteData | null>(null);
  const [nearby, setNearby] = useState<NearbyStop[]>([]);
  const [nearbyType, setNearbyType] = useState<"mrt" | "bus">("mrt");
  const [busy, setBusy] = useState<"search" | "location" | "route" | "nearby" | "schools" | null>(null);
  const [error, setError] = useState("");
  const [rangeMeters, setRangeMeters] = useState("2000");
  const [nearbySchools, setNearbySchools] = useState<MarkerData[]>([]);
  const [nearbySearchActive, setNearbySearchActive] = useState(false);
  const [schoolLevelFilter, setSchoolLevelFilter] = useState("");

  const visibleMarkers = nearbySearchActive ? nearbySchools : markers;
  const destination = visibleMarkers.length === 1 ? visibleMarkers[0] : visibleMarkers.find((marker) => marker.id === selectedMarkerId) ?? null;
  const mapCenter = useMemo<[number, number]>(() => destination ? [destination.latitude, destination.longitude] : visibleMarkers.length ? [visibleMarkers[0].latitude, visibleMarkers[0].longitude] : SINGAPORE_CENTER, [destination, visibleMarkers]);

  function selectMarker(markerId: string) {
    setSelectedMarkerId(markerId);
  }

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
    setNearbySearchActive(false);
    setNearbySchools([]);
    setSelectedMarkerId(markers.length === 1 ? markers[0].id : null);
    setRoute(null);
  }

  async function searchNearbySchools(level = schoolLevelFilter) {
    if (!origin) {
      setError(oneMapContent.locationError);
      return;
    }
    const radius = Number(rangeMeters);
    if (!Number.isFinite(radius) || radius < 100 || radius > 50000) {
      setError(oneMapContent.rangeError);
      return;
    }
    setBusy("schools");
    setError("");
    try {
      const query = new URLSearchParams({
        latitude: String(origin.latitude),
        longitude: String(origin.longitude),
        radius_in_meters: String(Math.round(radius)),
      });
      if (level) query.set("level", level);
      const payload = await readJSON(`/api/schools/nearby?${query}`);
      const nextSchools = parseNearbySchools(payload);
      setNearbySchools(nextSchools);
      setNearbySearchActive(true);
      setSelectedMarkerId(nextSchools.length === 1 ? nextSchools[0].id : null);
      setRoute(null);
      setNearby([]);
      if (nextSchools.length === 0) setError(oneMapContent.noNearbySchools);
    } catch {
      setNearbySchools([]);
      setNearbySearchActive(true);
      setSelectedMarkerId(null);
      setError(oneMapContent.mapError);
    } finally {
      setBusy(null);
    }
  }

  function resetNearbySchools() {
    setNearbySearchActive(false);
    setNearbySchools([]);
    setSelectedMarkerId(markers.length === 1 ? markers[0].id : null);
    setRoute(null);
    setNearby([]);
    setError("");
  }

  function clearOrigin() {
    setOrigin(null);
    setSearchResults([]);
    setSearchValue("");
    setNearbySearchActive(false);
    setNearbySchools([]);
    setSelectedMarkerId(markers.length === 1 ? markers[0].id : null);
    setRoute(null);
    setNearby([]);
    setError("");
  }

  function selectSchoolLevel(level: string) {
    setSchoolLevelFilter(level);
    if (origin && nearbySearchActive) void searchNearbySchools(level);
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
        <MapContainer key={`${nearbySearchActive ? "nearby" : "directory"}-${selectedMarkerId ?? "all"}`} center={mapCenter} zoom={12} minZoom={11} maxZoom={19} scrollWheelZoom attributionControl={false} className={styles.map}>
          <TileLayer url={`https://www.onemap.gov.sg/maps/tiles/${tileStyles[mapStyle]}/{z}/{x}/{y}.png`} maxZoom={19} minZoom={11} detectRetina />
          <FitBounds markers={visibleMarkers} origin={origin} route={route} selectedMarkerId={selectedMarkerId} />
          {visibleMarkers.map((marker) => <Marker key={marker.id} position={[marker.latitude, marker.longitude]} icon={selectedMarkerId === marker.id ? selectedSchoolMarkerIcon : schoolMarkerIcon} eventHandlers={{ click: () => selectMarker(marker.id) }} />)}
          {destination && <Popup key={destination.id} position={[destination.latitude, destination.longitude]} autoPan={false}><strong>{destination.title}</strong>{destination.level && <small className={styles.popupSubtitle}>{schoolLevelLabel(destination.level, oneMapContent)}</small>}{destination.subtitle && <small className={styles.popupSubtitle}>{destination.subtitle}</small>}{destination.distanceMeters !== undefined && <small className={styles.popupSubtitle}>{formatDistance(destination.distanceMeters, oneMapContent)} · {oneMapContent.nearbySchools}</small>}<small className={styles.selectedSchoolTip}>{oneMapContent.selectedOnMap}</small><button type="button" className={styles.selectDestination} onClick={() => selectMarker(destination.id)}>{oneMapContent.selectDestination}</button>{destination.href && <Link href={destination.href}>{oneMapContent.openSchool} →</Link>}</Popup>}
          {origin && <Marker position={[origin.latitude, origin.longitude]} icon={originMarkerIcon}><Popup><strong>{oneMapContent.origin}</strong><small className={styles.popupSubtitle}>{origin.label}</small></Popup></Marker>}
          {nearby.map((stop, index) => typeof stop.lat === "number" && typeof stop.lon === "number" ? <Marker key={`${stop.id || stop.name}-${index}`} position={[stop.lat, stop.lon]} icon={nearbyMarkerIcon}><Popup><strong>{stop.name || "Transport stop"}</strong>{stop.road && <small className={styles.popupSubtitle}>{stop.road}</small>}</Popup></Marker> : null)}
          {route && <Polyline positions={route.points} pathOptions={{ color: "#e5532d", weight: 5, opacity: 0.86 }} />}
        </MapContainer>
        <div className={styles.attribution}>{oneMapContent.attribution}</div>
      </div>
      <aside className={styles.tools}>
        <div className={styles.toolIntro}><strong>{oneMapContent.mapToolTitle}</strong><p>{nearbySearchActive ? oneMapContent.nearbySearchComplete : oneMapContent.mapSelectionHint}</p></div>
        <section className={styles.toolSection} aria-labelledby="map-location-step"><div className={styles.stepHeading}><div><strong id="map-location-step">{oneMapContent.locationStep}</strong><small>{oneMapContent.locationStepHint}</small></div>{origin && <span className={styles.stepDone}>{oneMapContent.selectedLocation}</span>}</div>
          <form onSubmit={search} className={styles.searchForm}><div><input id="one-map-search" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder={oneMapContent.searchPlaceholder} aria-label={oneMapContent.searchPlaceholder} /><button type="submit" disabled={busy === "search"}>{busy === "search" ? oneMapContent.searching : oneMapContent.search}</button></div></form>
          {searchResults.length > 0 && <div className={styles.searchResults}><span>{oneMapContent.searchResults}</span>{searchResults.slice(0, 5).map((result) => <button type="button" key={`${result.address}-${result.latitude}`} onClick={() => chooseSearchResult(result)}><strong>{result.address}</strong>{result.postal && <small>{result.postal}</small>}</button>)}</div>}
          <button className={styles.locationButton} type="button" onClick={() => void chooseCurrentLocation()} disabled={busy === "location"}>{busy === "location" ? oneMapContent.locating : oneMapContent.useCurrentLocation}</button>
          {origin && <div className={styles.origin}><div><span>{oneMapContent.selectedLocation}</span><strong>{origin.label}</strong></div><button type="button" onClick={clearOrigin}>{oneMapContent.changeLocation}</button></div>}
        </section>
        <section className={styles.toolSection} aria-labelledby="map-range-step"><div className={styles.stepHeading}><div><strong id="map-range-step">{oneMapContent.rangeStep}</strong><small>{oneMapContent.rangeStepHint}</small></div></div>
          <div className={styles.radiusControl}><label htmlFor="one-map-radius">{oneMapContent.rangeLabel}</label><div className={styles.radiusInput}><input id="one-map-radius" type="number" min="100" max="50000" step="100" value={rangeMeters} onChange={(event) => setRangeMeters(event.target.value)} /><span>{oneMapContent.rangeUnit}</span></div></div>
          <div className={styles.schoolFilter}><span className={styles.schoolFilterLabel}>{oneMapContent.schoolTypeLabel}</span><div className={styles.schoolTypeFilters} role="group" aria-label={oneMapContent.schoolTypeLabel}>{Object.entries(oneMapContent.schoolTypes).map(([value, label]) => { const filterValue = value === "all" ? "" : value; const active = schoolLevelFilter === filterValue; return <button type="button" key={value} className={active ? styles.activeSchoolTypeFilter : styles.schoolTypeFilter} aria-pressed={active} disabled={busy === "schools"} onClick={() => selectSchoolLevel(filterValue)}>{label}</button>; })}</div><p className={styles.filterSummary}>{nearbySearchActive ? oneMapContent.schoolTypeActive(schoolLevelFilter ? schoolLevelLabel(schoolLevelFilter, oneMapContent) : oneMapContent.schoolTypes.all) : oneMapContent.schoolTypeHint}</p></div>
          <div className={styles.schoolSearchActions}><button className={styles.schoolSearchButton} type="button" onClick={() => void searchNearbySchools()} disabled={!origin || busy === "schools"}>{busy === "schools" ? oneMapContent.findingSchools : oneMapContent.findSchools}</button>{nearbySearchActive && <button className={styles.clearSearchButton} type="button" onClick={resetNearbySchools}>{oneMapContent.resetSchoolSearch}</button>}</div>
        </section>
        {nearbySearchActive && <section className={`${styles.toolSection} ${styles.resultsSection}`} aria-labelledby="map-results-step" aria-live="polite"><div className={styles.stepHeading}><div><strong id="map-results-step">{oneMapContent.resultStep}</strong><small>{oneMapContent.nearbySchoolsCount(nearbySchools.length, formatDistance(Number(rangeMeters), oneMapContent))}</small></div><span className={styles.resultState}>{nearbySchools.length}</span></div>{nearbySchools.length > 0 ? <ul className={styles.nearbySchools}>{nearbySchools.map((school) => <li key={school.id}><button type="button" aria-pressed={selectedMarkerId === school.id} style={selectedMarkerId === school.id ? { borderRadius: 7, padding: "7px 8px", background: "#eaf5ed" } : undefined} onClick={() => selectMarker(school.id)}><strong>{school.title}</strong><small>{[schoolLevelLabel(school.level, oneMapContent), school.distanceMeters !== undefined ? formatDistance(school.distanceMeters, oneMapContent) : "", school.subtitle].filter(Boolean).join(" · ")}</small></button>{school.href && <Link href={school.href}>{oneMapContent.openSchool} →</Link>}</li>)}</ul> : <p className={styles.noNearbySchools}>{oneMapContent.noNearbySchools}</p>}</section>}
        {destination && <div className={styles.routeBox}><span>{oneMapContent.schoolDestination}</span><strong>{destination.title}</strong><div className={styles.routeModes}>{(Object.keys(oneMapContent.routeType) as OneMapRouteType[]).map((type) => <button type="button" className={routeType === type ? styles.activeMode : ""} key={type} onClick={() => setRouteType(type)}>{oneMapContent.routeType[type]}</button>)}</div><button className={styles.routeButton} type="button" onClick={() => void planRoute()} disabled={!origin || busy === "route"}>{busy === "route" ? oneMapContent.routing : oneMapContent.route}</button>{route && <p className={styles.routeSummary}>{oneMapContent.routeSummary(formatDistance(route.distance, oneMapContent), formatMinutes(route.time, oneMapContent))}</p>}</div>}
        {destination && <div className={styles.nearbyBox}><span>{oneMapContent.nearby}</span><div className={styles.nearbyActions}><button type="button" onClick={() => void loadNearby("mrt")} disabled={busy === "nearby"}>{oneMapContent.nearbyMrt}</button><button type="button" onClick={() => void loadNearby("bus")} disabled={busy === "nearby"}>{oneMapContent.nearbyBus}</button></div>{nearby.length > 0 && <ul>{nearby.slice(0, 5).map((stop, index) => <li key={`${stop.id || stop.name}-${index}`}><strong>{stop.name || "—"}</strong><small>{stop.road || ""}</small></li>)}</ul>}{nearby.length === 0 && busy !== "nearby" && <small>{oneMapContent.noNearbyResults}</small>}</div>}
        {error && <p className={styles.error} role="status">{error}</p>}
      </aside>
    </div>
  </section>;
}

export type { MarkerData };
