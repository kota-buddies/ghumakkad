import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { ProjectedRegion } from '../types/map';
import { MAP_COLORS } from './colors';

export interface MapView {
  scale: number;
  tx: number;
  ty: number;
}

export interface BlockStyle {
  fill: string;
  /** Visited: stands taller, with this colour on its sides. */
  raised?: string;
}

/** Block heights, in the map's own units (India is about 550 wide). */
const HEIGHT = 26;
const VISITED = 17;
const HOVER = 8;
/** Small islands are thin, or they would look like posts. */
const ISLAND = 4;
/** The land floats this far in front of the page. */
const GAP = 14;
/** Nearly face on, so the map stands in front of you instead of lying down. */
const TILT = (15 * Math.PI) / 180;
const FOV = 34;

type Point = [number, number];

interface Block {
  id: string;
  island: boolean;
  border: LineSegments2;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial[]>;
  path: Path2D;
  box: [number, number, number, number];
  height: number;
  speed: number;
  target: number;
  delay: number;
}

export function pathRings(pathD: string): Point[][] {
  return pathD
    .split('M')
    .slice(1)
    .map((ring) => ring.replace('Z', '').split('L').map((p) => p.split(',').map(Number) as Point));
}

const area = (ring: Point[]) =>
  ring.reduce((sum, [x, y], i) => {
    const [px, py] = ring[(i || ring.length) - 1];
    return sum + px * y - x * py;
  }, 0) / 2;

const length = (ring: Point[]) =>
  ring.reduce((sum, [x, y], i) => {
    const [px, py] = ring[(i || ring.length) - 1];
    return sum + Math.hypot(x - px, y - py);
  }, 0);

