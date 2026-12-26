import { drawLabelLine, finalLabels } from './labelLayout';
import type { PlacedStop, TripMode, TripSettings, TripSize, TripStop, TripStyleKey } from '../types/trip';
import type { PlaceIndex, PlaceRow } from './tripPlaces';
import type { StopPhoto } from './tripPhotos';
import { buildPlaceIndex, defaultMode, distanceKm, formatDistance, isPlaced, newStop } from './tripPlaces';
import { getRoad, usesRoads } from './tripRoads';

/*
 * Everything on the map lives in Web Mercator units: the world is WORLD wide, y grows downwards.
 * A camera is a centre plus a scale in design pixels per unit. Frames are laid out in design
 * pixels (1080 on the short side) and scaled to whatever canvas they are drawn on.
 */
const WORLD = 1e6;
const TAU = Math.PI * 2;
/** Point spacing of the simplified outlines used when zoomed far out. */
const COARSE = 70;
const PATH_STEPS = 240;
/** How far, in path steps, corners of a real road are rounded off. */
const ROUNDING = 13;
/** Roads run about this much longer than a straight line; used until the real road is known. */
const DETOUR = 1.2;
export const TEXT_FONT = '"Plus Jakarta Sans", system-ui, sans-serif';
export const DISPLAY_FONT = '"Bricolage Grotesque", system-ui, sans-serif';
const HAND_FONT = '"Caveat", "Bradley Hand", cursive';
export const INK = '#111915';
/** The modern look of each map style: sticker coasts, sparkly seas, pill labels and gradient cards. */
export interface StyleKit {
  /** Text on labels, sea names and cards */
  ink: string;
  /** Label borders, sticker outlines and the hearts in the sea */
  pop: string;
  /** Soft drop shadow under labels and captions */
  shadow: string;
  /** Rim around the land */
  coast: string;
  /** Sea gradient, after the style's own sea colour */
  sky: [string, string];
  card: [string, string, string];
  pill: string;
  /** Beside the arrival caption (top right, left) and after the title on the end card */
  emoji: [string, string];
  /** Body and stripe colours of the bus, car, train and helicopter */
  ride: [string, string];
  /** Distance pill fades from `pop` into `shadow` instead of staying solid */
  fade?: boolean;
}

type Box = [number, number, number, number];
type Coords = ArrayLike<number>;
interface Shape {
  full: Coords;
  box: Box;
  /** Versions with fewer points, by zoom level. */
  levels: Map<number, Coords>;
}
interface Line extends Shape {
  kind: 'india' | 'state' | 'major' | 'minor';
}
export interface TripMap {
  land: Shape[];
  lakes: Shape[];
  lines: Line[];
  places: PlaceIndex;
}
interface Layers {
  land: Path2D;
  lakes: Path2D;
  india: Path2D;
  state: Path2D;
  major: Path2D;
  minor: Path2D;
}
interface Camera {
  x: number;
  y: number;
  scale: number;
}
interface Label {
  x: number;
  y: number;
  name: string;
  /** Index of the first stop at this place. */
  first: number;
  width: number;
  side: 'right' | 'left' | 'top' | 'bottom';
}
interface RoutePoint extends Camera {
  stop: PlacedStop;
  label: Label;
}
interface Leg {
  from: RoutePoint;
  to: RoutePoint;
  mode: TripMode;
  points: Array<[number, number]>;
  lengths: number[];
  km: number;
  estimated: boolean;
  scale: number;
}
interface City {
  x: number;
  y: number;
  name: string;
  /** Scale from which the name has room. */
  minScale: number;
}
export interface TripStats {
  countries: number;
  places: number;
  km: number;
  /** True while any leg's road is unknown. */
  estimated: boolean;
}
export interface TripRoute {
  map: TripMap;
  /** Layout size in design pixels. */
  width: number;
  height: number;
  /** Size of the finished video. */
  size: TripSize;
  points: RoutePoint[];
  legs: Leg[];
  labels: Label[];
  cities: City[];
  overview: Camera;
  originX: number;
  originY: number;
  stats: TripStats;
  intro: number;
  firstStop: number;
  dwell: number;
  legTimes: Array<[number, number]>;
  outro: number;
  outroEnd: number;
  duration: number;
}

export const TRIP_STYLES: Record<
  TripStyleKey,
  { label: string; sea: string; shallow: string; land: string; border: string; state: string; city: string; road: string; highway: string; haze: string; ink?: string; side?: string; dark?: boolean; /** Route line and pins */ route: string; kit: StyleKit }
> = {
  journal: { label: 'Toy', route: '#FF5A5F', sea: '#5CCBCB', shallow: '#93E0DB', land: '#FFF1D2', border: '#CF9A63', state: '#EED7A8', city: '#8A6A45', road: '#FFFAEC', highway: '#FFD27A', haze: '#D6F4EF', ink: '#4A3B52', side: '#E79A5B', kit: { ink: '#4A3B52', pop: '#F2683A', shadow: '#F2B680', coast: '#FFFFFF', sky: ['#8FE3D6', '#FFE7B8'], card: ['#FFE1B8', '#FFC9A8', '#A8EBDD'], pill: '#FFFFFF', emoji: ['🧸', '🎈'], ride: ['#F2683A', '#FFD27A'] } },
  classic: { label: 'Classic', route: '#2F7BFF', sea: '#8FD3F4', shallow: '#B4E3F9', land: '#E6F2DA', border: '#8A9A86', state: '#BCCDB4', city: '#4F5F55', road: '#FFFFFF', highway: '#FFD98A', haze: '#DDF3FC', kit: { ink: '#2F4A5C', pop: '#3FA9F5', shadow: '#9CCBE6', coast: '#FFFFFF', sky: ['#BDE6FA', '#E6F7D9'], card: ['#DDF3FC', '#C8E8FF', '#E6F2DA'], pill: '#FFFFFF', emoji: ['🗺️', '☁️'], ride: ['#3FA9F5', '#FFD98A'] } },
  atlas: { label: 'Atlas', route: '#D2453A', sea: '#86CBDD', shallow: '#AEDFE8', land: '#F8EDCF', border: '#A5774C', state: '#DFCCA2', city: '#6D5A3B', road: '#FFFAEC', highway: '#F0D49A', haze: '#DDF1F2', kit: { ink: '#5A4630', pop: '#C9843D', shadow: '#D9BE8E', coast: '#FFFFFF', sky: ['#B5E0EA', '#F8E6C4'], card: ['#F8EDCF', '#F3D9B0', '#CFEAF0'], pill: '#FFFFFF', emoji: ['🧭', '📍'], ride: ['#C9843D', '#86CBDD'] } },
  green: { label: 'Green', route: '#FF7A1A', sea: '#3F9DBF', shallow: '#6FBDD4', land: '#CFE2A4', border: '#5F7D3A', state: '#B2CB84', city: '#3F5426', road: '#E3F0C4', highway: '#F2E6A0', haze: '#C4E3E6', kit: { ink: '#2E4220', pop: '#5DA832', shadow: '#A8C98A', coast: '#F4FBE6', sky: ['#6FC2C9', '#CFE8A8'], card: ['#E3F0C4', '#CFE6B0', '#BFE3E6'], pill: '#FFFFFF', emoji: ['🌿', '🌴'], ride: ['#5DA832', '#F2E6A0'] } },
  night: { label: 'Night', route: '#FFD24A', sea: '#0B1830', shallow: '#142A4E', land: '#2A4168', border: '#8AA3CB', state: '#3B5580', city: '#B6C7E4', road: '#334C76', highway: '#4A6796', haze: '#1B2C52', dark: true, kit: { ink: '#FFFFFF', pop: '#7DA8FF', shadow: '#05091A', coast: '#7DA8FF', sky: ['#1E1A4A', '#2A1E5C'], card: ['#24305A', '#3A2C6E', '#1B3A5C'], pill: '#1E2B4E', emoji: ['🌙', '⭐'], ride: ['#7DA8FF', '#FFE28A'] } },
  rose: { label: 'Rose', route: '#C2185B', sea: '#F2B3BD', shallow: '#F8CCD2', land: '#FFF5EF', border: '#B5667A', state: '#F0D5D0', city: '#8A4A5B', road: '#FBE6E1', highway: '#F5CFC6', haze: '#FBE1E3', kit: { ink: '#7A3A4E', pop: '#D9507A', shadow: '#F0A8B8', coast: '#FFFFFF', sky: ['#F8C9D4', '#FFE4D6'], card: ['#FFE4E8', '#F8CCD8', '#FFE9D6'], pill: '#FFFFFF', emoji: ['🌸', '🎀'], ride: ['#D9507A', '#FFE4D6'] } },
  /** Gen Z: cute pastel — lavender sea, milky-pink land, bubblegum edges, butter highways, mint route */
  genz: { label: 'Gen Z', sea: '#C9B6FF', shallow: '#DFD3FF', land: '#FFF3F8', border: '#FF8FC7', state: '#FFD3E6', city: '#7A4E8C', road: '#FFFFFF', highway: '#FFE38A', haze: '#ECE3FF', ink: '#8A6BD1', side: '#FFB0D4', route: '#3FCFA0', kit: { ink: '#5B3A8C', pop: '#FF7DBE', shadow: '#B79CFF', coast: '#FFFFFF', sky: ['#F6C8EC', '#BDEBFF'], card: ['#FFC9E5', '#DCCBFF', '#BFF3E2'], pill: '#FFFFFF', emoji: ['✨', '💖'], ride: ['#FF7DBE', '#7FE6C4'], fade: true } },
  paper: { label: 'Paper', route: '#E5383B', sea: '#DCDCD8', shallow: '#E8E8E5', land: '#FFFFFF', border: '#777777', state: '#DDDDDD', city: '#666666', road: '#F0F0F0', highway: '#DADADA', haze: '#F1F1EF', kit: { ink: '#222222', pop: '#222222', shadow: '#9A9A9A', coast: '#FFFFFF', sky: ['#E8E8E5', '#F4F4F2'], card: ['#FFFFFF', '#F1F1EF', '#E8E8E5'], pill: '#FFFFFF', emoji: ['✏️', '📌'], ride: ['#222222', '#E8E8E5'] } },
};

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const smooth = (p: number) => p * p * (3 - 2 * p);

