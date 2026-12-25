import { INK, LABEL_HEIGHT, clamp } from './tripMap';
import type { TripRoute } from './tripMap';

/*
 * Names on the last frame, which is also the picture people share. Places can sit so close together
 * there that names have to spread out into free space, each tied to its pin by a thin line.
 */

interface Spot {
  /** Top left corner of the name, measured from its pin. */
  x: number;
  y: number;
  /** Where the line from the pin meets the name; null when they are side by side. */
  line: [number, number] | null;
}
export interface FinalLabels {
  scale: number;
  /** One per label of the route; null when there is no room at all. */
  spots: Array<Spot | null>;
}

type Box = [number, number, number, number];
type Segment = [number, number, number, number];
interface Option {
  box: Box;
  line: Segment;
  gap: number;
}

const ANGLES = 24;
const GAPS = [8, 36, 70, 110, 160, 220, 290, 370, 460, 560];
/** Beyond this gap a name needs a line to show which pin is its own. */
const NEEDS_LINE = 30;

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

function crosses([ax, ay, bx, by]: Segment, [cx, cy, dx, dy]: Segment) {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return (
    side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 &&
    side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0
  );
}

const cutsBox = (s: Segment, [l, t, r, b]: Box) =>
  (s[2] > l && s[2] < r && s[3] > t && s[3] < b) || crosses(s, [l, t, r, b]) || crosses(s, [l, b, r, t]);

/**
 * Tries every name around its pin, then keeps moving the ones in the way until nothing improves.
 * Where that ends depends on who goes first, so a few orders are tried and the tidiest is kept.
 */
function arrange(pins: Array<[number, number]>, widths: number[], area: Box, scale: number) {
  const pinBoxes = pins.map(([x, y]): Box => [x - 20, y - 44, x + 20, y + 10]);
  const half = (LABEL_HEIGHT * scale) / 2;
  const options = pins.map(([px, py], i) => {
    const wide = (widths[i] * scale) / 2;
    const out: Array<Option & { cost: number }> = [];
    for (const gap of GAPS) {
      for (let a = 0; a < ANGLES; a++) {
        const cos = Math.cos((a / ANGLES) * Math.PI * 2);
        const sin = Math.sin((a / ANGLES) * Math.PI * 2);
        const reach = gap + 18 + (sin < 0 ? 24 * -sin : 0);
        const toEdge = Math.min(wide / Math.max(1e-6, Math.abs(cos)), half / Math.max(1e-6, Math.abs(sin)));
        const x = px + cos * (reach + toEdge);
        const y = py + sin * (reach + toEdge);
        const box: Box = [x - wide, y - half, x + wide, y + half];
        if (box[0] < area[0] || box[1] < area[1] || box[2] > area[2] || box[3] > area[3]) continue;
        const line: Segment = [px, py, px + cos * reach, py + sin * reach];
        let cost = gap * 1.6 + (gap > NEEDS_LINE ? 50 : 0);
        pinBoxes.forEach((pin, j) => {
          if (overlap(box, pin)) cost += 900;
          else if (j !== i && gap > NEEDS_LINE && cutsBox(line, pin)) cost += 120;
        });
        out.push({ box, line, gap, cost });
      }
    }
    return out.sort((p, q) => p.cost - q.cost);
  });

  const clash = (a: Option, b: Option) => {
    const gap = 5;
    const area = overlap(a.box, [b.box[0] - gap, b.box[1] - gap, b.box[2] + gap, b.box[3] + gap]);
    let cost = area ? 4000 + area : 0;
    if (a.gap > NEEDS_LINE && cutsBox(a.line, b.box)) cost += 1500;
    if (b.gap > NEEDS_LINE && cutsBox(b.line, a.box)) cost += 1500;
    if (a.gap > NEEDS_LINE && b.gap > NEEDS_LINE && crosses(a.line, b.line)) cost += 700;
    return cost;
  };
  type Choice = Array<(Option & { cost: number }) | undefined>;
  const settleFrom = (order: number[]) => {
    const chosen: Choice = pins.map(() => undefined);
    for (let round = 0; round < 14; round++) {
      let moved = false;
      for (const i of order) {
        let best = Infinity;
        let pick = chosen[i];
        for (const o of options[i]) {
          if (o.cost >= best) break; // Sorted, so nothing further on can be better
          let cost = o.cost;
          for (let j = 0; j < pins.length && cost < best; j++) {
            const other = chosen[j];
            if (j !== i && other) cost += clash(o, other);
          }
          if (cost < best) {
            best = cost;
            pick = o;
          }
        }
        if (pick !== chosen[i]) moved = true;
        chosen[i] = pick;
      }
      if (!moved) break;
    }
    let total = 0;
    chosen.forEach((o, i) => {
      if (!o) total += 20000;
      else total += o.cost + chosen.slice(0, i).reduce((sum, other) => sum + (other ? clash(o, other) : 0), 0);
    });
    return { chosen, total };
  };
  const by = (value: (i: number) => number) => pins.map((_, i) => i).sort((a, b) => value(a) - value(b));
  const middle = [0, 1].map((k) => pins.reduce((sum, p) => sum + p[k], 0) / pins.length);
  const orders = [by((i) => i), by((i) => pins[i][0]), by((i) => pins[i][1]), by((i) => -pins[i][1]), by((i) => Math.atan2(pins[i][1] - middle[1], pins[i][0] - middle[0]))];
  const { chosen, total } = orders
    .slice(0, pins.length > 30 ? 1 : orders.length)
    .map(settleFrom)
    .reduce((a, b) => (b.total < a.total ? b : a));

  // Whatever still covers an earlier name is left out rather than shown half hidden
  const kept: Option[] = [];
  const result = chosen.map((o) => {
    if (!o || kept.some((other) => overlap(o.box, other.box))) return null;
    kept.push(o);
    return o;
  });
  return { result, total };
}

