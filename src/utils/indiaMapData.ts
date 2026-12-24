import { geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';
import polylabel from 'polylabel';
import * as topojson from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type {
  DistrictFeature,
  IndiaMapDataset,
  ProjectedLabelAnchor,
  ProjectedRegion,
  StateFeature,
} from '../types/map';

const UNION_TERRITORY_LGDS = new Set<number>([1, 4, 7, 31, 34, 35, 37, 38]);

const STATE_CODES_BY_LGD: Record<number, string> = {
  1: 'JK',
  2: 'HP',
  3: 'PB',
  4: 'CH',
  5: 'UK',
  6: 'HR',
  7: 'DL',
  8: 'RJ',
  9: 'UP',
  10: 'BR',
  11: 'SK',
  12: 'AR',
  13: 'NL',
  14: 'MN',
  15: 'MZ',
  16: 'TR',
  17: 'ML',
  18: 'AS',
  19: 'WB',
  20: 'JH',
  21: 'OD',
  22: 'CG',
  23: 'MP',
  24: 'GJ',
  27: 'MH',
  28: 'AP',
  29: 'KA',
  30: 'GA',
  31: 'LD',
  32: 'KL',
  33: 'TN',
  34: 'PY',
  35: 'AN',
  36: 'TS',
  37: 'LA',
  38: 'DN',
};

/**
 * States/UTs where 2-letter codes read cleaner at 1x zoom on the national map.
 * Full names progressively reveal as the user zooms in.
 */
export const MICRO_STATE_IDS = new Set<string>([
  'st-4', // Chandigarh
  'st-7', // Delhi
  'st-11', // Sikkim
  'st-13', // Nagaland
  'st-14', // Manipur
  'st-15', // Mizoram
  'st-16', // Tripura
  'st-17', // Meghalaya
  'st-30', // Goa
  'st-31', // Lakshadweep
  'st-34', // Puducherry
  'st-35', // Andaman & Nicobar Islands
  'st-38', // Dadra & Nagar Haveli and Daman & Diu
]);

/**
 * Dec 2024 Rajasthan Cabinet Rollback:
 * 9 districts created in Aug 2023 were abolished and re-integrated into parent districts,
 * bringing Rajasthan cleanly from 50 -> 41 official districts.
 */
const RAJASTHAN_DEC_2024_ROLLBACK: Record<string, string> = {
  Anoopgarh: 'Ganganagar',
  Dudu: 'Jaipur',
  'Jaipur Gramin': 'Jaipur',
  Gangapurcity: 'Sawai Madhopur',
  'Jodhpur Gramin': 'Jodhpur',
  Kekri: 'Ajmer',
  'Neem Ka Thana': 'Sikar',
  Sanchor: 'Jalore',
  Shahpura: 'Bhilwara',
};

interface RawStateProps {
  name: string;
  lgd: number;
  id?: string;
}

interface RawDistrictProps {
  name: string;
  lgd: number;
  state: string;
  state_lgd: number;
  id?: string;
}

function makeDistrictShortCode(name: string): string {
  const cleaned = name
    .replace(/\bDistrict\b/gi, '')
    .replace(/[^A-Za-z0-9\s-]/g, ' ')
    .trim();
  const parts = cleaned.split(/[\s-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0] + (parts[2]?.[0] ?? '')).toUpperCase().slice(0, 3);
  }
  return cleaned.slice(0, 3).toUpperCase();
}

function normalizeDistrictName(name: string): string {
  if (name === 'Lakshadweep District') return 'Lakshadweep';
  if (name === 'Leh Ladakh') return 'Leh';
  return name.trim();
}

let cachedDatasetPromise: Promise<IndiaMapDataset> | null = null;