export const mercatorX = (lon: number) => ((lon + 180) / 360) * WORLD;
export const mercatorY = (lat: number) => {
  const a = (clamp(lat, -85, 85) * Math.PI) / 180;
  return (0.5 - Math.log(Math.tan(Math.PI / 4 + a / 2)) / TAU) * WORLD;
};

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** Files hold rounded Mercator units as [x, y, dx, dy, dx, dy, …]. */
function decode(deltas: number[], closed: boolean): Shape {
  let full = new Float64Array(deltas.length);
  let x = 0;
  let y = 0;
  let shift = 0;
  for (let i = 0; i < deltas.length; i += 2) {
    x += deltas[i];
    y += deltas[i + 1];
    // Outlines that cross the date line jump a whole world: carry on past the edge instead
    if (i && Math.abs(x + shift - full[i - 2]) > WORLD / 2) {
      shift -= Math.sign(x + shift - full[i - 2]) * WORLD;
    }
    full[i] = x + shift;
    full[i + 1] = y;
  }
  const n = full.length;
  if (closed && Math.abs(full[n - 2] - full[0]) > WORLD / 2) {
    // Antarctica circles the pole, so close it along the bottom edge
    const floor = mercatorY(-85);
    full = Float64Array.from([...full, full[n - 2], floor, full[0], floor]);
  }

  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < full.length; i += 2) {
    box[0] = Math.min(box[0], full[i]);
    box[1] = Math.min(box[1], full[i + 1]);
    box[2] = Math.max(box[2], full[i]);
    box[3] = Math.max(box[3], full[i + 1]);
  }
  return { full, box, levels: new Map() };
}

type LineRow = [Line['kind'], number[]];
let mapPromise: Promise<TripMap> | null = null;

/** Loads the world map and place list once; about 8 MB, 2.5 MB compressed. */
export function loadTripMap(): Promise<TripMap> {
  const get = async (name: string) => {
    const res = await fetch(`${import.meta.env.BASE_URL}data/trip/${name}.json`);
    if (!res.ok) throw new Error(`Could not load ${name} (${res.status}).`);
    return res.json();
  };
  mapPromise ??= Promise.all([get('land'), get('lakes'), get('borders'), get('roads'), get('places')])
    .then(([land, lakes, borders, roads, places]: [number[][][], number[][][], LineRow[], LineRow[], PlaceRow[]]) => ({
      land: land.flatMap((polygon) => polygon.map((ring) => decode(ring, true))),
      lakes: lakes.flatMap((polygon) => polygon.map((ring) => decode(ring, true))),
      lines: [...borders, ...roads].map(([kind, line]) => ({ kind, ...decode(line, false) })),
      places: buildPlaceIndex(places),
    }))
    .catch((err) => {
      mapPromise = null;
      throw err;
    });
  return mapPromise;
}

// ---------------------------------------------------------------------------
// Map outlines as canvas paths, relative to the route's first stop for precision
// ---------------------------------------------------------------------------

/** Sutherland–Hodgman, so a short trip doesn't draw all of Eurasia at full detail. */
function clipRing(ring: Coords, box: Box): number[] {
  let points = Array.from(ring);
  for (let edge = 0; edge < 4 && points.length; edge++) {
    const vertical = edge % 2 === 1;
    const limit = box[edge];
    const inside = (x: number, y: number) => {
      const v = vertical ? y : x;
      return edge > 1 ? v <= limit : v >= limit;
    };
    const out: number[] = [];
    let px = points[points.length - 2];
    let py = points[points.length - 1];
    let wasInside = inside(px, py);
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i];
      const y = points[i + 1];
      const isInside = inside(x, y);
      if (isInside !== wasInside) {
        const t = vertical ? (limit - py) / (y - py) : (limit - px) / (x - px);
        out.push(px + (x - px) * t, py + (y - py) * t);
      }
      if (isInside) out.push(x, y);
      px = x;
      py = y;
      wasInside = isInside;
    }
    points = out;
  }
  return points;
}

/** The outline without bends too small to see up to this zoom level. */
function atLevel(shape: Shape, level: number): Coords {
  let kept = shape.levels.get(level);
  if (!kept) {
    const { full } = shape;
    const step = 0.7 / 2 ** level;
    const last = full.length - 2;
    const out = [full[0], full[1]];
    for (let i = 2; i <= last; i += 2) {
      const k = out.length;
      if (i === last || Math.hypot(full[i] - out[k - 2], full[i + 1] - out[k - 1]) >= step) out.push(full[i], full[i + 1]);
    }
    kept = out.length < full.length ? Float64Array.from(out) : full;
    shape.levels.set(level, kept);
  }
  return kept;
}

/** What is inside the box, in the detail of `level`. Wide views leave out small islands, roads and states. */
function buildLayers(map: TripMap, originX: number, originY: number, box: Box, level: number, wide: boolean): Layers {
  const layers: Layers = {
    land: new Path2D(),
    lakes: new Path2D(),
    india: new Path2D(),
    state: new Path2D(),
    major: new Path2D(),
    minor: new Path2D(),
  };
  const add = (path: Path2D, shape: Shape, closed: boolean) => {
    // Repeat the world on both sides so routes can cross the Pacific
    for (const shift of [-WORLD, 0, WORLD]) {
      const [x0, y0, x1, y1] = shape.box;
      if (x0 + shift > box[2] || x1 + shift < box[0] || y0 > box[3] || y1 < box[1]) continue;
      let pts = atLevel(shape, level);
      if (closed && pts.length > 400) pts = clipRing(pts, [box[0] - shift, box[1], box[2] - shift, box[3]]);
      if (pts.length < 4) continue;
      path.moveTo(pts[0] + shift - originX, pts[1] - originY);
      for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i] + shift - originX, pts[i + 1] - originY);
      if (closed) path.closePath();
    }
  };
  const visible = (s: Shape) => !wide || s.box[2] - s.box[0] > COARSE * 2;
  map.land.filter(visible).forEach((s) => add(layers.land, s, true));
  map.lakes.filter(visible).forEach((s) => add(layers.lakes, s, true));
  for (const line of map.lines) if (!wide || line.kind === 'india') add(layers[line.kind], line, false);
  return layers;
}

