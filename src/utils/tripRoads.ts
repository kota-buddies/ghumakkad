import type { PlacedStop, TripMode } from '../types/trip';
import { SAMPLE_ROADS } from '../data/sampleRoads';

/** A real road between two stops, from OpenStreetMap data. */
export interface RoadLeg {
  km: number;
  /** [lon, lat] along the road. */
  line: Array<[number, number]>;
}

/*
 * OSRM's public server is free but shared and comes without guarantees, so every answer is kept
 * and requests go one at a time. Point VITE_ROUTING_URL at another OSRM server for heavy traffic.
 */
const ROUTING_URL = import.meta.env.VITE_ROUTING_URL || 'https://router.project-osrm.org';
const STORAGE_KEY = 'ghumakkad_roads_v1';
const MAX_SAVED = 120;
/** A stop further than this from any road is on an island or up a mountain: don't trust the route. */
const MAX_SNAP_METRES = 15000;

export const usesRoads = (mode: TripMode) => mode !== 'flight' && mode !== 'boat';

export const roadKey = (from: PlacedStop, to: PlacedStop) =>
  [from.lon, from.lat, to.lon, to.lat].map((n) => n.toFixed(3)).join(',');

/** null means "asked, and there is no road". */
const roads = new Map<string, RoadLeg | null>(Object.entries(SAMPLE_ROADS));
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as Array<[string, RoadLeg | null]>;
  saved.forEach(([key, leg]) => roads.set(key, leg));
} catch {
  // Start without saved roads
}

const save = () => {
  try {
    const own = [...roads].filter(([key]) => !(key in SAMPLE_ROADS));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(own.slice(-MAX_SAVED)));
  } catch {
    // Storage full: they are fetched again next time
  }
};

export const getRoad = (from: PlacedStop, to: PlacedStop) => roads.get(roadKey(from, to));

interface OsrmAnswer {
  code: string;
  routes?: Array<{ distance: number; geometry: { coordinates: Array<[number, number]> } }>;
  waypoints?: Array<{ distance: number }>;
}

/** Looks up one road and keeps the answer. Throws when the server can't be reached. */
export async function fetchRoad(from: PlacedStop, to: PlacedStop, signal: AbortSignal): Promise<void> {
  const key = roadKey(from, to);
  const [a, b, c, d] = key.split(',');
  const res = await fetch(
    `${ROUTING_URL}/route/v1/driving/${a},${b};${c},${d}?overview=simplified&geometries=geojson`,
    { signal }
  );
  // OSRM answers 400 with a code when no road joins the two places
  if (!res.ok && res.status !== 400) throw new Error(`Routing failed (${res.status})`);
  const answer = (await res.json()) as OsrmAnswer;
  const route = answer.code === 'Ok' ? answer.routes?.[0] : undefined;
  const nearRoad = answer.waypoints?.every((w) => w.distance < MAX_SNAP_METRES);
  roads.set(
    key,
    route && nearRoad ? { km: route.distance / 1000, line: route.geometry.coordinates } : null
  );
  save();
}