export function loadIndiaMapDataset(): Promise<IndiaMapDataset> {
  if (cachedDatasetPromise) return cachedDatasetPromise;

  cachedDatasetPromise = (async () => {
    const [statesRes, districtsRes] = await Promise.all([
      fetch(`${import.meta.env.BASE_URL}data/india-states.topo.json`),
      fetch(`${import.meta.env.BASE_URL}data/india-districts.topo.json`),
    ]);

    if (!statesRes.ok || !districtsRes.ok) {
      throw new Error('Could not load India GeoJSON map boundaries.');
    }

    const statesTopo = (await statesRes.json()) as Topology<{
      states: GeometryCollection<RawStateProps>;
    }>;
    const districtsTopo = (await districtsRes.json()) as Topology<{
      districts: GeometryCollection<RawDistrictProps>;
    }>;

    const rawStatesFC = topojson.feature(
      statesTopo,
      statesTopo.objects.states
    ) as unknown as FeatureCollection<Polygon | MultiPolygon, RawStateProps>;

    const states: StateFeature[] = rawStatesFC.features
      .map((f) => {
        const lgd = Number(f.properties.lgd);
        const id = `st-${lgd}`;
        return {
          type: 'Feature' as const,
          id,
          geometry: f.geometry,
          properties: {
            id,
            lgd,
            name: f.properties.name.trim(),
            code: STATE_CODES_BY_LGD[lgd] ?? f.properties.name.slice(0, 2).toUpperCase(),
            isUT: UNION_TERRITORY_LGDS.has(lgd),
          },
        };
      })
      .sort((a, b) => a.properties.name.localeCompare(b.properties.name));

    const statesById: Record<string, StateFeature> = {};
    for (const st of states) {
      statesById[st.properties.id] = st;
    }

    // Build districts with seamless TopoJSON arc merging for Rajasthan Dec 2024 rollback (50 -> 41)
    const rawDistrictGeoms = districtsTopo.objects.districts.geometries;
    const districts: DistrictFeature[] = [];

    const rajasthanGroups = new Map<string, typeof rawDistrictGeoms>();
    const nonRajasthanGeoms: typeof rawDistrictGeoms = [];

    for (const geom of rawDistrictGeoms) {
      const props = geom.properties as RawDistrictProps | undefined;
      if (!props) continue;
      if (Number(props.state_lgd) === 8) {
        const targetName = RAJASTHAN_DEC_2024_ROLLBACK[props.name] ?? props.name;
        const list = rajasthanGroups.get(targetName) ?? [];
        list.push(geom);
        rajasthanGroups.set(targetName, list);
      } else {
        nonRajasthanGeoms.push(geom);
      }
    }

    // Non-Rajasthan districts converted directly
    for (const geom of nonRajasthanGeoms) {
      const feature = topojson.feature(districtsTopo, geom) as unknown as Feature<
        Polygon | MultiPolygon,
        RawDistrictProps
      >;
      const props = geom.properties as RawDistrictProps | undefined;
      if (!props) continue;
      const stateLgd = Number(props.state_lgd);
      const stateId = `st-${stateLgd}`;
      const lgd = Number(props.lgd);
      const displayName = normalizeDistrictName(props.name);
      const id = `dt-${stateLgd}-${lgd}`;

      districts.push({
        type: 'Feature',
        id,
        geometry: feature.geometry,
        properties: {
          id,
          lgd,
          name: displayName,
          shortCode: makeDistrictShortCode(displayName),
          stateName: statesById[stateId]?.properties.name ?? props.state,
          stateLgd,
          stateId,
        },
      });
    }

    // Rajasthan merged districts (41 contiguous polygons)
    for (const [targetName, groupGeoms] of rajasthanGroups.entries()) {
      const primaryGeom =
        groupGeoms.find((g) => (g.properties as RawDistrictProps | undefined)?.name === targetName) ??
        groupGeoms[0];
      const primaryProps = primaryGeom.properties as RawDistrictProps | undefined;
      if (!primaryProps) continue;
      const lgd = Number(primaryProps.lgd);
      const stateLgd = 8;
      const stateId = 'st-8';
      const displayName = normalizeDistrictName(targetName);
      const id = `dt-${stateLgd}-${lgd}`;

      const geometry: Polygon | MultiPolygon =
        groupGeoms.length > 1
          ? (topojson.merge(districtsTopo, groupGeoms as never) as MultiPolygon)
          : ((topojson.feature(districtsTopo, primaryGeom) as unknown as Feature<
              Polygon | MultiPolygon
            >).geometry);

      districts.push({
        type: 'Feature',
        id,
        geometry,
        properties: {
          id,
          lgd,
          name: displayName,
          shortCode: makeDistrictShortCode(displayName),
          stateName: 'Rajasthan',
          stateLgd,
          stateId,
        },
      });
    }

    districts.sort((a, b) => a.properties.name.localeCompare(b.properties.name));

    const districtsByStateId: Record<string, DistrictFeature[]> = {};
    for (const st of states) {
      districtsByStateId[st.properties.id] = [];
    }
    for (const dt of districts) {
      if (!districtsByStateId[dt.properties.stateId]) {
        districtsByStateId[dt.properties.stateId] = [];
      }
      districtsByStateId[dt.properties.stateId].push(dt);
    }

    return {
      states,
      districts,
      statesById,
      districtsByStateId,
      totalStates: states.length,
      totalDistricts: districts.length,
      datasetYearLabel: '2025 borders',
      datasetSourceLabel: 'Survey of India & LGD · 2025 (incl. Dec 2024 Rajasthan rollback)',
    };
  })();

  return cachedDatasetPromise;
}