function inside(ring: Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function thin(ring: Point[], step: number): Point[] {
  const kept = [ring[0]];
  for (const p of ring) {
    const last = kept[kept.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= step) kept.push(p);
  }
  return kept;
}

const vectors = (ring: Point[]) => ring.map(([x, y]) => new THREE.Vector2(x, -y));

/**
 * A place's outline ready to be made solid. Simplifying can fold narrow inlets over themselves and
 * leave gaps in the top, so each try is measured and a finer outline used when it doesn't add up.
 */
function solid(ring: Point[], holes: Point[][]): THREE.Shape | null {
  let best: THREE.Shape | null = null;
  let bestGap = Infinity;
  for (const [step, withHoles] of [[0.3, true], [0.12, true], [0, true], [0.3, false], [0, false]] as const) {
    const outline = vectors(thin(ring, step));
    // Lakes too small to see would break the shape
    const lakes = (withHoles ? holes : [])
      .map((hole) => thin(hole, step))
      .filter((hole) => hole.length > 3 && Math.abs(area(hole)) > 1)
      .map(vectors);
    if (outline.length < 4) continue;
    if (THREE.ShapeUtils.isClockWise(outline)) outline.reverse();
    for (const lake of lakes) if (!THREE.ShapeUtils.isClockWise(lake)) lake.reverse();
    const points = [outline, ...lakes].flat();
    const covered = THREE.ShapeUtils.triangulateShape(outline, lakes).reduce(
      (sum, [i, j, k]) => sum + Math.abs(THREE.ShapeUtils.area([points[i], points[j], points[k]])),
      0
    );
    const wanted = THREE.ShapeUtils.area(outline) + lakes.reduce((sum, lake) => sum + THREE.ShapeUtils.area(lake), 0);
    const gap = Math.abs(covered - wanted) / wanted + (withHoles ? 0 : 0.002);
    if (gap < bestGap) {
      bestGap = gap;
      best = new THREE.Shape(outline);
      best.holes.push(...lakes.map((lake) => new THREE.Path(lake)));
    }
    if (gap < 0.001) break;
  }
  return best;
}

/** India as solid blocks standing on the sea, one per place. Draws only when something changes. */
export class MapScene {
  readonly canvas: HTMLCanvasElement;
  /** 0 while the land is still rising, 1 once it stands. */
  intro = 1;
  onFrame: (() => void) | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private world = new THREE.Group();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 100, 8000);
  private sun = new THREE.DirectionalLight('#FFFFFF', 1.55);
  private blocks: Block[] = [];
  private bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  private borders = {
    plain: new LineMaterial({ color: MAP_COLORS.strokeLight, linewidth: 1.2 }),
    visited: new LineMaterial({ color: '#FFFFFF', linewidth: 1.4 }),
  };
  private width = 1;
  private height = 1;
  private left = 0;
  private view: MapView = { scale: 1, tx: 0, ty: 0 };
  private frame = 0;
  private last = 0;
  private started = 0;
  private ray = new THREE.Raycaster();
  private probe = document.createElement('canvas').getContext('2d')!;

  constructor(regions: ProjectedRegion[]) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 9;
    this.sun.shadow.normalBias = 0.8;
    const shade = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
      new THREE.ShadowMaterial({ color: MAP_COLORS.shadow, opacity: 0.24 })
    );
    shade.position.y = -GAP;
    shade.receiveShadow = true;
    this.world.add(shade);
    this.scene.add(new THREE.AmbientLight('#FFFFFF', 1.95), this.sun, this.sun.target, this.world);
    this.build(regions);
  }

  private build(regions: ProjectedRegion[]) {
    const all = regions.map((region) => {
      const rings = pathRings(region.pathD).filter((ring) => ring.length > 3);
      const sign = Math.sign(area(rings.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a), rings[0] ?? [])));
      return {
        region,
        outers: rings.filter((ring) => Math.sign(area(ring)) === sign),
        holes: rings.filter((ring) => Math.sign(area(ring)) === -sign),
      };
    });
    const mainland = all.flatMap(({ outers }) => outers.filter((ring) => Math.abs(area(ring)) > 60));
    const touchesLand = (ring: Point[]) => {
      const own = mainland.filter((other) => other !== ring);
      const step = Math.max(1, Math.floor(ring.length / 12));
      return ring.some(
        ([x, y], i) => i % step === 0 && [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dy]) => own.some((o) => inside(o, x + dx, y + dy)))
      );
    };
    const [midX, midY] = [0, 1].map((axis) => {
      const values = regions.map((r) => (axis ? r.anchor.y : r.anchor.x));
      return (Math.min(...values) + Math.max(...values)) / 2;
    });
    for (const { region, outers, holes } of all) {
      const low: Point[][] = [];
      const high: Point[][] = [];
      for (const ring of outers) {
        const width = (2 * Math.abs(area(ring))) / length(ring);
        (width < 5 && !touchesLand(ring) ? low : high).push(ring);
      }
      for (const [rings, island] of [[high, false], [low, true]] as const) {
        if (!rings.length) continue;
        const shapes = rings.flatMap((ring) => solid(ring, holes.filter((hole) => inside(ring, hole[0][0], hole[0][1]))) ?? []);
        // One unit tall, standing on 0: each block is stretched to its height
        const geometry = new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false });
        geometry.rotateX(-Math.PI / 2);
        const line = shapes.flatMap((shape) =>
          [shape.getPoints(), ...shape.holes.map((hole) => hole.getPoints())].flatMap((points) =>
            points.flatMap((a, i) => {
              const b = points[(i + 1) % points.length];
              return [a.x, 0, -a.y, b.x, 0, -b.y];
            })
          )
        );
        const border = new LineSegments2(new LineSegmentsGeometry().setPositions(line), this.borders.plain);
        this.world.add(border);
        const mesh = new THREE.Mesh(geometry, [new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial()]);
        mesh.castShadow = mesh.receiveShadow = true;
        this.world.add(mesh);
        const xs = rings.flatMap((ring) => ring.map((p) => p[0]));
        const ys = rings.flatMap((ring) => ring.map((p) => p[1]));
        const box: Block['box'] = [xs, ys, xs, ys].map((v, i) =>
          v.reduce((a, b) => (i < 2 ? Math.min(a, b) : Math.max(a, b)))
        ) as Block['box'];
        this.bounds = this.bounds.map((v, i) => (i < 2 ? Math.min(v, box[i]) : Math.max(v, box[i]))) as Block['box'];
        this.blocks.push({
          id: region.id,
          island,
          border,
          mesh,
          path: new Path2D(region.pathD),
          box,
          height: 0,
          speed: 0,
          target: 0,
          delay: Math.hypot(region.anchor.x - midX, region.anchor.y - midY) * 1.1,
        });
      }
    }
  }

  /** `left` is how much of the left side panels cover: the land is centred in the rest. */
  resize(width: number, height: number, ratio: number, left = 0) {
    this.left = left;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.fit();
    this.render();
  }

  /** Moves the camera to where the whole land just fits. */
  private fit() {
    const [x0, y0, x1, y1] = this.bounds;
    const pad = (x1 - x0) * 0.012;
    const cx = (x0 + x1) / 2;
    let cz = (y0 + y1) / 2;
    this.camera.clearViewOffset();
    this.camera.aspect = (this.width - this.left) / this.height;
    const corners = [x0 - pad, x1 + pad].flatMap((x) =>
      [y0 - pad, y1 + pad].flatMap((z) => [0, HEIGHT + VISITED].map((y) => new THREE.Vector3(x, y, z)))
    );
    let [near, far] = [200, 6000];
    for (let i = 0; i < 24; i++) {
      const distance = (near + far) / 2;
      this.place(cx, cz, distance);
      const seen = corners.map((p) => p.clone().project(this.camera));
      const ys = seen.map((p) => p.y);
      cz -= ((Math.max(...ys) + Math.min(...ys)) / 2) * distance * Math.tan((FOV * Math.PI) / 360) * 0.8;
      const reach = Math.max(...seen.map((p) => Math.abs(p.x)), (Math.max(...ys) - Math.min(...ys)) / 2);
      if (reach > 0.985) near = distance;
      else far = distance;
    }
    this.place(cx, cz, far);
    if (this.left) this.camera.setViewOffset(this.width - this.left, this.height, -this.left, 0, this.width, this.height);
    const size = Math.max(x1 - x0, y1 - y0) * 0.95;
    this.sun.position.set(cx - size * 0.62, size * 1.4, cz - size * 0.8);
    this.sun.target.position.set(cx, 0, cz);
    Object.assign(this.sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: size * 4 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  private place(cx: number, cz: number, distance: number) {
    this.camera.position.set(cx, Math.cos(TILT) * distance, cz + Math.sin(TILT) * distance);
    this.camera.lookAt(cx, 0, cz);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** Heights grow slower than the map while zooming in, so tall places don't hide others. */
  private rise(scale: number) {
    return Math.pow(scale, 0.3);
  }

  setView(view: MapView) {
    this.view = view;
    const { scale, tx, ty } = view;
    this.world.position.set(tx, 0, ty);
    this.world.scale.set(scale, this.rise(scale), scale);
    this.render();
  }

  setStyles(styles: Map<string, BlockStyle>, hoveredId: string | null, animate: boolean) {
    for (const block of this.blocks) {
      const style = styles.get(block.id);
      if (!style) continue;
      block.mesh.material[0].color.set(style.fill);
      block.mesh.material[1].color.set(style.raised ?? MAP_COLORS.side);
      block.border.material = style.raised ? this.borders.visited : this.borders.plain;
      const extra = (style.raised ? VISITED : 0) + (hoveredId === block.id ? HOVER : 0);
      block.target = HEIGHT + extra * (block.island ? 0.25 : 1);
      if (!animate) block.height = block.target;
    }
    if (animate) this.play();
    else this.render();
  }

  /** The land rises out of the page, the middle first. */
  start() {
    this.intro = 0;
    this.started = performance.now();
    for (const block of this.blocks) block.height = 0;
    this.play();
  }

  private play() {
    if (this.frame) return;
    this.last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0, now - this.last) / 1000);
      this.last = now;
      let moving = false;
      const since = now - this.started;
      if (this.intro < 1) {
        this.intro = Math.min(1, since / 1000);
        moving = true;
      }
      for (const block of this.blocks) {
        if (this.intro < 1 && since < block.delay) continue;
        const gap = block.target - block.height;
        if (Math.abs(gap) < 0.02 && Math.abs(block.speed) < 0.1) {
          block.height = block.target;
          block.speed = 0;
          continue;
        }
        block.speed += (gap * 260 - block.speed * 21) * dt;
        block.height += block.speed * dt;
        moving = true;
      }
      this.render();
      this.onFrame?.();
      this.frame = moving ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }

  render() {
    for (const { mesh, border, height, island } of this.blocks) {
      const foot = island ? HEIGHT - ISLAND : 0;
      mesh.position.y = foot;
      mesh.scale.y = Math.max(0.01, height - foot);
      border.position.y = Math.max(foot, height) + 0.2;
    }
    this.renderer.render(this.scene, this.camera);
  }

  heightOf(id: string): number {
    return this.blocks.find((block) => block.id === id)?.height ?? HEIGHT;
  }

  /** Where a map point at this height is on screen, and how many pixels one map unit is there. */
  project(x: number, y: number, height: number, view: MapView = this.view) {
    const p = new THREE.Vector3(x * view.scale + view.tx, height * this.rise(view.scale), y * view.scale + view.ty);
    const depth = -p.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
    p.project(this.camera);
    return {
      x: ((p.x + 1) / 2) * this.width,
      y: ((1 - p.y) / 2) * this.height,
      k: (view.scale * this.height) / 2 / (Math.tan((FOV * Math.PI) / 360) * depth),
    };
  }

  /** Where a place's name goes. It rises only sideways with its place, so names keep their distance from each other. */
  labelSpot(x: number, y: number, id: string, view: MapView = this.view) {
    const height = this.heightOf(id);
    return { ...this.project(x, y, height, view), y: this.project(x, y, Math.min(HEIGHT, height), view).y };
  }

  /** The point under a screen position on a level plane, before zoom and pan are taken off. */
  unproject(sx: number, sy: number, height = HEIGHT * this.rise(this.view.scale)) {
    this.ray.setFromCamera(new THREE.Vector2((sx / this.width) * 2 - 1, 1 - (sy / this.height) * 2), this.camera);
    const { origin, direction } = this.ray.ray;
    const t = (height - origin.y) / direction.y;
    return { x: origin.x + direction.x * t, y: origin.z + direction.z * t };
  }

  /** The place under a screen position, its sides included. */
  pick(sx: number, sy: number): string | null {
    const { scale, tx, ty } = this.view;
    const rise = this.rise(scale);
    const top = Math.max(...this.blocks.map((block) => block.height));
    for (let height = top; height >= 0; height -= 1) {
      const p = this.unproject(sx, sy, height * rise);
      const x = (p.x - tx) / scale;
      const y = (p.y - ty) / scale;
      for (const { box, path, id, height: own } of this.blocks) {
        if (own + 0.5 < height || x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
        if (this.probe.isPointInPath(path, x, y, 'evenodd')) return id;
      }
    }
    return null;
  }

  /** Whether a screen position is on the land or a finger's width from it. */
  isNear(sx: number, sy: number, reach = 36): boolean {
    if (this.pick(sx, sy)) return true;
    for (let i = 0; i < 8; i++) {
      const turn = (i * Math.PI) / 4;
      if (this.pick(sx + Math.cos(turn) * reach, sy + Math.sin(turn) * reach)) return true;
    }
    return false;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.onFrame = null;
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
