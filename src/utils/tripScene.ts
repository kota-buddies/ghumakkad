import * as THREE from 'three';
import type { TripMode } from '../types/trip';
import type { Moment, TripLook, TripRoute } from './tripMap';
import {
  DISPLAY_FONT, INK, LABEL_HEIGHT, SEAS, SEAS_FROM, TEXT_FONT, TRIP_STYLES, clamp, describeStats, drawCard, drawTripFrame,
  labelOffset, mercatorX, mercatorY, momentAt, paintMap, placeOnLeg, roundRect,
} from './tripMap';
import { drawLabelLine, finalLabels } from './labelLayout';
import { makePin, makeVehicle } from './tripModels';
import { formatDistance } from './tripPlaces';

/*
 * The 3D view. The flat map is painted onto a table-like floor around the camera's target, and toy
 * models stand on it. Floor units are design pixels, so everything lines up with the flat map.
 */
const FOV = 30;
const MAX_TILT = 48;
/** How much floor the most tilted view can see, in half heights and widths of the video. */
const FLOOR = { up: 2.35, down: 1.3, wide: 1.62 };
/** How far the first and last view lean back. */
const FLAT_TILT = 17;
const rad = (deg: number) => (deg * Math.PI) / 180;
const COACHES = 3;

/** Overshoots a little, then settles: things pop up rather than fade in. */
const pop = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2);

/**
 * The painted map changes every frame. Marking it as sRGB makes Safari convert each copy on the
 * processor, which takes longer than everything else together, so the shader does that instead.
 */
function makeFloorMaterial() {
  const material = new THREE.MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      'diffuseColor *= sRGBTransferEOTF(texture2D(map, vMapUv));'
    );
  };
  return material;
}