/**
 * Signed polygon area in projected 2D SVG coordinates (shoelace formula).
 */
function ringArea2D(ring: number[][]): number {
  let sum = 0;
  for (let i = 0, len = ring.length; i < len - 1; i++) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Computes Pole of Inaccessibility (`polylabel`) on the largest projected polygon ring
 * so labels always sit inside the visual center of the polygon with zero leader lines.
 */
function computeProjectedAnchor(
  geometry: Polygon | MultiPolygon,
  projectPoint: (coord: [number, number]) => [number, number] | null
): ProjectedLabelAnchor {
  const polygons: Position[][][] =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;

  let bestRings: [number, number][][] | null = null;
  let bestOuterArea = -1;
  let totalArea = 0;

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  let globalMinY = Infinity;
  let globalMaxY = -Infinity;

  for (const poly of polygons) {
    const projectedRings: [number, number][][] = [];
    for (const ring of poly) {
      const pts: [number, number][] = [];
      for (const coord of ring) {
        const p = projectPoint([coord[0], coord[1]]);
        if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
          pts.push([p[0], p[1]]);
        }
      }
      if (pts.length >= 3) {
        projectedRings.push(pts);
      }
    }

    if (projectedRings.length === 0) continue;
    const outerArea = ringArea2D(projectedRings[0]);
    totalArea += outerArea;

    if (outerArea > bestOuterArea) {
      bestOuterArea = outerArea;
      bestRings = projectedRings;
    }
  }

  if (!bestRings || bestRings[0].length < 3) {
    return { x: 0, y: 0, maxRadius: 0, bboxWidth: 0, bboxHeight: 0, area: 0 };
  }

  for (const pt of bestRings[0]) {
    if (pt[0] < globalMinX) globalMinX = pt[0];
    if (pt[0] > globalMaxX) globalMaxX = pt[0];
    if (pt[1] < globalMinY) globalMinY = pt[1];
    if (pt[1] > globalMaxY) globalMaxY = pt[1];
  }

  const pole = polylabel(bestRings, 0.5) as number[] & { distance?: number };
  const bboxWidth = Math.max(0, globalMaxX - globalMinX);
  const bboxHeight = Math.max(0, globalMaxY - globalMinY);

  return {
    x: pole[0],
    y: pole[1],
    maxRadius: typeof pole.distance === 'number' && Number.isFinite(pole.distance) ? pole.distance : Math.min(bboxWidth, bboxHeight) * 0.3,
    bboxWidth,
    bboxHeight,
    area: totalArea,
  };
}

/** The projection that fits these places into a box. */
export function fitProjection(
  features: Array<StateFeature | DistrictFeature>,
  width: number,
  height: number,
  padding: number
): GeoProjection {
  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features,
  };

  return geoMercator().fitExtent(
    [
      [padding, padding],
      [width - padding, height - padding],
    ],
    fc
  );
}