let seenCache: { map: TripMap; x: number; y: number; level: number; wide: boolean; box: Box; layers: Layers } | null = null;
/** The land around the camera. Kept until the camera leaves it or zooms, as drawing all of a long trip's coast is slow. */
function seenLayers({ map, originX: x, originY: y }: TripRoute, seen: Box, scale: number): Layers {
  const level = Math.ceil(Math.log2(scale));
  const wide = scale < 1 / COARSE;
  const c = seenCache;
  const fits =
    c && c.map === map && c.x === x && c.y === y && c.level === level && c.wide === wide &&
    c.box[0] <= seen[0] && c.box[1] <= seen[1] && c.box[2] >= seen[2] && c.box[3] >= seen[3];
  if (fits) return c.layers;
  const spareX = (seen[2] - seen[0]) * 0.3;
  const spareY = (seen[3] - seen[1]) * 0.3;
  const box: Box = [seen[0] - spareX, seen[1] - spareY, seen[2] + spareX, seen[3] + spareY];
  seenCache = { map, x, y, level, wide, box, layers: buildLayers(map, x, y, box, level, wide) };
  return seenCache.layers;
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

/** Flights, helicopters and boats arc; road and rail wander a little so they don't look ruled. */
function legPath(from: Camera, to: Camera, mode: TripMode, index: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  let nx = -dy / d;
  let ny = dx / d;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const arc = mode === 'flight' ? 0.2 : mode === 'boat' ? 0.13 : mode === 'helicopter' ? 0.1 : 0;
  const wander = arc ? 0 : mode === 'train' || mode === 'bus' ? 0.03 : 0.045;
  const sign = index % 2 ? 1 : -1;
  const points: Array<[number, number]> = [];
  const lengths = [0];
  for (let k = 0; k <= PATH_STEPS; k++) {
    const t = k / PATH_STEPS;
    const wave = (Math.sin(t * Math.PI * 3) * 0.8 + Math.sin(t * Math.PI * 5) * 0.35) * Math.sin(Math.PI * t);
    const off = d * (arc * 4 * t * (1 - t) + wander * sign * wave);
    points.push([from.x + dx * t + nx * off, from.y + dy * t + ny * off]);
    if (k) lengths.push(lengths[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  }
  return { points, lengths };
}

/** Rounds off corners. Both ends stay exactly where they are. */
function roundCorners(points: Array<[number, number]>) {
  const last = points.length - 1;
  let out = points;
  for (let pass = 0; pass < 3; pass++) {
    const src = out;
    // Past the ends, mirror the path through its end point
    const at = (i: number, axis: 0 | 1) =>
      i < 0 ? 2 * src[0][axis] - src[-i][axis] : i > last ? 2 * src[last][axis] - src[2 * last - i][axis] : src[i][axis];
    out = src.map((_, i) => {
      let x = 0;
      let y = 0;
      for (let j = i - ROUNDING; j <= i + ROUNDING; j++) {
        x += at(j, 0);
        y += at(j, 1);
      }
      return [x / (ROUNDING * 2 + 1), y / (ROUNDING * 2 + 1)];
    });
  }
  return out;
}

/** A real road, resampled to even steps between the two stops and gently rounded. */
function roadPath(from: Camera, to: Camera, line: Array<[number, number]>) {
  const raw: Array<[number, number]> = [[from.x, from.y]];
  for (const [lon, lat] of line) {
    let x = mercatorX(lon);
    const prev = raw[raw.length - 1][0];
    while (x - prev > WORLD / 2) x -= WORLD;
    while (prev - x > WORLD / 2) x += WORLD;
    raw.push([x, mercatorY(lat)]);
  }
  raw.push([to.x, to.y]);
  const along = [0];
  for (let i = 1; i < raw.length; i++) {
    along.push(along[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  }
  const total = along[along.length - 1];
  const even: Array<[number, number]> = [];
  let j = 1;
  for (let k = 0; k <= PATH_STEPS; k++) {
    const target = (total * k) / PATH_STEPS;
    while (j < raw.length - 1 && along[j] < target) j++;
    const p = (target - along[j - 1]) / (along[j] - along[j - 1] || 1);
    even.push([mix(raw[j - 1][0], raw[j][0], p), mix(raw[j - 1][1], raw[j][1], p)]);
  }
  const points = roundCorners(even);
  const lengths = [0];
  for (let k = 1; k <= PATH_STEPS; k++) {
    lengths.push(lengths[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  }
  return { points, lengths };
}

/** Road distance for land travel, great-circle distance for flights, helicopters and boats. */
function measureLeg(from: PlacedStop, to: PlacedStop) {
  const mode = to.mode || defaultMode(from, to);
  const straight = distanceKm(from, to);
  if (!usesRoads(mode)) return { mode, km: straight, estimated: false, road: null };
  const road = getRoad(from, to);
  return road
    ? { mode, km: road.km, estimated: false, road }
    : { mode, km: straight * DETOUR, estimated: straight > 0, road: null };
}

export function getTripStats(stops: TripStop[]): TripStats {
  const placed = stops.filter(isPlaced);
  const legs = placed.slice(1).map((to, i) => measureLeg(placed[i], to));
  return {
    countries: new Set(placed.map((s) => s.country).filter(Boolean)).size,
    places: new Set(placed.map((s) => `${s.name}|${s.lat.toFixed(2)}|${s.lon.toFixed(2)}`)).size,
    km: legs.reduce((sum, l) => sum + l.km, 0),
    estimated: legs.some((l) => l.estimated),
  };
}

/** Value and label pairs, e.g. [["1", "country"], ["6", "places"], ["1,777", "km"]]. */
export function describeStats(stats: TripStats, unit: 'km' | 'mi'): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (stats.countries) out.push([String(stats.countries), stats.countries === 1 ? 'country' : 'countries']);
  out.push([String(stats.places), stats.places === 1 ? 'place' : 'places']);
  if (stats.km >= 1) out.push([formatDistance(stats.km, unit, stats.estimated).split(' ')[0], unit]);
  return out;
}

export function buildTripRoute(map: TripMap, stops: TripStop[], settings: TripSettings, size: TripSize): TripRoute | null {
  const placed = stops.filter(isPlaced);
  if (!placed.length) return null;
  // Less tall videos are laid out on a bigger sheet, so words and lines don't crowd them
  const sheet = clamp(1480 / size.height, 1, 1.4);
  const width = size.width * sheet;
  const height = size.height * sheet;
  const short = Math.min(width, height);

  // Positions, taking the short way round the world
  const points: RoutePoint[] = [];
  placed.forEach((stop, i) => {
    let x = mercatorX(stop.lon);
    if (i) {
      const prev = points[i - 1].x;
      while (x - prev > WORLD / 2) x -= WORLD;
      while (prev - x > WORLD / 2) x += WORLD;
    }
    points.push({ stop, x, y: mercatorY(stop.lat), scale: 0, label: null as unknown as Label });
  });

  const legs: Leg[] = points.slice(1).map((to, i) => {
    const from = points[i];
    const { mode, km, estimated, road } = measureLeg(from.stop, to.stop);
    const path = road ? roadPath(from, to, road.line) : legPath(from, to, mode, i);
    return { from, to, mode, km, estimated, ...path, scale: 0 };
  });

  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of [...points.map((p) => [p.x, p.y]), ...legs.flatMap((l) => l.points)]) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }

  // Camera scales. Padding (left, top, right, bottom) leaves room for the stats card at the end.
  const maxScale = short / 2600;
  const minScale = (short / WORLD) / 1.9;
  const tall = height > width;
  const padTop = tall ? (height > 1500 ? 0.27 : 0.3) : width === height ? 0.34 : 0.32;
  const padBottom = tall && height > 1500 ? 0.2 : 0.13;
  const padSide = tall || width === height ? 0.15 : 0.14;
  const overScale = clamp(
    Math.min(
      (width * (1 - padSide * 2)) / Math.max(1, box[2] - box[0]),
      (height * (1 - padTop - padBottom)) / Math.max(1, box[3] - box[1])
    ),
    minScale,
    maxScale * 0.7
  );
  const overview: Camera = {
    scale: overScale,
    x: (box[0] + box[2]) / 2,
    y: (box[1] + box[3]) / 2 + (((padBottom - padTop) / 2) * height) / overScale,
  };
  for (const l of legs) {
    l.scale = clamp(
      Math.min(
        (width * 0.62) / Math.max(1, Math.abs(l.to.x - l.from.x)),
        (height * 0.4) / Math.max(1, Math.abs(l.to.y - l.from.y))
      ),
      minScale,
      maxScale * 0.8
    );
  }
  points.forEach((p, i) => {
    const near = [legs[i - 1], legs[i]].filter(Boolean).map((l) => l.scale);
    p.scale = clamp(near.length ? Math.max(...near) * 1.25 : maxScale * 0.3, overScale, maxScale);
    if (near.length > 1) p.scale = Math.min(p.scale, Math.min(...near) * 5);
  });

  // One name per place, on whichever side is free in the final view
  const labels: Label[] = [];
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `700 40px ${TEXT_FONT}`;
  points.forEach((p, i) => {
    let label = labels.find(
      (l) => l.name === p.stop.name && Math.abs((l.x - p.x) % WORLD) < 20 && Math.abs(l.y - p.y) < 20
    );
    if (!label) {
      label = {
        x: p.x, y: p.y, name: p.stop.name, first: i,
        width: ctx.measureText(p.stop.name).width + 36, side: 'right',
      };
      labels.push(label);
    }
    p.label = label;
  });
  const screen = (l: Label) => ({
    x: (l.x - overview.x) * overScale + width / 2,
    y: (l.y - overview.y) * overScale + height / 2,
  });
  const taken: Array<{ owner: Label | null; box: Box }> = labels.map((l) => {
    const { x, y } = screen(l);
    return { owner: l, box: [x - 16, y - 16, x + 16, y + 16] };
  });
  taken.push({ owner: null, box: [0, 0, width, height * (padTop - 0.05)] });
  for (const l of labels) {
    const { x, y } = screen(l);
    let best: { cost: number; side: Label['side']; box: Box } | null = null;
    for (const side of ['right', 'left', 'top', 'bottom'] as const) {
      const [dx, dy] = labelOffset(side, l.width);
      const b: Box = [x + dx, y + dy, x + dx + l.width, y + dy + LABEL_HEIGHT];
      let cost = b[0] < 20 || b[2] > width - 20 ? 1.5 : 0;
      for (const o of taken) {
        if (o.owner !== l && o.box[0] < b[2] && o.box[2] > b[0] && o.box[1] < b[3] && o.box[3] > b[1]) cost++;
      }
      if (!best || cost < best.cost) best = { cost, side, box: b };
    }
    l.side = best!.side;
    if (best!.cost < 1) taken.push({ owner: null, box: best!.box });
  }

  // Timing in seconds
  const v = 1 / (settings.speed || 1);
  const dwell = Math.max(0.65, 1.1 * v);
  const intro = settings.title.trim() ? 1.7 * v + 0.3 : 0.7 * v + 0.2;
  const firstStop = intro + 1.3 * v;
  let t = firstStop + 0.5 * v;
  const legTimes = legs.map((l, i): [number, number] => {
    const start = t;
    const end = start + clamp(1.5 + Math.log10(1 + l.km / 60) * 1.15, 1.5, 3.6) * v;
    // Coming back to a place is only a quick pass: it had its moment the first time
    t = end + (points[i + 1].label.first === i + 1 ? dwell : 0.25);
    return [start, end];
  });
  const outro = t;
  const outroEnd = outro + 1.5 * v;

  const originX = points[0].x;
  const originY = points[0].y;
  return {
    map, width, height, size, points, legs, labels, overview, originX, originY,
    cities: nearbyCities(map.places.rows, labels, box),
    stats: getTripStats(stops),
    intro, firstStop, dwell, legTimes, outro, outroEnd,
    duration: outroEnd + 2.6,
  };
}

/** What shows before any place is added: the usual map around India, standing still, with no places visited. */
export function buildEmptyRoute(map: TripMap, settings: TripSettings, size: TripSize): TripRoute {
  const corners = [
    newStop({ lat: 34, lon: 70, mode: 'flight' }),
    newStop({ lat: 8, lon: 92, mode: 'flight' }),
  ];
  const route = buildTripRoute(map, corners, settings, size)!;
  return { ...route, legs: [], legTimes: [], labels: [], intro: Infinity, duration: 0 };
}

/** Context cities, each with the scale at which its name stops crowding bigger neighbours. */
function nearbyCities(rows: PlaceRow[], labels: Label[], box: Box): City[] {
  const reach = 45000;
  const cities: City[] = [];
  for (const [name, , area, , lat, lon, weight] of rows) {
    if (cities.length >= 420) break;
    // Weight 600000 marks hand-added sights, which aren't cities
    if (area === 'region' || area === 'country' || weight === 600000 || weight < 15000) continue;
    const y = mercatorY(lat);
    if (y < box[1] - reach || y > box[3] + reach) continue;
    const x = [0, -WORLD, WORLD].map((s) => mercatorX(lon) + s).find((v) => v > box[0] - reach && v < box[2] + reach);
    if (x !== undefined) cities.push({ x, y, name, minScale: 0 });
  }
  cities.forEach((c, i) => {
    let toStop = Infinity;
    let toCity = Infinity;
    for (const l of labels) toStop = Math.min(toStop, Math.hypot(c.x - l.x, (c.y - l.y) * 1.4));
    for (let j = 0; j < i; j++) toCity = Math.min(toCity, Math.hypot(c.x - cities[j].x, (c.y - cities[j].y) * 1.9));
    c.minScale = Math.max(190 / toStop, 215 / toCity, 0.004);
  });
  return cities;
}

// ---------------------------------------------------------------------------
// Where everything is at a given second
// ---------------------------------------------------------------------------

export type Moment =
  | { phase: 'intro'; camera: Camera; stop: -1 }
  | { phase: 'zoom' | 'outro'; camera: Camera; stop: number; p: number }
  | { phase: 'stop'; camera: Camera; stop: number; since: number }
  | { phase: 'travel'; camera: Camera; stop: number; p: number; raw: number; index: number; along: number; x: number; y: number };

/** The point this far along a leg; before the start and past the end it carries straight on. */
function pointAt(leg: Leg, distance: number): [number, number] {
  const total = leg.lengths[PATH_STEPS];
  let i = 1;
  while (i < PATH_STEPS && leg.lengths[i] < distance) i++;
  if (distance < 0 || distance > total) {
    // Aim along a longer piece of the path, as the very last step can be tiny
    const [end, inner, over] = distance < 0 ? [0, 6, -distance] : [PATH_STEPS, PATH_STEPS - 6, distance - total];
    const [x, y] = leg.points[end];
    const dx = x - leg.points[inner][0];
    const dy = y - leg.points[inner][1];
    const d = Math.hypot(dx, dy) || 1;
    return [x + (dx / d) * over, y + (dy / d) * over];
  }
  const a = leg.points[i - 1];
  const b = leg.points[i];
  const p = (distance - leg.lengths[i - 1]) / (leg.lengths[i] - leg.lengths[i - 1] || 1);
  return [mix(a[0], b[0], p), mix(a[1], b[1], p)];
}

/** Where something sits near a point of the leg, and which way the path runs under it. */
export function placeOnLeg(leg: Leg, along: number, offset: number, half: number) {
  const back = pointAt(leg, along + offset - half);
  const front = pointAt(leg, along + offset + half);
  return {
    x: (back[0] + front[0]) / 2,
    y: (back[1] + front[1]) / 2,
    heading: Math.atan2(front[1] - back[1], front[0] - back[0]),
  };
}

function pointAlong(leg: Leg, fraction: number) {
  const total = leg.lengths[PATH_STEPS];
  const along = clamp(fraction) * total;
  const [x, y] = pointAt(leg, along);
  let index = 1;
  while (index < PATH_STEPS && leg.lengths[index] < along) index++;
  // The camera follows an average of the path around here, so bends in the road don't shake it
  const reach = Math.min(total / 12, along, total - along);
  let cameraX = 0;
  let cameraY = 0;
  for (let j = -8; j <= 8; j++) {
    const [px, py] = pointAt(leg, along + (reach * j) / 8);
    cameraX += px / 17;
    cameraY += py / 17;
  }
  return { x, y, cameraX, cameraY, index, along };
}

/** Zooms so that the target stays steady on screen instead of swinging past. */
function glide(a: Camera, b: Camera, p: number): Camera {
  const scale = Math.exp(mix(Math.log(a.scale), Math.log(b.scale), p));
  const k = Math.abs(a.scale / b.scale - 1) < 0.02 ? p : (1 / scale - 1 / a.scale) / (1 / b.scale - 1 / a.scale);
  return { scale, x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) };
}

export function momentAt(route: TripRoute, t: number): Moment {
  const { points, legs, overview, legTimes } = route;
  const lastStop = points.length - 1;
  const drift = (p: number): Camera => ({ ...overview, scale: overview.scale * (1 + 0.03 * p) });
  if (t < route.intro) return { phase: 'intro', camera: drift(t / route.intro), stop: -1 };
  if (t < route.firstStop) {
    const p = easeInOut((t - route.intro) / (route.firstStop - route.intro));
    return { phase: 'zoom', p, camera: glide(drift(1), points[0], p), stop: 0 };
  }
  if (t >= route.outro) {
    const p = easeInOut(clamp((t - route.outro) / (route.outroEnd - route.outro)));
    return { phase: 'outro', p, camera: glide(points[lastStop], overview, p), stop: lastStop };
  }
  for (let i = 0; i < legs.length; i++) {
    const [start, end] = legTimes[i];
    if (t < start) return { phase: 'stop', camera: points[i], stop: i, since: t - (i ? legTimes[i - 1][1] : route.firstStop) };
    if (t < end) {
      const leg = legs[i];
      const raw = (t - start) / (end - start);
      const p = smooth(smooth(raw) * 0.6 + raw * 0.4);
      const at = pointAlong(leg, p);
      const a = Math.log(leg.from.scale);
      const b = Math.log(leg.to.scale);
      const pullBack = Math.max(0, (a + b) / 2 - Math.log(leg.scale * 1.05)) * Math.sin(Math.PI * raw) ** 1.2;
      const scale = Math.exp(mix(a, b, smooth(raw)) - pullBack);
      return { phase: 'travel', p, raw, index: at.index, along: at.along, stop: i, x: at.x, y: at.y, camera: { x: at.cameraX, y: at.cameraY, scale } };
    }
  }
  const arrived = legs.length ? legTimes[legs.length - 1][1] : route.firstStop;
  return { phase: 'stop', camera: points[lastStop], stop: lastStop, since: t - arrived };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;

/** Sea names on the journal map, as [name, lat, lon]. */
export const SEAS: Array<[string, number, number]> = [
  ['Arabian Sea', 15.5, 67.5], ['Bay of Bengal', 14.5, 87.5], ['Indian Ocean', -8, 78], ['Andaman Sea', 10.5, 95.8],
  ['South China Sea', 13.5, 114], ['Java Sea', -5, 111.5], ['Persian Gulf', 26.8, 51.5], ['Red Sea', 20.5, 38.3],
  ['Mediterranean Sea', 34.5, 19], ['North Sea', 56, 3.5], ['Atlantic Ocean', 32, -42], ['Caribbean Sea', 15, -74],
  ['Pacific Ocean', 25, -150], ['Pacific Ocean', 18, 145], ['Tasman Sea', -38, 161], ['Sea of Japan', 40, 135],
];

/** Zoomed out further than this, sea names and boats would crowd each other. */
export const SEAS_FROM = 0.006;

/** Gen Z sea: twinkling sparkles, hearts and dots pinned to the map instead of waves. */
function drawSparkles(c: Ctx, camera: Camera, w: number, h: number, cx: number, cy: number, t: number, kit: StyleKit) {
  const level = Math.log2(125 / camera.scale);
  const step = 2 ** Math.floor(level);
  const left = Math.floor((camera.x - cx / camera.scale) / step) - 1;
  const top = Math.floor((camera.y - cy / camera.scale) / step) - 1;
  const across = w / camera.scale / step + 3;
  const down = h / camera.scale / step + 3;
  for (let i = left; i <= left + across; i++) {
    for (let j = top; j <= top + down; j++) {
      const seed = Math.sin((i * step * 12.9898 + j * step * 78.233) / 97) * 43758.5453;
      const n = seed - Math.floor(seed);
      const x = (i * step - camera.x) * camera.scale + cx + (n - 0.5) * 80;
      const y = (j * step - camera.y) * camera.scale + cy + (((n * 7) % 1) - 0.5) * 70 + Math.sin(t * 1.4 + n * TAU) * 5;
      const twinkle = 0.55 + 0.45 * Math.sin(t * 2.6 + n * 40);
      const kind = Math.floor(n * 9) % 3;
      c.save();
      c.translate(x, y);
      c.globalAlpha = 0.85 * twinkle;
      c.fillStyle = kind === 1 ? kit.pop : kit.coast;
      if (kind === 0) {
        // Four-point sparkle
        const r = 13 + 5 * twinkle;
        c.rotate(n * 0.6);
        c.beginPath();
        c.moveTo(0, -r);
        c.quadraticCurveTo(0, 0, r, 0);
        c.quadraticCurveTo(0, 0, 0, r);
        c.quadraticCurveTo(0, 0, -r, 0);
        c.quadraticCurveTo(0, 0, 0, -r);
        c.fill();
      } else if (kind === 1) {
        // Tiny heart
        const r = 7;
        c.rotate((n - 0.5) * 0.5);
        c.beginPath();
        c.moveTo(0, r * 1.2);
        c.bezierCurveTo(-r * 2, -r * 0.2, -r * 0.9, -r * 1.7, 0, -r * 0.5);
        c.bezierCurveTo(r * 0.9, -r * 1.7, r * 2, -r * 0.2, 0, r * 1.2);
        c.fill();
      } else {
        c.beginPath();
        c.arc(0, 0, 4.5, 0, TAU);
        c.fill();
      }
      c.restore();
    }
  }
  c.globalAlpha = 1;
}

/** Sea names with a little sailing boat above each. */
function drawSeas(c: Ctx, X: (x: number) => number, Y: (y: number) => number, w: number, h: number, t: number, ink: string, boats: boolean, nameColor = '#23767C') {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `600 46px ${HAND_FONT}`;
  SEAS.forEach(([name, lat, lon], i) => {
    for (const shift of [-WORLD, 0, WORLD]) {
      const x = X(mercatorX(lon) + shift);
      const y = Y(mercatorY(lat));
      if (x < -160 || x > w + 160 || y < -120 || y > h + 60) continue;
      c.fillStyle = nameColor;
      c.fillText(name, x, y);
      if (!boats) continue;
      c.save();
      c.translate(x + Math.sin(t * 0.5 + i) * 34, y - 62 + Math.sin(t * 2 + i) * 3);
      c.rotate(Math.sin(t * 1.7 + i) * 0.06);
      c.strokeStyle = ink;
      c.lineWidth = 4;
      for (const [fill, pts] of [
        ['#FFFDF6', [[-3, -62], [-3, -12], [-34, -12]]],
        ['#F2A93B', [[5, -54], [5, -12], [30, -12]]],
        ['#D9483B', [[-36, -4], [36, -4], [24, 14], [-24, 14]]],
      ] as Array<[string, number[][]]>) {
        c.beginPath();
        pts.forEach(([px, py], j) => (j ? c.lineTo(px, py) : c.moveTo(px, py)));
        c.closePath();
        c.fillStyle = fill;
        c.fill();
        c.stroke();
      }
      c.restore();
    }
  });
}
export const LABEL_HEIGHT = 62;

export function labelOffset(side: Label['side'], width: number): [number, number] {
  if (side === 'right') return [26, -LABEL_HEIGHT / 2];
  if (side === 'left') return [-26 - width, -LABEL_HEIGHT / 2];
  if (side === 'top') return [-width / 2, -26 - LABEL_HEIGHT];
  return [-width / 2, 26];
}

export function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

/** Top-down vehicle pointing right, centred on the origin. A train is an engine plus separate coaches. */
function drawVehicle(c: Ctx, mode: TripMode | 'coach', p: number) {
  const body = (fill: string, outline = false) => {
    c.fillStyle = fill;
    c.fill();
    if (outline) {
      c.strokeStyle = INK;
      c.lineWidth = 5;
      c.lineJoin = 'round';
      c.stroke();
    }
  };
  const polygon = (pts: number[][]) => {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  };
  const wheels = (xs: number[], w: number, y: number) => {
    c.fillStyle = INK;
    for (const x of xs) {
      c.fillRect(x, -y, w, 8);
      c.fillRect(x, y - 8, w, 8);
    }
  };

  switch (mode) {
    case 'flight': {
      const half = [[32, -10], [16, -10], [-14, -56], [-28, -56], [-13, -10], [-36, -9], [-48, -25], [-57, -25]];
      polygon([...half, [-51, 0], ...half.map(([x, y]) => [x, -y]).reverse()]);
      c.quadraticCurveTo(50, 10, 58, 0);
      c.quadraticCurveTo(50, -10, 32, -10);
      c.closePath();
      body('#FFFFFF', true);
      break;
    }
    case 'helicopter':
      roundRect(c, -66, -5, 50, 10, 4);
      body('#7A4DFF', true);
      roundRect(c, -70, -16, 9, 32, 4);
      body('#FFD23F', true);
      c.beginPath();
      c.ellipse(4, 0, 34, 22, 0, 0, TAU);
      body('#7A4DFF', true);
      c.beginPath();
      c.ellipse(20, 0, 13, 14, 0, 0, TAU);
      body('#26343A');
      c.save();
      c.rotate(p * 90);
      for (const [x, y] of [[-58, -4], [-4, -58]]) {
        roundRect(c, x, y, x === -4 ? 8 : 116, x === -4 ? 116 : 8, 4);
        body(INK);
      }
      c.restore();
      break;
    case 'car':
      wheels([-30, 14], 18, 27);
      roundRect(c, -46, -23, 92, 46, 16);
      body('#E4322B', true);
      roundRect(c, 8, -17, 14, 34, 5);
      body('#26343A');
      roundRect(c, -34, -15, 10, 30, 4);
      body('#26343A');
      break;
    case 'bus':
      wheels([-46, 26], 20, 28);
      roundRect(c, -66, -24, 132, 48, 10);
      body('#F47B20', true);
      roundRect(c, 46, -18, 12, 36, 4);
      body('#26343A');
      for (const x of [-50, -20, 10]) {
        roundRect(c, x, -12, 22, 24, 4);
        body('#FFFFFF');
      }
      break;
    case 'coach':
      roundRect(c, -29, -17, 58, 34, 7);
      body('#1C5FA8', true);
      c.fillStyle = '#FFFFFF';
      c.fillRect(-21, -4, 42, 8);
      break;
    case 'train':
      polygon([[-30, -17], [2, -17]]);
      c.quadraticCurveTo(30, -14, 30, 0);
      c.quadraticCurveTo(30, 14, 2, 17);
      c.lineTo(-30, 17);
      c.closePath();
      body('#E4322B', true);
      roundRect(c, 0, -10, 10, 20, 3);
      body(INK);
      break;
    case 'boat':
      c.beginPath();
      c.moveTo(60, 0);
      c.quadraticCurveTo(28, -28, -44, -22);
      c.lineTo(-44, 22);
      c.quadraticCurveTo(28, 28, 60, 0);
      c.closePath();
      body('#FFFFFF', true);
      roundRect(c, -30, -12, 42, 24, 5);
      body('#C8662B', true);
      break;
    case 'bike':
      roundRect(c, 24, -5, 24, 10, 5);
      body(INK);
      roundRect(c, -48, -6, 26, 12, 5);
      body(INK);
      roundRect(c, -30, -10, 58, 20, 10);
      body('#E4322B', true);
      polygon([[20, -26], [26, 0], [20, 26]]);
      c.lineWidth = 7;
      c.lineCap = 'round';
      c.stroke();
      c.beginPath();
      c.arc(-4, 0, 15, 0, TAU);
      body('#FFFFFF', true);
      break;
    case 'walk': {
      const stride = Math.sin(p * 70) * 12;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(6 + side * stride, side * 15, 20, 10, 0, 0, TAU);
        body('#FFFFFF', true);
        c.beginPath();
        c.ellipse(-22 + side * stride, side * 14, 9, 8, 0, 0, TAU);
        body('#FFFFFF', true);
      }
    }
  }
}

/** Closing card: countries, places and distance, in the same sunset colours as the share card. */
export function drawCard(c: Ctx, w: number, h: number, title: string, columns: Array<[string, string]>, alpha: number, kit?: StyleKit) {
  const numberFont = `800 84px ${DISPLAY_FONT}`;
  const labelFont = `600 34px ${TEXT_FONT}`;
  const titleFont = `800 60px ${DISPLAY_FONT}`;
  const widths = columns.map(([value, label]) => {
    c.font = numberFont;
    const a = c.measureText(value).width;
    c.font = labelFont;
    return Math.max(a, c.measureText(label).width) + 80;
  });
  c.font = titleFont;
  const titleWidth = title ? Math.min(c.measureText(title).width, w * 0.8) : 0;
  const rowWidth = widths.reduce((a, b) => a + b, 0);
  const cardW = Math.max(rowWidth, titleWidth + 100);
  const cardH = (title ? 96 : 0) + (columns.length ? 172 : 24);
  const zoom = Math.min(1, (w * 0.92) / cardW);

  c.save();
  c.globalAlpha = alpha;
  c.translate(w / 2, h * (h > 1500 ? 0.115 : 0.05) - (1 - alpha) * 50);
  c.scale(zoom, zoom);
  c.translate(-cardW / 2, 0);
  roundRect(c, 4, 10, cardW, cardH, 32);
  c.fillStyle = kit ? kit.shadow : 'rgba(0,0,0,0.22)';
  if (kit) c.globalAlpha = alpha * 0.6;
  c.fill();
  const sunset = c.createLinearGradient(0, 0, cardW * 0.5, cardH * 1.6);
  c.globalAlpha = alpha;
  if (kit) {
    kit.card.forEach((color, i) => sunset.addColorStop(i / 2, color));
  } else {
    sunset.addColorStop(0, '#2A1235');
    sunset.addColorStop(0.45, '#6E2B2F');
    sunset.addColorStop(1, '#99432B');
  }
  roundRect(c, 0, 0, cardW, cardH, kit ? 48 : 32);
  c.fillStyle = sunset;
  c.fill();
  if (kit) {
    c.lineWidth = 6;
    c.strokeStyle = kit.coast;
    c.stroke();
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (title) {
    c.font = titleFont;
    c.fillStyle = kit ? kit.ink : '#FFFFFF';
    c.fillText(kit ? `${title} ${kit.emoji[0]}` : title, cardW / 2, 62, cardW - 80);
  }
  const top = title ? 96 : 0;
  let x = (cardW - rowWidth) / 2;
  columns.forEach(([value, label], i) => {
    if (i) {
      c.fillStyle = kit ? kit.ink : 'rgba(255,255,255,0.22)';
      if (kit) c.globalAlpha = alpha * 0.18;
      c.fillRect(x - 1, top + 38, 2, 98);
      c.globalAlpha = alpha;
    }
    c.fillStyle = kit ? kit.ink : '#FCD8A8';
    c.font = numberFont;
    c.fillText(value, x + widths[i] / 2, top + 72);
    c.fillStyle = kit ? kit.ink : 'rgba(255,244,232,0.9)';
    if (kit) c.globalAlpha = alpha * 0.75;
    c.font = labelFont;
    c.fillText(label, x + widths[i] / 2, top + 132);
    c.globalAlpha = alpha;
    x += widths[i];
  });
  c.restore();
}

export interface TripLook {
  settings: TripSettings;
  routeColor: string;
  /** The photo shown when arriving at a stop */
  photo?: (stop: TripStop) => StopPhoto | undefined;
}

/** Draws the video at `t` seconds, filling the canvas. */
interface Sheet {
  /** Canvas pixels per design pixel. */
  k: number;
  w: number;
  h: number;
  /** Where the camera's target sits on this sheet. */
  cx: number;
  cy: number;
  /** Painted for the 3D floor: land gets a thick edge, and boats are left to the scene. */
  solid: boolean;
}

/** The map itself with the route so far, seen from straight above. */
export function paintMap(c: Ctx, route: TripRoute, look: TripLook, m: Moment, t: number, sheet: Sheet) {
  const { settings, routeColor } = look;
  const style = TRIP_STYLES[settings.style] ?? TRIP_STYLES.journal;
  const { k, w, h, cx, cy, solid } = sheet;
  const { camera } = m;
  const { legs } = route;
  const X = (x: number) => (x - camera.x) * camera.scale + cx;
  const Y = (y: number) => (y - camera.y) * camera.scale + cy;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.fillStyle = style.sea;
  const { kit } = style;
  const sky = c.createLinearGradient(0, 0, c.canvas.width, c.canvas.height);
  sky.addColorStop(0, style.sea);
  sky.addColorStop(0.55, kit.sky[0]);
  sky.addColorStop(1, kit.sky[1]);
  c.fillStyle = sky;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);

  // Map
  const px = (n: number) => n / camera.scale;
  // 80 more on each side, so thick lines along the cut stay out of sight
  const seen: Box = [
    camera.x - px(cx + 80), camera.y - px(cy + 80), camera.x + px(w - cx + 80), camera.y + px(h - cy + 80),
  ];
  const layers = seenLayers(route, seen, camera.scale);
  const zoom = camera.scale * k;
  c.lineCap = c.lineJoin = 'round';
  c.setTransform(k, 0, 0, k, 0, 0);
  drawSparkles(c, camera, w, h, cx, cy, t, kit);
  c.setTransform(zoom, 0, 0, zoom, X(route.originX) * k, Y(route.originY) * k);
  c.strokeStyle = style.shallow;
  c.lineWidth = px(22);
  c.stroke(layers.land);
  if (solid) {
    // The same outline again a little lower: the land looks like a thick board on the water
    for (const [drop, color] of [[34, 'rgba(20, 60, 80, 0.16)'], [20, style.side ?? style.border]] as Array<[number, string]>) {
      c.setTransform(zoom, 0, 0, zoom, X(route.originX) * k, (Y(route.originY) + drop) * k);
      c.fillStyle = color;
      c.fill(layers.land, 'evenodd');
    }
    c.setTransform(zoom, 0, 0, zoom, X(route.originX) * k, Y(route.originY) * k);
  }
  // Half of this line ends up under the land, leaving a sticker-like rim
  c.strokeStyle = kit.coast;
  c.lineWidth = px(16);
  c.stroke(layers.land);
  c.fillStyle = style.land;
  c.fill(layers.land, 'evenodd');
  c.fillRect(-WORLD * 2, mercatorY(-84) - route.originY, WORLD * 4, WORLD);
  if (settings.showBorders) {
    c.globalAlpha = clamp((Math.log(camera.scale) - Math.log(1 / COARSE)) / 0.7);
    c.strokeStyle = style.state;
    c.lineWidth = px(2.5);
    if (c.globalAlpha > 0) c.stroke(layers.state);
    c.globalAlpha = 1;
  }
  c.fillStyle = style.shallow;
  c.fill(layers.lakes, 'evenodd');
  const roadAlpha = clamp((Math.log(camera.scale) - Math.log(1 / COARSE)) / 0.9);
  if (roadAlpha > 0) {
    c.globalAlpha = roadAlpha;
    c.strokeStyle = style.road;
    c.lineWidth = px(3.5);
    c.stroke(layers.minor);
    c.strokeStyle = style.highway;
    c.lineWidth = px(5);
    c.stroke(layers.major);
    c.globalAlpha = 1;
  }
  if (settings.showBorders) {
    c.strokeStyle = style.border;
    c.lineWidth = px(3);
    c.stroke(layers.india);
  }

  // From here on, in design pixels
  c.setTransform(k, 0, 0, k, 0, 0);
  if (camera.scale > SEAS_FROM) drawSeas(c, X, Y, w, h, t, kit.ink, false, kit.ink);
  c.textBaseline = 'middle';
  if (settings.showCities) {
    c.font = `600 25px ${TEXT_FONT}`;
    c.textAlign = 'left';
    c.lineWidth = 5;
    c.strokeStyle = style.land;
    c.fillStyle = style.city;
    for (const city of route.cities) {
      const alpha = clamp(Math.log(camera.scale / city.minScale) / 0.25);
      const x = X(city.x);
      const y = Y(city.y);
      if (alpha <= 0 || x < -200 || x > w || y < -20 || y > h + 20) continue;
      c.globalAlpha = alpha * 0.85;
      c.beginPath();
      c.arc(x, y, 4.5, 0, TAU);
      c.fill();
      c.strokeText(city.name, x + 12, y + 1);
      c.fillText(city.name, x + 12, y + 1);
    }
    c.globalAlpha = 1;
  }

  // Route so far
  const travelling = m.phase === 'travel';
  const lastLeg = travelling ? m.stop : m.stop - 1;
  for (let i = 0; i <= lastLeg; i++) {
    const leg = legs[i];
    const current = travelling && i === m.stop;
    c.beginPath();
    const end = current ? m.index : PATH_STEPS + 1;
    for (let j = 0; j < end; j++) {
      const [x, y] = leg.points[j];
      if (j) c.lineTo(X(x), Y(y));
      else c.moveTo(X(x), Y(y));
    }
    if (current && travelling) c.lineTo(X(m.x), Y(m.y));
    {
      // Soft glow under the line
      c.strokeStyle = routeColor;
      c.globalAlpha = 0.28;
      c.lineWidth = solid ? 48 : 30;
      c.stroke();
      c.globalAlpha = 1;
    }
    c.strokeStyle = kit.coast;
    c.lineWidth = solid ? 26 : 17;
    c.globalAlpha = 1;
    c.stroke();
    c.globalAlpha = 1;
    c.strokeStyle = routeColor;
    c.lineWidth = solid ? 15 : 9;
    if (leg.mode === 'flight' || leg.mode === 'helicopter') c.setLineDash([20, 17]);
    else if (leg.mode === 'boat' || leg.mode === 'walk') c.setLineDash([1, 17]);
    c.stroke();
    c.setLineDash([]);
  }
}

export function drawTripFrame(c: Ctx, route: TripRoute | null, look: TripLook, t: number) {
  const { settings, routeColor } = look;
  const style = TRIP_STYLES[settings.style] ?? TRIP_STYLES.classic;
  const { width: canvasW, height: canvasH } = c.canvas;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.fillStyle = style.sea;
  c.fillRect(0, 0, canvasW, canvasH);
  if (!route) return;

  const m = momentAt(route, t);
  const { camera } = m;
  const { width: w, height: h, legs, points } = route;
  const k = canvasW / w;
  const X = (x: number) => (x - camera.x) * camera.scale + w / 2;
  const Y = (y: number) => (y - camera.y) * camera.scale + h / 2;

  paintMap(c, route, look, m, t, { k, w, h, cx: w / 2, cy: h / 2, solid: false });
  const travelling = m.phase === 'travel';

  // Pins: only the first stop at the start, then places reached and the one ahead
  const opening = m.phase === 'intro' || m.phase === 'zoom';
  const seen = travelling ? m.stop + 1 : m.stop;
  for (const l of route.labels) {
    const reached = l.first <= seen;
    if (opening ? l.first > 0 : !reached) continue;
    const x = X(l.x);
    const y = Y(l.y);
    if (m.phase === 'stop' && l.first === m.stop && m.since < 0.35) {
      const p = m.since / 0.35;
      c.beginPath();
      c.arc(x, y, 16 + 50 * p, 0, TAU);
      c.strokeStyle = routeColor;
      c.lineWidth = 7 * (1 - p) + 0.1;
      c.stroke();
    }
    c.beginPath();
    c.arc(x, y, 13, 0, TAU);
    c.fillStyle = '#FFFFFF';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = routeColor;
    c.stroke();
    c.globalAlpha = 1;
  }

  // Names, with the current place on top
  const settle = 'p' in m && m.phase === 'outro' ? m.p : 0;
  const final = settle ? finalLabels(route, Boolean(settings.title.trim()), (x, y) => [(x - route.overview.x) * route.overview.scale + w / 2, (y - route.overview.y) * route.overview.scale + h / 2]) : null;
  final?.spots.forEach((s, i) => s?.line && drawLabelLine(c, X(route.labels[i].x), Y(route.labels[i].y), s.line, settle));
  const currentLabel = points[clamp(seen, 0, points.length - 1)].label;
  for (const l of [...route.labels.filter((o) => o !== currentLabel), currentLabel]) {
    let alpha = l.first > seen || m.phase === 'intro' ? 0 : 1;
    if (m.phase === 'zoom') alpha = l === currentLabel ? clamp(m.p * 3 - 2) : 0;
    const spot = final?.spots[route.labels.indexOf(l)];
    if (final && !spot) alpha = 1 - clamp(settle * 1.6);
    if (travelling && l === currentLabel && l.first === seen) alpha = clamp(m.raw * 4 - 0.4);
    if (alpha <= 0) continue;
    const [dx, dy] = labelOffset(l.side, l.width);
    const size = final && spot ? mix(1, final.scale, settle) : 1;
    c.save();
    c.translate(X(l.x) + (spot ? mix(dx, spot.x, settle) : dx), Y(l.y) + (spot ? mix(dy, spot.y, settle) : dy));
    c.scale(size, size);
    const x = 0;
    const y = 0;
    const { kit } = style;
    const r = LABEL_HEIGHT / 2;
    c.globalAlpha = alpha * 0.5;
    roundRect(c, x + 3, y + 6, l.width, LABEL_HEIGHT, r);
    c.fillStyle = kit.shadow;
    c.fill();
    c.globalAlpha = alpha;
    roundRect(c, x, y, l.width, LABEL_HEIGHT, r);
    c.fillStyle = kit.pill;
    c.fill();
    c.strokeStyle = kit.pop;
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = kit.ink;
    c.font = `700 40px ${TEXT_FONT}`;
    c.textAlign = 'left';
    c.fillText(l.name, x + 18, y + 33);
    c.restore();
  }

  if (travelling) {
    const leg = legs[m.stop];
    const { mode } = leg;
    const lift = Math.sin(Math.PI * m.p);
    const size = (mode === 'flight' || mode === 'helicopter' ? 1.4 + 0.45 * lift : 1.3) * clamp(Math.min(m.raw, 1 - m.raw) * 14 + 0.35);
    // Where a part of the vehicle sits, `offset` ahead of the middle, and which way the path runs under it
    const unit = size / camera.scale;
    const place = (offset: number, half: number) => {
      const spot = placeOnLeg(leg, m.along, offset * unit, half * unit);
      return { x: X(spot.x), y: Y(spot.y), heading: spot.heading };
    };
    if (mode === 'train') {
      // Every coach follows the track by itself, so the train bends through curves
      const cars = [-130, -65, 0].map((offset) => place(offset, 24));
      c.beginPath();
      cars.forEach((car, i) => (i ? c.lineTo(car.x, car.y) : c.moveTo(car.x, car.y)));
      c.strokeStyle = INK;
      c.lineWidth = 9 * size;
      c.stroke();
      cars.forEach((car, i) => {
        c.save();
        c.translate(car.x, car.y);
        c.rotate(car.heading);
        c.scale(size, size);
        drawVehicle(c, i === 2 ? 'train' : 'coach', m.p);
        c.restore();
      });
    }
    const { x: vx, y: vy, heading } = place(0, mode === 'bus' ? 48 : 36);
    c.save();
    c.translate(vx, vy);
    if (mode === 'flight') {
      c.save();
      c.translate(20 * lift, 34 * lift);
      c.rotate(heading);
      c.scale(size * 0.9, size * 0.9);
      c.globalAlpha = 0.2;
      c.beginPath();
      c.ellipse(0, 0, 52, 9, 0, 0, TAU);
      c.ellipse(-4, 0, 10, 50, 0, 0, TAU);
      c.fillStyle = '#000000';
      c.fill();
      c.restore();
    }
    c.rotate(heading);
    c.scale(size, size);
    if (mode !== 'train') drawVehicle(c, mode, m.p);
    c.restore();
  }

  // On arrival, flash the leg's distance at the middle of its line, or as near as the view shows
  if (settings.showDistance && m.phase === 'stop' && m.stop > 0 && points[m.stop].label.first === m.stop) {
    const leg = legs[m.stop - 1];
    const alpha = clamp(m.since / 0.12) * clamp((route.dwell - m.since) / 0.25);
    let x = 0;
    let y = 0;
    for (let j = PATH_STEPS / 2; j <= PATH_STEPS; j += 2) {
      x = X(leg.points[j][0]);
      y = Y(leg.points[j][1]);
      if (x > 110 && x < w - 110 && y > h * 0.12 && y < h * 0.82) break;
    }
    const pop = 1 + 0.35 * (1 - clamp(m.since / 0.2));
    c.save();
    c.translate(x, y);
    c.scale(pop, pop);
    c.globalAlpha = alpha;
    c.font = `700 40px ${TEXT_FONT}`;
    c.textAlign = 'center';
    c.lineWidth = 14;
    c.strokeStyle = style.land;
    c.fillStyle = TRIP_STYLES[settings.style]?.dark ? '#FFFFFF' : INK;
    const text = formatDistance(leg.km, settings.unit, leg.estimated);
    c.strokeText(text, 0, 1);
    c.fillText(text, 0, 1);
    c.restore();
  }

  const title = settings.title.trim();
  if (m.phase === 'intro' && title) drawCard(c, w, h, title, [], 1 - clamp((t - route.intro + 0.3) / 0.3), style.kit);
  if (m.phase === 'outro' && m.p > 0.67) {
    drawCard(c, w, h, title, describeStats(route.stats, settings.unit), clamp(m.p * 3 - 2), style.kit);
  }
}