const known = new WeakMap<TripRoute, FinalLabels>();

/** `project` gives the place of a map point on the last frame, in design pixels. */
export function finalLabels(route: TripRoute, hasTitle: boolean, project: (x: number, y: number) => [number, number]): FinalLabels {
  const ready = known.get(route);
  if (ready) return ready;
  const { width: w, height: h, labels } = route;
  const pins = labels.map((l) => project(l.x, l.y));
  // Clear of the card with the totals, and of the app's buttons at the foot of a tall video
  const area: Box = [20, h * (h > 1500 ? 0.115 : 0.05) + (hasTitle ? 268 : 172) + 30, w - 20, h * (h > 1500 ? 0.92 : 0.975)];
  const widths = labels.map((l) => l.width);
  let scale = 1;
  let layout = arrange(pins, widths, area, scale);
  // Smaller names only when they make the picture clearly tidier
  for (const smaller of [0.86, 0.74]) {
    if (layout.total < labels.length * 30) break;
    const next = arrange(pins, widths, area, smaller);
    if (next.total < layout.total * 0.85) {
      layout = next;
      scale = smaller;
    }
  }
  const spots = layout.result.map((o, i) => {
    if (!o) return null;
    const [px, py] = pins[i];
    const line: Spot['line'] = o.gap > NEEDS_LINE ? [o.line[2] - px, o.line[3] - py] : null;
    return { x: o.box[0] - px, y: o.box[1] - py, line };
  });
  const final = { scale, spots };
  known.set(route, final);
  return final;
}

/** The thin line from a pin to its name, `p` of the way out. */
export function drawLabelLine(c: CanvasRenderingContext2D, x: number, y: number, [dx, dy]: [number, number], p: number) {
  if (p <= 0) return;
  c.save();
  c.globalAlpha = clamp(p * 1.5);
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + dx * p, y + dy * p);
  c.strokeStyle = INK;
  c.lineWidth = 3.5;
  c.stroke();
  c.restore();
}