class TripStage {
  private renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 100, 20000);
  private sun = new THREE.DirectionalLight('#FFF4E0', 2.3);
  private floorCanvas = document.createElement('canvas');
  private floorTexture: THREE.CanvasTexture | null = null;
  private floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), makeFloorMaterial());
  private shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.26 }));
  private vehicles = new Map<TripMode, THREE.Group[]>();
  private boats: THREE.Group[] = [];
  private pins: THREE.Group[] = [];
  private pinColor = '';
  constructor() {
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 1.5;
    this.sun.position.set(-900, 1700, 700);
    Object.assign(this.sun.shadow.camera, { left: -1500, right: 1500, top: 1500, bottom: -1500, near: 10, far: 4500 });
    this.shade.receiveShadow = true;
    this.shade.position.y = 0.6;
    this.scene.add(new THREE.HemisphereLight('#FFFFFF', '#E8CFB0', 2), this.sun, this.floor, this.shade);
    this.scene.fog = new THREE.Fog('#FFFFFF', 1, 2);
  }

  /** Phones drop 3D drawings when memory runs low; from then on everything comes out empty. */
  get lost() {
    return this.renderer.getContext().isContextLost();
  }

  private fleet(mode: TripMode) {
    let group = this.vehicles.get(mode);
    if (!group) {
      group = mode === 'train' ? [makeVehicle('train'), ...Array.from({ length: COACHES }, () => makeVehicle('coach'))] : [makeVehicle(mode)];
      group.forEach((g) => this.scene.add(g));
      this.vehicles.set(mode, group);
    }
    return group;
  }

  private setPins(count: number, color: string) {
    if (color !== this.pinColor) {
      for (const old of this.pins) {
        this.scene.remove(old);
        old.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      }
      this.pins = [];
      this.pinColor = color;
    }
    while (this.pins.length < count) {
      const pin = makePin(color);
      this.pins.push(pin);
      this.scene.add(pin);
    }
    this.pins.forEach((pin) => (pin.visible = false));
  }

  private tilt(m: Moment) {
    if (m.phase === 'intro') return FLAT_TILT;
    if (m.phase === 'zoom') return FLAT_TILT + (40 - FLAT_TILT) * m.p;
    if (m.phase === 'outro') return 40 + (FLAT_TILT - 40) * m.p;
    return m.phase === 'travel' ? 40 + (MAX_TILT - 40) * Math.sin(Math.PI * m.raw) : 40;
  }

  /** Where map points land on the very last frame. */
  private lastView({ overview, width: w, height: h }: TripRoute, distance: number) {
    const { scale, x: cx, y: cy } = overview;
    const tilt = rad(FLAT_TILT);
    const camera = new THREE.PerspectiveCamera(FOV, w / h, 100, 20000);
    camera.position.set(0, Math.cos(tilt) * distance, Math.sin(tilt) * distance);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return (x: number, y: number): [number, number] => {
      const spot = new THREE.Vector3((x - cx) * scale, 0, (y - cy) * scale).project(camera);
      return [((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h];
    };
  }

  draw(c: CanvasRenderingContext2D, route: TripRoute, look: TripLook, t: number) {
    const { settings, routeColor } = look;
    const style = TRIP_STYLES[settings.style] ?? TRIP_STYLES.journal;
    const { width: w, height: h, labels, legs } = route;
    const { width: outW, height: outH } = c.canvas;
    const k = outW / w;
    const m = momentAt(route, t);
    const { camera: view } = m;
    const X = (x: number) => (x - view.x) * view.scale;
    const Z = (y: number) => (y - view.y) * view.scale;
    const travelling = m.phase === 'travel';
    const opening = m.phase === 'intro' || m.phase === 'zoom';

    // Camera: tilted, with a slow sway that shows off the depth
    const tilt = rad(this.tilt(m));
    const sway = rad(5) * Math.sin(t * 0.55) * clamp((tilt - rad(17)) / rad(20));
    const distance = h / 2 / Math.tan(rad(FOV / 2));
    this.camera.aspect = w / h;
    this.camera.position.set(Math.sin(tilt) * Math.sin(sway), Math.cos(tilt), Math.sin(tilt) * Math.cos(sway)).multiplyScalar(distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== outW || size.y !== outH) this.renderer.setSize(outW, outH, false);
    this.renderer.setClearColor(style.haze);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(style.haze);
    fog.near = distance * 1.16;
    fog.far = distance * 1.5;

    // Floor
    const floorW = w * FLOOR.wide;
    const floorH = (h / 2) * (FLOOR.up + FLOOR.down);
    const detail = Math.min(k * 1.15, this.renderer.capabilities.maxTextureSize / Math.max(floorW, floorH));
    const pxW = Math.round(floorW * detail);
    const pxH = Math.round(floorH * detail);
    if (!this.floorTexture || this.floorCanvas.width !== pxW || this.floorCanvas.height !== pxH) {
      this.floorCanvas.width = pxW;
      this.floorCanvas.height = pxH;
      this.floorTexture?.dispose();
      this.floorTexture = new THREE.CanvasTexture(this.floorCanvas);
      this.floorTexture.premultiplyAlpha = true; // It has no see-through parts, and this skips another conversion
      this.floorTexture.generateMipmaps = false;
      this.floorTexture.minFilter = THREE.LinearFilter;
      this.floorTexture.anisotropy = 4;
      this.floor.material.map = this.floorTexture;
      this.floor.material.needsUpdate = true;
    }
    for (const plane of [this.floor, this.shade]) {
      plane.scale.set(floorW, 1, floorH);
      plane.position.z = ((FLOOR.down - FLOOR.up) * h) / 4;
    }
    paintMap(this.floorCanvas.getContext('2d')!, route, look, m, t, {
      k: detail, w: floorW, h: floorH, cx: floorW / 2, cy: (FLOOR.up * h) / 2, solid: true,
    });
    this.floorTexture.needsUpdate = true;

    // Wide videos are less tall, so everything standing on the map shrinks with them
    const unit = clamp(h / 1700, 0.66, 1);

    // Pins: the trip opens with only the first stop, then each one drops in on arrival
    this.setPins(labels.length, routeColor);
    const reached = Math.max(0, m.stop);
    labels.forEach((l, i) => {
      let grown = l.first <= reached ? 1 : 0;
      if (m.phase === 'intro' && l.first === 0) grown = pop(t / 0.45);
      if (m.phase === 'stop' && l.first === m.stop && m.stop > 0) grown = pop(m.since / 0.4);
      const pin = this.pins[i];
      pin.visible = grown > 0.01;
      pin.position.set(X(l.x), 0, Z(l.y));
      pin.scale.setScalar(Math.max(0.001, grown) * unit);
    });

    // Vehicles
    for (const group of this.vehicles.values()) group.forEach((g) => (g.visible = false));
    if (travelling) {
      const leg = legs[m.stop];
      const lift = Math.sin(Math.PI * m.p);
      const s = (leg.mode === 'flight' ? 1.9 : leg.mode === 'helicopter' ? 1.75 : 1.6) * unit * clamp(Math.min(m.raw, 1 - m.raw) * 12);
      this.fleet(leg.mode).forEach((g, i) => {
        const spot = placeOnLeg(leg, m.along, (-68 * i * s) / view.scale, ((leg.mode === 'train' ? 24 : 40) * Math.max(s, 0.4)) / view.scale);
        // Coaches come out of the station one after another
        const out = i ? clamp((m.along * view.scale - 68 * i * s) / 30 + 0.5) : 1;
        g.visible = s * out > 0.02;
        g.scale.setScalar(Math.max(s * out, 0.001));
        g.position.set(X(spot.x), 1, Z(spot.y));
        g.rotation.set(0, -spot.heading, 0);
        if (leg.mode === 'flight') {
          g.position.y = 20 + 210 * unit * lift;
          // Nose up on the climb, down on the descent, wings tipped into the turn
          const ahead = placeOnLeg(leg, m.along, 150 / view.scale, 40 / view.scale).heading - spot.heading;
          g.rotation.set(Math.max(-0.5, Math.min(0.5, Math.atan2(Math.sin(ahead), Math.cos(ahead)) * 1.6)), -spot.heading, 0.24 * Math.cos(Math.PI * m.p), 'YZX');
        } else if (leg.mode === 'helicopter') {
          // Straight up, nose down while it moves forward, then straight down
          const up = clamp(Math.min(m.p, 1 - m.p) * 5);
          g.position.y = 4 + 130 * unit * up * (2 - up) + Math.sin(t * 3) * 4 * up;
          g.rotation.set(Math.sin(t * 2.1) * 0.05 * up, -spot.heading, -0.16 * up, 'YZX');
          g.getObjectByName('rotor')!.rotation.y = t * 23;
          g.getObjectByName('tailRotor')!.rotation.z = t * 29;
        } else if (leg.mode === 'walk') {
          const step = Math.sin(t * 11);
          g.position.y = 1 + Math.abs(step) * 5;
          g.getObjectByName('legL')!.rotation.z = step * 0.55;
          g.getObjectByName('legR')!.rotation.z = -step * 0.55;
        } else if (leg.mode === 'boat') {
          g.rotation.x = Math.sin(t * 2.4) * 0.08;
        } else {
          g.position.y = 1 + Math.abs(Math.sin(t * 15 + i)) * 1.2;
        }
      });
    }

    // Little boats out at sea
    let boat = 0;
    for (const [name, lat, lon] of view.scale > SEAS_FROM ? SEAS : []) {
      const turn = Math.round((view.x - mercatorX(lon)) / 1e6) * 1e6;
      const x = X(mercatorX(lon) + turn);
      const z = Z(mercatorY(lat));
      if (Math.abs(x) > floorW / 2 || z < -FLOOR.up * h * 0.5 || z > FLOOR.down * h * 0.5) continue;
      const g = (this.boats[boat] ??= this.scene.add(makeVehicle('boat')).children.at(-1) as THREE.Group);
      boat++;
      const phase = name.length;
      g.visible = true;
      g.scale.setScalar(0.9 * unit);
      g.position.set(x + Math.sin(t * 0.4 + phase) * 46, Math.sin(t * 2 + phase) * 2, z - 52);
      g.rotation.set(Math.sin(t * 1.7 + phase) * 0.09, Math.cos(t * 0.4 + phase) > 0 ? 0.15 : Math.PI - 0.15, 0);
    }
    for (; boat < this.boats.length; boat++) this.boats[boat].visible = false;

    this.renderer.render(this.scene, this.camera);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(this.renderer.domElement, 0, 0, outW, outH);

    // Words go on top, unbent, in design pixels
    c.setTransform(k, 0, 0, k, 0, 0);
    c.lineJoin = c.lineCap = 'round';
    c.textBaseline = 'middle';
    const spot = new THREE.Vector3();
    const project = (x: number, y: number) => {
      spot.set(X(x), 0, Z(y)).project(this.camera);
      return [((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h];
    };
    const seen = travelling ? m.stop + 1 : m.stop;
    // Names glide to their places on the last frame while the camera pulls back
    const settle = 'p' in m && m.phase === 'outro' ? m.p : 0;
    // Worked out at the last stop, while nothing moves, so slow phones don't stutter on the way out
    const ending = m.phase === 'outro' || (m.phase === 'stop' && m.stop === route.points.length - 1);
    const planned = ending ? finalLabels(route, Boolean(settings.title.trim()), this.lastView(route, distance)) : null;
    const final = settle ? planned : null;
    final?.spots.forEach((s, i) => {
      if (!s?.line) return;
      const [px, py] = project(labels[i].x, labels[i].y);
      drawLabelLine(c, px, py, s.line, settle);
    });
    for (const [i, l] of labels.entries()) {
      const place = final?.spots[i];
      const arriving = l.first === seen;
      let alpha = l.first <= seen && !opening ? 1 : 0;
      if (final && !place) alpha = 1 - clamp(settle * 1.6);
      // The big caption already names the place we are at
      if (m.phase === 'stop' && l.first === m.stop) alpha = 0;
      if (travelling && arriving) alpha = clamp(m.raw * 4 - 0.4);
      if (alpha <= 0) continue;
      const [px, py] = project(l.x, l.y);
      let [dx, dy] = labelOffset(l.side === 'top' ? 'bottom' : l.side, l.width);
      let size = alpha;
      if (final && place) {
        size = 1 + (final.scale - 1) * settle;
        dx += (place.x - dx) * settle;
        dy += (place.y - dy) * settle;
      }
      if (px < -l.width || px > w + l.width || py < 0 || py > h) continue;
      c.save();
      if (place) {
        c.translate(px + dx, py + dy);
        c.scale(size, size);
        c.translate(-px - dx, -py - dy);
      } else {
        c.translate(px, py);
        c.scale(size, size);
        c.translate(-px, -py);
      }
      roundRect(c, px + dx + 4, py + dy + 5, l.width, LABEL_HEIGHT, 31);
      c.fillStyle = INK;
      c.fill();
      roundRect(c, px + dx, py + dy, l.width, LABEL_HEIGHT, 31);
      c.fillStyle = '#FFFFFF';
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 4;
      c.stroke();
      c.fillStyle = INK;
      c.font = `700 40px ${TEXT_FONT}`;
      c.textAlign = 'center';
      c.fillText(l.name, px + dx + l.width / 2, py + dy + 33);
      c.restore();
    }

    const title = settings.title.trim();
    // Only a first visit gets the big caption, so "5 / 15" counts places, not stops
    const arrivedAt = m.phase === 'stop' ? labels.findIndex((l) => l.first === m.stop) : -1;
    if (m.phase === 'stop' && arrivedAt >= 0) {
      const shown = pop(m.since / 0.32) * (1 - clamp((m.since - route.dwell + 0.14) / 0.14));
      this.sticker(c, w / 2, h * 0.735, labels[arrivedAt].name, `${arrivedAt + 1} / ${labels.length}`, shown, w * 0.84, routeColor, m.stop);
    }
    if (settings.showDistance && (travelling || m.phase === 'stop') && legs.length) {
      const done = legs.slice(0, m.stop).reduce((sum, l) => sum + l.km, 0);
      const km = travelling ? done + legs[m.stop].km * m.p : done;
      const rough = legs.slice(0, m.stop + (travelling ? 1 : 0)).some((l) => l.estimated);
      const words = formatDistance(km, settings.unit, rough);
      c.font = `800 54px ${DISPLAY_FONT}`;
      c.textAlign = 'center';
      const pill = Math.max(200, c.measureText(words).width + 72);
      // Tall videos keep clear of the app's buttons at the top; wide ones have a free corner
      const x = w > h ? 56 + pill / 2 : w / 2;
      const y = w > h ? 56 : h * 0.13;
      roundRect(c, x - pill / 2, y, pill, 86, 43);
      c.fillStyle = INK;
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.fillText(words, x, y + 46);
    }
    if (m.phase === 'intro' && title) this.sticker(c, w / 2, h * 0.17, title, '', pop(t / 0.4), w * 0.84, routeColor, 0);
    if (m.phase === 'outro' && m.p > 0.67) {
      drawCard(c, w, h, title, describeStats(route.stats, settings.unit), clamp(m.p * 3 - 2));
    }
  }

  /** Big outlined words, slightly askew, with a small tag above. */
  private sticker(c: CanvasRenderingContext2D, x: number, y: number, words: string, tag: string, scale: number, maxWidth: number, color: string, index: number) {
    if (scale <= 0.01) return;
    c.save();
    c.translate(x, y);
    c.rotate(rad(index % 2 ? 2.5 : -2.5));
    c.scale(scale, scale);
    c.textAlign = 'center';
    let size = 150 * clamp(c.canvas.height / c.canvas.width, 0.75, 1);
    c.font = `800 ${size}px ${DISPLAY_FONT}`;
    size = Math.min(size, (size * maxWidth) / c.measureText(words).width);
    c.font = `800 ${size}px ${DISPLAY_FONT}`;
    c.strokeStyle = INK;
    c.lineWidth = size * 0.2;
    c.strokeText(words, 4, 9);
    c.strokeText(words, 0, 0);
    c.fillStyle = '#FFFFFF';
    c.fillText(words, 0, 0);
    if (tag) {
      c.font = `700 36px ${TEXT_FONT}`;
      const width = c.measureText(tag).width + 44;
      const top = -size * 0.62 - 50;
      roundRect(c, -width / 2, top, width, 58, 29);
      c.fillStyle = color;
      c.fill();
      c.lineWidth = 5;
      c.stroke();
      c.fillStyle = '#FFFFFF';
      c.fillText(tag, 0, top + 31);
    }
    c.restore();
  }
}

let stage: TripStage | null | undefined;

/** Draws one moment of the trip in 3D, or flat where the browser has no WebGL. */
export function drawTrip(c: CanvasRenderingContext2D, route: TripRoute | null, look: TripLook, t: number) {
  if (stage === undefined || stage?.lost) {
    try {
      stage = new TripStage();
    } catch {
      stage = null;
    }
  }
  if (stage && route) {
    stage.draw(c, route, look, t);
    if (!stage.lost) return;
  }
  drawTripFrame(c, route, look, t);
}
