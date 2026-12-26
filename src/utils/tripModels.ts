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

const VEHICLES: Record<TripMode | 'coach', (m: Model) => void> = {
  coach: (m) => {
    m.box('#2B2A33', 50, 8, 24, 0, 1);
    m.box('#FFFFFF', 60, 32, 32, 0, 7, 0, 7);
    m.box(GLASS, 48, 10, 33, 0, 22);
    m.box('#2F6BFF', 60.5, 5, 32.6, 0, 13);
    m.box('#D8DEE8', 40, 4, 16, 0, 38, 0, 2);
  },
  train: (m) => {
    m.box('#2B2A33', 50, 8, 24, -2, 1);
    m.box('#FF6B35', 48, 34, 33, -8, 7, 0, 7);
    // The nose slopes down to the front
    const nose = m.ball('#FF6B35', 16.4, 14, 7, 0);
    nose.scale.set(1.45, 0.98, 1);
    nose.position.y = 22;
    const screen = m.ball(GLASS, 13, 19, 14, 0);
    screen.scale.set(1.25, 0.78, 0.98);
    screen.position.y = 28;
    m.box(GLASS, 34, 10, 34, -12, 23);
    m.box('#FFFFFF', 49, 5, 33.8, -8.4, 13);
    for (const z of [-8, 8]) m.ball('#FFF3B0', 3.4, 34, 13, z);
  },
  bus: (m) => {
    m.wheels([-34, 32], 20, 11);
    m.box('#FFB81C', 112, 42, 42, 0, 8, 0, 9);
    m.box('#E6397F', 113, 7, 42.8, 0, 17);
    m.box(GLASS, 92, 14, 43, -4, 29);
    m.box(GLASS, 5, 20, 34, 54, 25, 0, 2);
    for (const z of [-13, 13]) m.ball('#FFF7C2', 4, 55, 12, z);
    // Luggage on the roof, as it should be
    m.box('#19A7A0', 24, 10, 24, -26, 50, 0, 3);
    m.box('#E6397F', 16, 13, 18, -4, 50, 3, 3);
    m.box('#7A4DFF', 18, 8, 26, 15, 50, 0, 3);
  },
  car: (m) => {
    m.wheels([-24, 25], 19, 10);
    m.box('#FF4D5E', 84, 20, 40, 0, 7, 0, 9);
    m.box(GLASS, 46, 18, 34, -6, 24, 0, 8);
    m.box('#FFFFFF', 36, 5, 32, -6, 39, 0, 2.5);
    m.box('#7A4DFF', 22, 9, 22, -8, 44, 0, 3);
    for (const z of [-12, 12]) m.ball('#FFF7C2', 4, 40, 13, z);
  },
  bike: (m) => {
    for (const x of [-22, 24]) m.tube('#2B2A33', 12, 12, 7, x, 8.5).rotation.x = Math.PI / 2;
    m.box('#19A7A0', 40, 13, 14, -5, 13, 0, 6);
    m.box('#2B2A33', 24, 5, 14, -10, 26, 0, 2);
    m.tube('#2B2A33', 2, 2, 30, 20, 12).rotation.z = 0.35;
    m.box('#2B2A33', 4, 4, 34, 15, 40, 0, 2);
    m.box('#FF6B35', 16, 24, 20, -8, 30, 0, 7);
    m.ball('#FFD23F', 11, -5, 52);
    m.box(GLASS, 6, 7, 16, 4, 59, 0, 3);
    m.box('#7A4DFF', 11, 20, 18, -20, 32, 0, 4);
  },
  boat: (m) => {
    m.slab('#FF6B35', [[-42, -17], [18, -17], [52, 0], [18, 17], [-42, 17]], 14, 3);
    m.slab('#FFF3DC', [[-39, -14], [17, -14], [46, 0], [17, 14], [-39, 14]], 3, 16);
    m.tube('#8A5A3C', 2, 2.5, 84, 2, 16, 0, 8);
    const sail = (color: string, pts: number[][]) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: 2, bevelEnabled: false });
      const mesh = new THREE.Mesh(g, paint(color));
      mesh.castShadow = true;
      m.add(mesh);
    };
    sail('#FFFFFF', [[-2, 26], [-2, 98], [-40, 26]]);
    sail('#FFD23F', [[6, 26], [6, 86], [36, 26]]);
  },
  flight: (m) => {
    const body = m.tube('#FFFFFF', 13, 13, 74, 0, -37);
    body.rotation.z = Math.PI / 2;
    body.position.y = 14;
    const nose = m.ball('#FFFFFF', 13, 37, 1);
    nose.scale.x = 1.5;
    const tail = m.ball('#FFFFFF', 13, -37, 1);
    tail.scale.x = 2;
    m.slab('#2F6BFF', [[16, 0], [-14, 72], [-28, 72], [-12, 0], [-28, -72], [-14, -72]], 4, 9);
    m.slab('#2F6BFF', [[-42, 0], [-56, 28], [-64, 28], [-58, 0], [-64, -28], [-56, -28]], 3, 16);
    const fin = m.box('#FF6B35', 20, 28, 4, -53, 20);
    fin.rotation.z = 0.45;
    for (const z of [-30, 30]) {
      const engine = m.tube('#FF6B35', 6, 6, 22, 4, -11, z);
      engine.rotation.z = Math.PI / 2;
      engine.position.y = 5;
    }
    m.box(GLASS, 10, 6, 17, 42, 17, 0, 3);
  },
  helicopter: (m) => {
    // Skids
    for (const z of [-15, 15]) {
      m.box('#2B2A33', 62, 4, 4, 4, 0, z, 2);
      for (const x of [-12, 18]) m.box('#2B2A33', 4, 12, 4, x, 3, z * 0.85);
    }
    const cabin = m.ball('#7A4DFF', 21, 4, 9);
    cabin.scale.set(1.5, 0.92, 0.95);
    const glass = m.ball(GLASS, 17, 18, 14);
    glass.scale.set(1.12, 0.86, 0.98);
    m.box('#FFD23F', 44, 5, 40.6, -4, 22, 0, 2);
    const boom = m.tube('#7A4DFF', 4, 9, 54, -48, 5);
    boom.rotation.z = Math.PI / 2;
    m.box('#FFD23F', 13, 26, 4, -74, 28).rotation.z = 0.35;
    m.box('#FFD23F', 9, 3, 28, -66, 32, 0, 1);
    m.box('#7A4DFF', 26, 8, 18, -2, 46, 0, 4);
    m.tube('#2B2A33', 3, 3, 14, 0, 50);
    const rotor = new Model();
    rotor.name = 'rotor';
    rotor.box('#2B2A33', 124, 2.5, 8, 0, 0, 0, 1);
    rotor.box('#2B2A33', 8, 2.5, 124, 0, 0, 0, 1);
    rotor.ball('#FFD23F', 5, 0, -2);
    rotor.position.y = 63;
    m.add(rotor);
    const tail = new Model();
    tail.name = 'tailRotor';
    tail.box('#2B2A33', 32, 4, 2, 0, -2, 0);
    tail.position.set(-76, 40, 5);
    m.add(tail);
  },
  walk: (m) => {
    m.box('#2F6BFF', 9, 22, 8, 0, 0, -7, 3).name = 'legL';
    m.box('#2F6BFF', 9, 22, 8, 0, 0, 7, 3).name = 'legR';
    m.box('#FFD23F', 18, 30, 26, 0, 20, 0, 7);
    m.box('#E6397F', 15, 28, 22, -15, 23, 0, 6);
    m.box('#19A7A0', 9, 9, 28, -15, 51, 0, 4);
    m.ball('#C98A5E', 11, 1, 50);
    m.tube('#FF6B35', 9, 13, 7, 1, 66);
    m.tube('#FF6B35', 17, 17, 2, 1, 65);
  },
};

export function makeVehicle(kind: TripMode | 'coach'): THREE.Group {
  const m = new Model();
  VEHICLES[kind](m);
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