export function projectFeaturesToSvg(
  features: Array<StateFeature | DistrictFeature>,
  width: number,
  height: number,
  padding: number
): ProjectedRegion[] {
  if (features.length === 0) return [];

  const projection = fitProjection(features, width, height, padding);
  const pathGenerator = geoPath().projection(projection);

  return features.map((f) => {
    const pathD = pathGenerator(f) ?? '';
    const anchor = computeProjectedAnchor(f.geometry, (coord) => projection(coord));
    const isState = 'code' in f.properties;
    return {
      id: f.properties.id,
      name: f.properties.name,
      shortCode: isState
        ? (f.properties as StateFeature['properties']).code
        : (f.properties as DistrictFeature['properties']).shortCode,
      pathD,
      anchor,
      isUT: isState ? (f.properties as StateFeature['properties']).isUT : undefined,
      stateId: !isState ? (f.properties as DistrictFeature['properties']).stateId : undefined,
    };
  });
}

/**
 * All the places as one lighter path, for the shadow and edge below them. Specks of islands are left
 * out, as an edge would be bigger than the island.
 */
export function roughOutline(regions: ProjectedRegion[], step = 1): string {
  let out = '';
  for (const { pathD } of regions) {
    for (const ring of pathD.split('M').slice(1)) {
      const points = ring.replace('Z', '').split('L').map((p) => p.split(',').map(Number));
      const kept = [points[0]];
      let reach = 0;
      for (const p of points) {
        const last = kept[kept.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= step) kept.push(p);
        reach = Math.max(reach, Math.hypot(p[0] - points[0][0], p[1] - points[0][1]));
      }
      if (reach > 5) out += `M${kept.map((p) => p.map((n) => n.toFixed(1)).join(',')).join('L')}Z`;
    }
  }
  return out;
}

export interface ScreenBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface ComputedLabelPlacement {
  id: string;
  x: number;
  y: number;
  lines: string[];
  fontSize: number;
  isCode: boolean;
  /** Written bottom-to-top (rotated -90°) to fit a tall, narrow region. */
  rotated?: boolean;
  /** Occupied area in screen space (SVG units × zoom), used for collision checks. */
  box: ScreenBox;
}

/**
 * Splits a multi-word state/district name into 1 or 2 balanced lines if helpful.
 */
