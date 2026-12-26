import type { PlacedStop, TripMode, TripStop } from '../types/trip';

/** [name, aliases separated by |, state or 'region'/'country', country code, lat, lon, weight] */
export type PlaceRow = [string, string, string, string, number, number, number];

export interface PlaceIndex {
  rows: PlaceRow[];
  names: string[][];
}

const COORDINATES = /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/;
const EXACT_MATCH = 1000;

const PLAIN = /^[a-z0-9]+(?: [a-z0-9]+)*$/;

export const normalise = (text: string) => {
  const lower = text.toLowerCase();
  // Most of the 70,000 names need nothing more; skipping the rest keeps phones quick
  if (PLAIN.test(lower)) return lower;
  return lower
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
};

let regionNames: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export function buildPlaceIndex(rows: PlaceRow[]): PlaceIndex {
  return {
    rows,
    names: rows.map((p) => [normalise(p[0]), ...(p[1] ? p[1].split('|').map(normalise) : [])]),
  };
}

type Point = { lat: number; lon: number };

/** Straight-line distance in km. */
export function distanceKm(a: Point, b: Point): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const defaultMode = (a: Point, b: Point): TripMode =>
  distanceKm(a, b) > 650 ? 'flight' : 'car';

export const isPlaced = (s: TripStop | undefined): s is PlacedStop =>
  Boolean(s) && s!.lat !== null && s!.lon !== null;

export const newStop = (patch: Partial<TripStop> = {}): TripStop => ({
  id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
  query: '',
  name: '',
  country: '',
  lat: null,
  lon: null,
  mode: '',
  ...patch,
});

/** Finds places by name. "Paris, France" narrows by country or state; nearer places rank higher. */
export function searchPlaces(index: PlaceIndex, query: string, near?: Point, limit = 6) {
  const [head, ...tail] = query.split(',');
  const key = normalise(head);
  const area = normalise(tail.join(' '));
  if (!key) return [];

  const hits: Array<{ score: number; exact: boolean; row: PlaceRow }> = [];
  index.rows.forEach((row, i) => {
    let match = 0;
    for (const n of index.names[i]) {
      if (n === key) match = EXACT_MATCH;
      else if (n.startsWith(key)) match = Math.max(match, 500);
      else if (key.length > 2 && n.includes(` ${key}`)) match = Math.max(match, 250);
    }
    if (!match) return;
    if (area && !normalise(`${row[2]} ${countryName(row[3])} ${row[3]}`).includes(area)) return;
    let score = match + Math.log10(row[6] + 10) * 30;
    if (near) score -= Math.min(55, distanceKm(near, { lat: row[4], lon: row[5] }) / 90);
    hits.push({ score, exact: match === EXACT_MATCH, row });
  });

  const seen = new Set<string>();
  return hits
    .sort((a, b) => b.score - a.score)
    .filter(({ row }) => {
      const id = `${row[0]}|${row[2]}|${row[3]}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, limit);
}

export const placeToStop = (row: PlaceRow): Partial<TripStop> => ({
  query: row[0],
  name: row[0],
  country: row[3],
  lat: row[4],
  lon: row[5],
});

/** Turns typed text into a position, or marks the stop as not found. */
export function resolveStop(index: PlaceIndex, stop: TripStop, near?: Point): TripStop {
  const c = stop.query.match(COORDINATES);
  if (c && Math.abs(Number(c[1])) <= 90 && Math.abs(Number(c[2])) <= 180) {
    const name = stop.query.replace(COORDINATES, '').replace(/[\s,:@-]+$/, '').trim();
    return { ...stop, name: name || 'Pinned spot', country: '', lat: Number(c[1]), lon: Number(c[2]) };
  }
  const hit = searchPlaces(index, stop.query, near, 1)[0];
  if (hit && (hit.exact || normalise(stop.query).length > 4)) return { ...stop, ...placeToStop(hit.row) };
  return { ...stop, name: stop.query, country: '', lat: null, lon: null };
}

const MODE_WORDS: Record<string, TripMode> = {
  flight: 'flight', plane: 'flight', air: 'flight', helicopter: 'helicopter',
  chopper: 'helicopter', heli: 'helicopter', train: 'train', bus: 'bus', car: 'car', taxi: 'car',
  cab: 'car', road: 'car', bike: 'bike', motorbike: 'bike', boat: 'boat', ferry: 'boat', ship: 'boat',
  foot: 'walk', walk: 'walk',
};
const BY_MODE = new RegExp(`\\s+(?:by|on)\\s+(?:an?\\s+)?(${Object.keys(MODE_WORDS).join('|')})$`, 'i');

/** Reads "Delhi, Agra by train, Paris, France" as separate stops with how each was reached. */
export function parseStops(index: PlaceIndex, text: string): TripStop[] {
  const coords: string[] = [];
  const safe = text.replace(new RegExp(COORDINATES, 'g'), (m) => `\u0001${coords.push(m) - 1}\u0002`);
  const out: TripStop[] = [];

  for (const line of safe.split(/\n|→|->|=>|>|;|\||\bthen\b|\s+to\s+/i)) {
    let last: TripStop | null = null;
    for (const raw of line.split(',')) {
      let mode: TripMode | '' = '';
      const word = raw
        .trim()
        .replace(BY_MODE, (_, m: string) => {
          mode = MODE_WORDS[m.toLowerCase()];
          return '';
        })
        .replace(/\u0001(\d+)\u0002/g, (_, i) => coords[Number(i)])
        .trim();
      if (!word) continue;

      // A state or country right after a place name belongs to that place
      if (last && !COORDINATES.test(word) && !last.query.includes(',')) {
        const key = normalise(word);
        const isArea = index.rows.some(
          (p, i) => (p[2] === 'region' || p[2] === 'country') && index.names[i][0] === key
        );
        const hit = isArea ? searchPlaces(index, `${last.query},${word}`, undefined, 1)[0] : undefined;
        if (hit?.exact && normalise(hit.row[0]) !== key) {
          last.query += `, ${word}`;
          last.mode = last.mode || mode;
          continue;
        }
      }
      last = newStop({ query: word, name: word, mode });
      out.push(last);
    }
  }
  return out;
}

export function formatDistance(km: number, unit: 'km' | 'mi', estimated = false): string {
  return `${estimated ? '~' : ''}${Math.round(unit === 'mi' ? km * 0.621371 : km).toLocaleString('en-IN')} ${unit}`;
}
