import type { ProjectedRegion } from '../types/map';
import { MAP_COLORS } from './colors';
import { computeVisibleLabels, roughOutline } from './indiaMapData';
import { MapScene } from './mapScene';

export const CARD_W = 1080;
export const CARD_H = 1920;
/** The map is laid out in this box, then enlarged onto the card. */
export const CARD_MAP_W = 480;
export const CARD_MAP_H = 540;
export const CARD_MAP_PADDING = 12;
const MAP_SCALE = 1.86;
const MAP_X = (CARD_W - CARD_MAP_W * MAP_SCALE) / 2;
const MAP_Y = 215;
/** The 3D map's square on the card. */
const SCENE_Y = 190;
const SCENE_H = 1060;

/** How far visited places stand above the rest. */
const RAISED = 4;

const INK = '#111915';
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif';
const TEXT = '"Plus Jakarta Sans", system-ui, sans-serif';

export interface ShareCardParams {
  regions: ProjectedRegion[];
  styleOf: (regionId: string) => { fill: string; isDark: boolean; raised?: string };
  showNames: boolean;
  /** The traveller's name, or empty. */
  name: string;
  percent: number;
  /** For example "of India's districts visited". */
  caption: string;
  stats: Array<[value: number, label: string]>;
  accent: string;
}

function drawLabels(
  c: CanvasRenderingContext2D,
  p: ShareCardParams,
  at: (x: number, y: number, id: string) => { x: number; y: number; k: number }
) {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const label of computeVisibleLabels(p.regions, { zoom: 1, mode: 'share-card' })) {
    const { x, y, k } = at(label.x, label.y, label.id);
    const size = label.fontSize * k;
    c.fillStyle = p.styleOf(label.id).isDark ? MAP_COLORS.labelLight : MAP_COLORS.labelDark;
    c.font = `${label.isCode ? 700 : 600} ${size}px ${TEXT}`;
    label.lines.forEach((line, i) => c.fillText(line, x, y + (i - (label.lines.length - 1) / 2) * size * 1.16));
  }
}

function drawIndia(c: CanvasRenderingContext2D, p: ShareCardParams) {
  let scene: MapScene | null = null;
  try {
    scene = new MapScene(p.regions);
  } catch (err) {
    console.warn('Drawing the flat map:', err);
  }
  if (!scene) return drawFlatIndia(c, p);
  const { canvas } = scene;
  scene.resize(CARD_W, SCENE_H, 1);
  scene.setStyles(new Map(p.regions.map((r) => [r.id, p.styleOf(r.id)])), null, false);
  c.drawImage(canvas, 0, SCENE_Y);
  if (p.showNames) {
    const shown = scene;
    drawLabels(c, p, (x, y, id) => {
      const spot = shown.labelSpot(x, y, id);
      return { ...spot, y: spot.y + SCENE_Y };
    });
  }
  scene.dispose();
}

function drawFlatIndia(c: CanvasRenderingContext2D, p: ShareCardParams) {
  c.save();
  c.translate(MAP_X, MAP_Y);
  c.scale(MAP_SCALE, MAP_SCALE);
  c.lineJoin = c.lineCap = 'round';
  const shapes = p.regions.map((r) => ({ style: p.styleOf(r.id), path: new Path2D(r.pathD) }));
  const all = new Path2D(roughOutline(p.regions, 0.4));
  const paint = (path: Path2D, dy: number, fill: string, stroke = fill, width = 0.8) => {
    c.save();
    c.translate(0, dy);
    c.fillStyle = fill;
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.fill(path);
    c.stroke(path);
    c.restore();
  };
  c.save();
  c.shadowColor = 'rgba(90, 58, 20, 0.3)';
  c.shadowBlur = 34;
  c.shadowOffsetX = 14;
  c.shadowOffsetY = 26;
  paint(all, 6, MAP_COLORS.walls[0]);
  c.restore();
  for (let dy = 6; dy > 0; dy--) paint(all, dy, MAP_COLORS.walls[dy > 4 ? 0 : dy > 2 ? 1 : 2]);
  for (const { style, path } of shapes) paint(path, 0, style.fill, MAP_COLORS.strokeLight);
  for (const { style, path } of shapes) {
    if (!style.raised) continue;
    for (let dy = 0; dy > -RAISED; dy--) paint(path, dy, style.raised);
    paint(path, -RAISED, style.fill, '#FFFFFF');
  }
  if (p.showNames) drawLabels(c, p, (x, y, id) => ({ x, y: y - (p.styleOf(id).raised ? RAISED : 0), k: 1 }));
  c.restore();
}

/** Draws the 9:16 picture of the visited map. The preview and the saved picture are the same drawing. */
export function drawShareCard(c: CanvasRenderingContext2D, p: ShareCardParams) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  const sky = c.createLinearGradient(0, 0, 0, CARD_H);
  sky.addColorStop(0, '#FFF9EC');
  sky.addColorStop(0.6, '#FFF0D2');
  sky.addColorStop(1, '#FFE2AE');
  c.fillStyle = sky;
  c.fillRect(0, 0, CARD_W, CARD_H);

  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = INK;
  c.font = `800 84px ${DISPLAY}`;
  c.fillText('SafarStory', 72, 160);

  drawIndia(c, p);

  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = p.accent;
  c.font = `800 190px ${DISPLAY}`;
  c.fillText(`${p.percent}%`, CARD_W / 2, 1400);
  c.fillStyle = INK;
  c.font = `600 44px ${TEXT}`;
  c.fillText(p.caption, CARD_W / 2, 1478);

  c.fillStyle = 'rgba(90, 58, 20, 0.2)';
  c.fillRect(72, 1546, CARD_W - 144, 3);
  p.stats.forEach(([value, label], i) => {
    const x = (CARD_W * (i * 2 + 1)) / (p.stats.length * 2);
    c.fillStyle = INK;
    c.font = `800 84px ${DISPLAY}`;
    c.fillText(String(value), x, 1660);
    c.fillStyle = '#5E5340';
    c.font = `600 36px ${TEXT}`;
    c.fillText(label, x, 1718);
  });
  if (p.name) {
    c.fillStyle = INK;
    c.font = `700 40px ${TEXT}`;
    c.fillText(p.name, CARD_W / 2, 1828, CARD_W - 144);
  }
}
