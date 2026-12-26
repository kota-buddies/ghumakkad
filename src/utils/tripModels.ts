import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { TripMode } from '../types/trip';

/*
 * Toy models built from simple solids. One unit is one design pixel, x is forward, y is up,
 * and every model stands on y = 0.
 */
const materials = new Map<string, THREE.Material>();
const paint = (color: string) => {
  let m = materials.get(color);
  if (!m) materials.set(color, (m = new THREE.MeshLambertMaterial({ color })));
  return m;
};

class Model extends THREE.Group {
  private put(geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, paint(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.add(mesh);
    return mesh;
  }
  /** `y` is the bottom of the solid in all of these. */
  box(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, round = 0) {
    const g = round ? new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
    return this.put(g, color, x, y + h / 2, z);
  }
  tube(color: string, top: number, bottom: number, h: number, x = 0, y = 0, z = 0, sides = 20) {
    return this.put(new THREE.CylinderGeometry(top, bottom, h, sides), color, x, y + h / 2, z);
  }
  ball(color: string, r: number, x = 0, y = 0, z = 0, stretch = 1) {
    const mesh = this.put(new THREE.SphereGeometry(r, 20, 14), color, x, y + r * stretch, z);
    mesh.scale.y = stretch;
    return mesh;
  }
  /** A flat outline in the x-z plane, given some thickness. */
  slab(color: string, outline: number[][], thickness: number, y: number) {
    const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    return this.put(g, color, 0, y + thickness, 0);
  }
  wheels(xs: number[], z: number, r = 9) {
    for (const x of xs) for (const side of [-1, 1]) {
      this.tube('#2B2A33', r, r, 7, x, r - 3.5, side * z).rotation.x = Math.PI / 2;
      this.tube('#E9E4D8', r * 0.45, r * 0.45, 8, x, r - 4, side * z).rotation.x = Math.PI / 2;
    }
  }
}

const GLASS = '#253B52';

const VEHICLES: Record<TripMode | 'coach', (m: Model, body: string, accent: string) => void> = {
  // Modern rides: rounded bodies, wide glass bands, LED light bars, in the map style's colours
  coach: (m, body, accent) => {
    m.box('#2B2A33', 50, 6, 22, 0, 1);
    m.box(body, 62, 34, 32, 0, 6, 0, 12);
    m.box(GLASS, 52, 9, 32.6, 0, 24, 0, 3);
    m.box(accent, 62.5, 4, 32.8, 0, 15, 0, 2);
  },
  train: (m, body, accent) => {
    // A bullet train: long rounded body and a stretched, pointed nose
    m.box('#2B2A33', 50, 6, 22, -4, 1);
    m.box(body, 52, 34, 32, -10, 6, 0, 12);
    const nose = m.ball(body, 16, 16, 6, 0);
    nose.scale.set(2.1, 1.05, 1);
    nose.position.y = 22;
    const screen = m.ball(GLASS, 12, 24, 0, 0);
    screen.scale.set(1.6, 0.6, 0.9);
    screen.position.y = 31;
    m.box(GLASS, 44, 9, 32.6, -12, 24, 0, 3);
    m.box(accent, 53, 4, 32.8, -10, 15, 0, 2);
    for (const z of [-7, 7]) m.ball('#FFF7C2', 3, 44, 12, z);
  },
  bus: (m, body, accent) => {
    // An electric city bus with a panoramic window band and a battery pod on the roof
    m.wheels([-36, 34], 20, 11);
    m.box(body, 116, 44, 42, 0, 8, 0, 14);
    m.box(GLASS, 100, 16, 43, -2, 28, 0, 6);
    m.box(GLASS, 6, 26, 36, 56, 20, 0, 3);
    m.box(accent, 117, 5, 42.8, 0, 18, 0, 2);
    m.box('#FFFFFF', 70, 6, 30, -10, 52, 0, 3);
    m.box('#FFFFFF', 3, 4, 34, 58.5, 13, 0, 2);
  },
  car: (m, body, accent) => {
    // A compact EV: one rounded body under a glass bubble, light bars front and back
    m.wheels([-24, 24], 19, 10);
    m.box(body, 86, 22, 40, 0, 6, 0, 11);
    const dome = m.ball(GLASS, 22, -4, 18);
    dome.scale.set(1.5, 0.8, 0.85);
    m.box(accent, 87, 4, 40.8, 0, 14, 0, 2);
    m.box('#FFFFFF', 4, 4, 30, 42, 17, 0, 2);
    m.box('#FF3B5C', 4, 4, 30, -42, 17, 0, 2);
  },
  bike: (m, body, accent) => {
    // A rounded e-scooter with a front shield; the rider's helmet matches the scooter
    for (const x of [-22, 24]) {
      m.tube('#2B2A33', 12, 12, 7, x, 8.5).rotation.x = Math.PI / 2;
      m.tube('#E9E4D8', 5, 5, 8, x, 8).rotation.x = Math.PI / 2;
    }
    m.box(body, 44, 14, 16, -4, 12, 0, 7);
    m.box(body, 10, 30, 14, 18, 14, 0, 5);
    m.box('#2B2A33', 24, 5, 15, -10, 26, 0, 2.5);
    m.box('#FFFFFF', 4, 4, 34, 18, 44, 0, 2);
    m.ball('#FFF7C2', 3.5, 24, 34);
    m.box(accent, 16, 24, 20, -8, 30, 0, 7);
    m.ball(body, 11, -5, 52);
    m.box(GLASS, 6, 7, 16, 4, 59, 0, 3);
    m.box('#FFFFFF', 11, 20, 18, -20, 32, 0, 4);
  },
  boat: (m, body, accent) => {
    m.slab(body, [[-42, -17], [18, -17], [52, 0], [18, 17], [-42, 17]], 14, 3);
    m.slab('#FFFFFF', [[-39, -14], [17, -14], [46, 0], [17, 14], [-39, 14]], 3, 16);
    m.box(GLASS, 18, 8, 18, -14, 19, 0, 3);
    m.tube('#FFFFFF', 2, 2.5, 84, 2, 16, 0, 8);
    const sail = (color: string, pts: number[][]) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: 2, bevelEnabled: false });
      const mesh = new THREE.Mesh(g, paint(color));
      mesh.castShadow = true;
      m.add(mesh);
    };
    sail('#FFFFFF', [[-2, 26], [-2, 98], [-40, 26]]);
    sail(accent, [[6, 26], [6, 86], [36, 26]]);
  },
  flight: (m, body, accent) => {
    // A chubby modern jet: white body with a window band, wings, tail and engines in the style's colours
    const hull = m.tube('#FFFFFF', 13, 13, 70, 0, -35);
    hull.rotation.z = Math.PI / 2;
    hull.position.y = 14;
    const nose = m.ball('#FFFFFF', 13, 35, 1);
    nose.scale.x = 1.7;
    const tail = m.ball('#FFFFFF', 13, -35, 1);
    tail.scale.set(2.2, 0.9, 0.9);
    const cockpit = m.ball(GLASS, 9, 43, 9);
    cockpit.scale.set(1.3, 0.6, 1.1);
    m.box(GLASS, 56, 3, 26.4, -2, 16, 0, 1.5);
    m.box(body, 70, 3, 26.2, -2, 8, 0, 1.5);
    m.slab(body, [[16, 0], [-14, 72], [-28, 72], [-12, 0], [-28, -72], [-14, -72]], 4, 9);
    for (const z of [-71, 71]) m.box(accent, 12, 12, 3, -21, 11, z, 1.5);
    m.slab(body, [[-42, 0], [-56, 28], [-64, 28], [-58, 0], [-64, -28], [-56, -28]], 3, 16);
    const fin = m.box(body, 22, 30, 4, -54, 20, 0, 2);
    fin.rotation.z = 0.5;
    for (const z of [-30, 30]) {
      const engine = m.tube(accent, 7, 6, 22, 4, -11, z);
      engine.rotation.z = Math.PI / 2;
      engine.position.y = 5;
      const intake = m.tube('#FFFFFF', 7.4, 7.4, 3, 15, -1.5, z);
      intake.rotation.z = Math.PI / 2;
      intake.position.y = 5;
    }
  },
  helicopter: (m, body, accent) => {
    // Skids
    for (const z of [-15, 15]) {
      m.box('#2B2A33', 62, 4, 4, 4, 0, z, 2);
      for (const x of [-12, 18]) m.box('#2B2A33', 4, 12, 4, x, 3, z * 0.85);
    }
    // A bubbly cabin, mostly glass at the front
    const cabin = m.ball(body, 22, 2, 8);
    cabin.scale.set(1.45, 0.95, 0.95);
    const glass = m.ball(GLASS, 18, 16, 13);
    glass.scale.set(1.15, 0.9, 0.98);
    m.box(accent, 40, 4, 41.5, -2, 22, 0, 2);
    const boom = m.tube(body, 3.5, 8, 54, -48, 5);
    boom.rotation.z = Math.PI / 2;
    m.box(accent, 14, 24, 4, -74, 28, 0, 2).rotation.z = 0.35;
    m.box(accent, 9, 3, 28, -66, 32, 0, 1);
    m.box(body, 22, 8, 16, -2, 46, 0, 4);
    m.tube('#2B2A33', 3, 3, 14, 0, 50);
    const rotor = new Model();
    rotor.name = 'rotor';
    rotor.box('#2B2A33', 124, 2.5, 8, 0, 0, 0, 1);
    rotor.box('#2B2A33', 8, 2.5, 124, 0, 0, 0, 1);
    rotor.ball(accent, 5, 0, -2);
    rotor.position.y = 63;
    m.add(rotor);
    const tail = new Model();
    tail.name = 'tailRotor';
    tail.box('#2B2A33', 32, 4, 2, 0, -2, 0);
    tail.position.set(-76, 40, 5);
    m.add(tail);
  },
  walk: (m, body, accent) => {
    // A traveller in a hoodie with a backpack and bucket hat
    m.box('#2B3A55', 9, 22, 8, 0, 0, -7, 3).name = 'legL';
    m.box('#2B3A55', 9, 22, 8, 0, 0, 7, 3).name = 'legR';
    m.box(body, 18, 30, 26, 0, 20, 0, 7);
    m.box(accent, 15, 28, 22, -15, 23, 0, 6);
    m.box('#FFFFFF', 9, 9, 28, -15, 51, 0, 4);
    m.ball('#C98A5E', 11, 1, 50);
    m.tube(accent, 9, 13, 7, 1, 66);
    m.tube(accent, 17, 17, 2, 1, 65);
  },
};

export function makeVehicle(kind: TripMode | 'coach', ride: [string, string] = ['#FF6B35', '#FFD23F']): THREE.Group {
  const m = new Model();
  VEHICLES[kind](m, ...ride);
  return m;
}

/** A map pin in the route's colour, its tip on the ground. */
export function makePin(color: string): THREE.Group {
  const m = new Model();
  m.tube(color, 13, 1.5, 34, 0, 0, 0, 24);
  m.ball(color, 19, 0, 27);
  // The white dot faces the viewer, who always looks from the front and above
  const dot = m.ball('#FFFFFF', 8.5, 0, 0);
  dot.position.set(0, 55, 12.5);
  return m;
}