function splitLabelLines(name: string, maxCharsPerLine: number): string[] {
  if (name.length <= maxCharsPerLine || !name.includes(' ')) {
    return [name];
  }
  const words = name.split(' ');
  if (words.length === 2) {
    return [words[0], words[1]];
  }
  // Balance around midpoint
  const mid = Math.ceil(name.length / 2);
  let bestSplit = 1;
  let bestDiff = Infinity;
  let acc = 0;
  for (let i = 0; i < words.length - 1; i++) {
    acc += words[i].length + (i > 0 ? 1 : 0);
    const diff = Math.abs(acc - mid);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i + 1;
    }
  }
  const line1 = words.slice(0, bestSplit).join(' ');
  const line2 = words.slice(bestSplit).join(' ');
  if (line2.length > 16 && words.length > 3) {
    return [line1, line2.slice(0, 14) + '…'];
  }
  return [line1, line2];
}

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** Width of a label in the app's label font; falls back to an estimate outside the browser. */
function measureLabelWidth(text: string, fontSize: number, weight = 600): number {
  if (measureCtx === undefined) {
    measureCtx =
      typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  }
  if (!measureCtx) return text.length * fontSize * 0.58;
  measureCtx.font = `${weight} ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  return measureCtx.measureText(text).width;
}

function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

export interface LabelLayoutOptions {
  zoom: number;
  mode: 'national' | 'state-detail' | 'share-card';
  /** Hit test against one region's own outline (SVG units). Enables rotated names. */
  isPointInRegion?: (regionId: string, x: number, y: number) => boolean;
}

/**
 * Smart label placement with proportional scaling, micro-region code fallback,
 * progressive zoom reveal, and screen-space bounding-box collision avoidance.
 *
 * When a full name has no room (it would overlap a larger region's label, or it is too wide),
 * a tall narrow region first tries its full name written vertically inside its own outline,
 * then its 2-letter code, so it is never left unlabelled.
 */
export function computeVisibleLabels(
  regions: ProjectedRegion[],
  options: LabelLayoutOptions
): ComputedLabelPlacement[] {
  const { zoom, mode, isPointInRegion } = options;

  // Sort largest polygons first so prominent regions always win collision priority
  const sorted = [...regions].sort((a, b) => b.anchor.area - a.anchor.area);

  const placedBoxes: ScreenBox[] = [];
  const placements: ComputedLabelPlacement[] = [];
  const hitsPlaced = (box: ScreenBox) => placedBoxes.some((b) => boxesOverlap(box, b));

  const minScreenFont = mode === 'share-card' ? 6.2 : 7.8;
  const maxScreenFont = mode === 'share-card' ? 11.5 : 13.5;
  const pad = 2.5;

  const place = (p: ComputedLabelPlacement) => {
    placedBoxes.push(p.box);
    placements.push(p);
  };

  /** Full name written bottom-to-top, kept entirely inside the region and clear of other labels. */
  const tryRotatedName = (r: ProjectedRegion): ComputedLabelPlacement | null => {
    // Only near 1×: once zoomed in, the horizontal name has room and reads better
    if (mode !== 'national' || !isPointInRegion || zoom > 1.5) return null;
    const { bboxWidth, bboxHeight } = r.anchor;
    if (bboxHeight < bboxWidth * 1.2) return null;

    const fontSteps = [1, 0.95, 0.9, 0.85].map((f) => minScreenFont * f);
    for (const fs of fontSteps) {
      // Safety margin around the glyphs so ascenders never cross the border
      const len = measureLabelWidth(r.name, fs) * 1.08 + 3;
      const thick = fs * 1.35;
      for (const dx of [0, -3, 3, -6, 6]) {
        for (const dy of [0, -5, 5, -10, 10, -15, 15, -20, 20]) {
          const cx = r.anchor.x * zoom + dx;
          const cy = r.anchor.y * zoom + dy;
          let inside = true;
          for (let t = -0.5; t <= 0.5001 && inside; t += 0.05) {
            for (const sx of [-thick / 2, 0, thick / 2]) {
              if (!isPointInRegion(r.id, (cx + sx) / zoom, (cy + t * len) / zoom)) {
                inside = false;
                break;
              }
            }
          }
          if (!inside) continue;
          const box: ScreenBox = {
            minX: cx - thick / 2 - 2,
            maxX: cx + thick / 2 + 2,
            minY: cy - len / 2 - 2,
            maxY: cy + len / 2 + 2,
          };
          if (hitsPlaced(box)) continue;
          return {
            id: r.id,
            x: cx / zoom,
            y: cy / zoom,
            lines: [r.name],
            fontSize: fs / zoom,
            isCode: false,
            rotated: true,
            box,
          };
        }
      }
    }
    return null;
  };

  for (const r of sorted) {
    const { x, y, maxRadius, bboxWidth, bboxHeight } = r.anchor;
    if (maxRadius <= 0.4 || bboxWidth <= 1) continue;

    // Effective screen-space room inside the polygon at the current zoom
    const screenRadius = maxRadius * zoom;
    const screenBboxW = bboxWidth * zoom;
    const screenBboxH = bboxHeight * zoom;

    const isMicroState = mode !== 'state-detail' && MICRO_STATE_IDS.has(r.id);
    const allowFallback = mode !== 'state-detail' && !isMicroState;

    // Determine whether full name fits cleanly or if we should use a 2-3 letter code / wait for zoom
    let useCode = false;
    let lines: string[] = [r.name];

    const availableWidth = Math.max(screenRadius * 2.35, screenBboxW * 0.62);
    const availableHeight = Math.max(screenRadius * 1.85, screenBboxH * 0.55);

    if (mode === 'national' || mode === 'share-card') {
      if (isMicroState && zoom < 2.3) {
        useCode = true;
        lines = [r.shortCode];
      } else {
        const candidateLines = splitLabelLines(r.name, 11);
        const longestLine = Math.max(...candidateLines.map((l) => l.length));
        const neededAtMinFont = longestLine * (minScreenFont * 0.56);
        if (neededAtMinFont > availableWidth * 1.15 || availableHeight < minScreenFont * 0.95) {
          // Too wide for a horizontal name: a vertical full name beats a code when it fits
          if (allowFallback) {
            const rotated = tryRotatedName(r);
            if (rotated) {
              place(rotated);
              continue;
            }
          }
          useCode = true;
          lines = [r.shortCode];
        } else {
          lines = candidateLines;
        }
      }
    } else {
      // State Detail (Districts)
      const candidateLines = splitLabelLines(r.name, 12);
      const longestLine = Math.max(...candidateLines.map((l) => l.length));
      const neededAtMinFont = longestLine * (minScreenFont * 0.54);

      if (screenRadius < 7.5 && zoom < 1.8) {
        // Very dense tiny district at 1x: use 2-3 letter code if it fits, else reveal on zoom
        if (screenRadius >= 4.2) {
          useCode = true;
          lines = [r.shortCode];
        } else {
          continue;
        }
      } else if (neededAtMinFont > availableWidth * 1.12) {
        if (screenRadius >= 4.2) {
          useCode = true;
          lines = [r.shortCode];
        } else {
          continue;
        }
      } else {
        lines = candidateLines;
      }
    }

    // For micro-states on Share Card (no zoom), hide truly microscopic dots (< 2.5px radius) if they'd collide
    if (mode === 'share-card' && screenRadius < 3.0) {
      continue;
    }

    const fontFor = (ls: string[], code: boolean) => {
      const maxLineChars = Math.max(...ls.map((l) => l.length));
      const widthDrivenScreenFont = (availableWidth * 0.92) / Math.max(1.8, maxLineChars * 0.58);
      const heightDrivenScreenFont = (availableHeight * 0.85) / (ls.length * 1.15);
      const radiusDrivenScreenFont = screenRadius * (code ? 0.85 : 0.42);
      return Math.max(
        minScreenFont,
        Math.min(
          maxScreenFont,
          widthDrivenScreenFont,
          heightDrivenScreenFont,
          Math.max(minScreenFont, radiusDrivenScreenFont)
        )
      );
    };
    const boxFor = (ls: string[], font: number): ScreenBox => {
      const maxLineChars = Math.max(...ls.map((l) => l.length));
      const w = maxLineChars * font * 0.58;
      const h = ls.length * font * 1.18;
      const sx = x * zoom;
      const sy = y * zoom;
      return { minX: sx - w / 2 - pad, maxX: sx + w / 2 + pad, minY: sy - h / 2 - pad, maxY: sy + h / 2 + pad };
    };

    // Compute proportional screen font size that stays comfortably inside the polygon
    const screenFont = fontFor(lines, useCode);
    const estScreenW = Math.max(...lines.map((l) => l.length)) * screenFont * 0.58;

    // If even a 2-3 letter code won't fit cleanly inside a tiny polygon at current zoom, wait for zoom
    if (useCode && screenRadius < 3.6 && zoom < 1.9) {
      continue;
    }
    if (!useCode && estScreenW > availableWidth * 1.32 && zoom < 2.2) {
      continue;
    }

    const box = boxFor(lines, screenFont);
    if (!hitsPlaced(box)) {
      place({ id: r.id, x, y, lines, fontSize: screenFont / zoom, isCode: useCode, box });
      continue;
    }

    // Collision. Rather than hiding the region's name entirely, try a vertical name, then its code.
    if (!allowFallback || useCode) continue;
    const rotated = tryRotatedName(r);
    if (rotated) {
      place(rotated);
      continue;
    }
    const codeLines = [r.shortCode];
    // Same size as the smallest names around it, so a fallback code never shouts over its neighbours
    const codeFont = minScreenFont;
    const codeBox = boxFor(codeLines, codeFont);
    if (hitsPlaced(codeBox)) continue;
    place({ id: r.id, x, y, lines: codeLines, fontSize: codeFont / zoom, isCode: true, box: codeBox });
  }

  return placements;
}

/** Long official names shortened for callout labels. */
const CALLOUT_NAMES: Record<string, string> = {
  'st-35': 'A & N Islands',
  'st-38': 'DNH & DD',
};

export interface MapCallout {
  id: string;
  /** Point on the region the leader line starts from (SVG units). */
  targetX: number;
  targetY: number;
  /** Where the label text sits (SVG units). */
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'end';
  text: string;
  fontSize: number;
  /** Tappable label area (SVG units). */
  hitBox: { x: number; y: number; width: number; height: number };
}

const CALLOUT_SCREEN_FONT = 8.6;
const CALLOUT_DISTANCES = [16, 24, 34, 46, 60, 76];

/**
 * Regions too small for any label inside them (Delhi, Chandigarh, Goa, Lakshadweep…) get a dot,
 * a short leader line and their name outside, placed over the sea or a gap where possible,
 * so every state and UT is named at 1× without zooming.
 */
export function computeCallouts(
  regions: ProjectedRegion[],
  labels: ComputedLabelPlacement[],
  options: {
    zoom: number;
    viewBoxWidth: number;
    viewBoxHeight: number;
    /** Whether an SVG point lies on any region (land). */
    isPointOnLand: (x: number, y: number) => boolean;
    /** Areas covered by on-map controls (SVG units) that callout names must stay clear of. */
    avoid?: ScreenBox[];
  }
): MapCallout[] {
  const { zoom, viewBoxWidth, viewBoxHeight, isPointOnLand, avoid = [] } = options;
  const labelled = new Set(labels.map((l) => l.id));
  const boxes: ScreenBox[] = [
    ...labels.map((l) => l.box),
    ...avoid.map((b) => ({ minX: b.minX * zoom, maxX: b.maxX * zoom, minY: b.minY * zoom, maxY: b.maxY * zoom })),
  ];
  const callouts: MapCallout[] = [];
  const fs = CALLOUT_SCREEN_FONT;
  const maxX = viewBoxWidth * zoom;
  const maxY = viewBoxHeight * zoom;

  for (const r of regions) {
    // Skip only regions with no drawable outline (anchor left at the origin). Tiny islands such as
    // Lakshadweep can have a zero inner radius but still need a callout.
    if (labelled.has(r.id) || !r.pathD || (r.anchor.x === 0 && r.anchor.y === 0)) continue;
    const text = CALLOUT_NAMES[r.id] ?? r.name;
    const w = measureLabelWidth(text, fs);
    const h = fs * 1.25;
    const tx = r.anchor.x * zoom;
    const ty = r.anchor.y * zoom;

    let best: { cost: number; box: ScreenBox; cx: number; cy: number; toRight: boolean } | null = null;
    for (const d of CALLOUT_DISTANCES) {
      for (let deg = 0; deg < 360; deg += 22.5) {
        const rad = (deg * Math.PI) / 180;
        const cx = tx + Math.cos(rad) * d;
        const cy = ty + Math.sin(rad) * d;
        // Text grows away from the region
        const toRight = Math.cos(rad) >= 0;
        const bx = toRight ? cx : cx - w;
        const box: ScreenBox = { minX: bx - 2, maxX: bx + w + 2, minY: cy - h / 2 - 1, maxY: cy + h / 2 + 1 };
        if (box.minX < 4 || box.maxX > maxX - 4 || box.minY < 4 || box.maxY > maxY - 4) continue;
        if (boxes.some((b) => boxesOverlap(box, b))) continue;
        const samples: Array<[number, number]> = [
          [box.minX, box.minY],
          [box.maxX, box.minY],
          [box.minX, box.maxY],
          [box.maxX, box.maxY],
          [(box.minX + box.maxX) / 2, cy],
        ];
        // Prefer sea and gaps: each sample point over land costs as much as 14 units of distance
        const onLand = samples.filter(([sx, sy]) => isPointOnLand(sx / zoom, sy / zoom)).length;
        const cost = onLand * 14 + d;
        if (!best || cost < best.cost) best = { cost, box, cx, cy, toRight };
      }
    }
    if (!best) continue;
    boxes.push(best.box);
    callouts.push({
      id: r.id,
      targetX: r.anchor.x,
      targetY: r.anchor.y,
      labelX: (best.toRight ? best.cx + 1.5 : best.cx - 1.5) / zoom,
      labelY: best.cy / zoom,
      textAnchor: best.toRight ? 'start' : 'end',
      text,
      fontSize: fs / zoom,
      hitBox: {
        x: best.box.minX / zoom,
        y: (best.box.minY - 2) / zoom,
        width: (best.box.maxX - best.box.minX) / zoom,
        height: (best.box.maxY - best.box.minY + 4) / zoom,
      },
    });
  }
  return callouts;
}
