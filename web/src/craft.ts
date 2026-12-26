// Habillage 3D de l'ornithoptère, entièrement modélisé ici : aucun fichier importé.
// Purement visuel : la physique ne connaît que les ellipsoïdes de models/ornithopter.xml.
// Repère du corps, en mètres : x avant, y gauche, z haut.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Vec3 = [number, number, number];
/** Demi-section de coque : bas, flanc (le plus large) et pont, chacun en [demi-largeur, hauteur]. */
interface Section { x: number; bottom: [number, number]; side: [number, number]; deck: [number, number] }

const hullPaint = new THREE.MeshStandardMaterial({ color: 0x7b705c, roughness: 0.75, metalness: 0.25, flatShading: true });
const machinery = new THREE.MeshStandardMaterial({ color: 0x3f3a32, roughness: 0.6, metalness: 0.5, flatShading: true });
const glass = new THREE.MeshStandardMaterial({ color: 0x1b2226, roughness: 0.15, metalness: 0.6 });
const blade = new THREE.MeshStandardMaterial({ color: 0x5d5444, roughness: 0.7, metalness: 0.3, flatShading: true });

const CABIN: Section[] = [
  { x: 0.245, bottom: [0.013, -0.036], side: [0.021, -0.024], deck: [0.014, -0.012] },
  { x: 0.205, bottom: [0.022, -0.048], side: [0.04, -0.02], deck: [0.026, 0.014] },
  { x: 0.13, bottom: [0.026, -0.052], side: [0.047, -0.014], deck: [0.031, 0.034] },
  { x: 0.03, bottom: [0.026, -0.05], side: [0.046, -0.01], deck: [0.031, 0.04] },
  { x: -0.07, bottom: [0.021, -0.042], side: [0.04, -0.004], deck: [0.028, 0.038] },
  { x: -0.14, bottom: [0.011, -0.016], side: [0.02, 0.006], deck: [0.014, 0.027] },
];
const BOOM: Section[] = [
  { x: -0.13, bottom: [0.009, -0.012], side: [0.017, 0.007], deck: [0.012, 0.026] },
  { x: -0.33, bottom: [0.006, 0.014], side: [0.011, 0.025], deck: [0.008, 0.036] },
];
const TAIL: Section[] = [
  { x: -0.315, bottom: [0.009, 0.008], side: [0.016, 0.025], deck: [0.011, 0.043] },
  { x: -0.345, bottom: [0.013, 0.004], side: [0.021, 0.026], deck: [0.015, 0.049] },
  { x: -0.405, bottom: [0.012, 0.008], side: [0.019, 0.028], deck: [0.013, 0.048] },
];
const DORSAL: Section[] = [
  { x: 0.15, bottom: [0.02, 0.026], side: [0.02, 0.032], deck: [0.013, 0.04] },
  { x: 0.115, bottom: [0.03, 0.026], side: [0.034, 0.055], deck: [0.022, 0.078] },
  { x: -0.115, bottom: [0.026, 0.02], side: [0.034, 0.055], deck: [0.022, 0.078] },
  { x: -0.19, bottom: [0.012, 0.018], side: [0.013, 0.027], deck: [0.008, 0.036] },
];

const ring = ({ x, bottom: b, side: s, deck: d }: Section): Vec3[] => [
  [x, b[0], b[1]], [x, s[0], s[1]], [x, d[0], d[1]], [x, -d[0], d[1]], [x, -s[0], s[1]], [x, -b[0], b[1]],
];

function fromTriangles(points: Vec3[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Coque fermée passant par des sections données d'avant en arrière. */
function loft(sections: Section[]): THREE.BufferGeometry {
  const rings = sections.map(ring);
  const triangles: Vec3[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    const [a, b] = [rings[i], rings[i + 1]];
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      triangles.push(a[j], b[k], a[k], a[j], b[j], b[k]);
    }
  }
  const [first, last] = [rings[0], rings[rings.length - 1]];
  for (let j = 1; j < 5; j++) triangles.push(first[0], first[j], first[j + 1], last[0], last[j + 1], last[j]);
  return fromTriangles(triangles);
}

/** Vitre posée sur la facette `face` entre les sections `i` et `i + 1` de la cabine. */
function pane(i: number, face: number, margin = 0.1): THREE.BufferGeometry {
  const [front, back] = [ring(CABIN[i]), ring(CABIN[i + 1])];
  const corner = (r: Vec3[], j: number) => new THREE.Vector3(...r[j]);
  const [a, b, c, d] = [corner(front, face), corner(front, face + 1), corner(back, face + 1), corner(back, face)];
  const normal = d.clone().sub(a).cross(b.clone().sub(a)).normalize();
  const at = (u: number, v: number): Vec3 =>
    a.clone().lerp(d, u).lerp(b.clone().lerp(c, u), v).addScaledVector(normal, 0.0008).toArray();
  const [lo, hi] = [margin, 1 - margin];
  return fromTriangles([at(lo, lo), at(hi, hi), at(lo, hi), at(lo, lo), at(hi, lo), at(hi, hi)]);
}

/** Barre entre deux points : cylindre à `sides` côtés. */
function strut(from: Vec3, to: Vec3, radius: number, endRadius = radius, sides = 6): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const axis = new THREE.Vector3(...to).sub(a);
  const geometry = new THREE.CylinderGeometry(endRadius, radius, axis.length(), sides);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()));
  return geometry.translate(...a.addScaledVector(axis, 0.5).toArray());
}

function box(size: Vec3, center: Vec3): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size).translate(...center);
}

/** Fusionne par matériau : un seul appel de rendu pour chacun. */
function assemble(parts: [THREE.Material, THREE.BufferGeometry[]][]): THREE.Group {
  const group = new THREE.Group();
  for (const [material, geometries] of parts) {
    const flat = geometries.map((geometry) => {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      g.deleteAttribute('uv');
      return g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(flat), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** `shoulders` : positions des articulations d'aile dans le repère du corps, lues dans le modèle physique. */
export function createBody(shoulders: Vec3[]): THREE.Group {
  const machine: THREE.BufferGeometry[] = [];

  for (const [x, y, z] of shoulders) {
    const out = Math.sign(y);
    machine.push(new THREE.IcosahedronGeometry(0.018, 2).translate(x, y - out * 0.004, z));
    machine.push(strut([x, y * 0.4, z], [x, y - out * 0.012, z], 0.023, 0.021, 16));
  }
  // Trois pattes repliées par côté.
  for (const side of [1, -1]) {
    for (const [hip, knee, foot] of [[0.12, 0.17, 0.125], [0.02, 0.015, -0.03], [-0.05, -0.1, -0.15]]) {
      const [h, k, f]: Vec3[] = [[hip, side * 0.018, -0.046], [knee, side * 0.056, -0.066], [foot, side * 0.062, -0.09]];
      machine.push(strut(h, k, 0.008, 0.006), strut(k, f, 0.006, 0.004), box([0.032, 0.012, 0.005], [f[0] - 0.006, f[1], f[2]]));
    }
  }
  // Colliers et conduites le long de la poutre de queue.
  for (const t of [0.15, 0.3, 0.45, 0.6, 0.75]) {
    machine.push(box([0.008, 0.036 - 0.012 * t, 0.034 - 0.012 * t], [-0.13 - 0.2 * t, 0, 0.007 + 0.018 * t]));
  }
  for (const y of [0.013, -0.013]) {
    machine.push(strut([-0.1, y, 0.034], [-0.33, y * 0.7, 0.038], 0.0025));
    machine.push(strut([-0.4, y * 0.75, 0.029], [-0.428, y * 0.75, 0.03], 0.0065, 0.0085, 12)); // tuyères
  }
  // Quille ventrale, antennes et capteurs de nez.
  machine.push(box([0.2, 0.026, 0.012], [0.03, 0, -0.054]));
  for (const y of [0.012, -0.012]) machine.push(strut([0.235, y, -0.036], [0.275, y, -0.04], 0.002, 0.001));

  const windows = [0, 1].flatMap((i) => [pane(i, 0), pane(i, 1), pane(i, 3), pane(i, 4)]);
  windows.push(pane(2, 1, 0.16), pane(2, 3, 0.16), pane(0, 2, 0.14));

  return assemble([
    [hullPaint, [loft(CABIN), loft(BOOM), loft(TAIL), loft(DORSAL)]],
    [machinery, machine],
    [glass, windows],
  ]);
}

/** Aile dans le repère de son ellipsoïde physique : centrée à mi-envergure, emplanture côté corps. */
export function createWing(length: number, chord: number, side: 1 | -1): THREE.Group {
  const outline: [number, number][] = [
    [0.16, 0.12], [0.24, 0.3], [0.5, 0.5], [0.8, 0.46], [0.93, 0.3], [1, 0.02],
    [0.97, -0.2], [0.8, -0.44], [0.45, -0.5], [0.24, -0.26], [0.16, -0.12],
  ];
  const shape = new THREE.Shape(outline.map(([y, x]) => new THREE.Vector2(x * chord, y * length)));
  const vane = new THREE.ExtrudeGeometry(shape, { depth: 0.0016, bevelEnabled: false }).translate(0, 0, -0.0008);

  const metal = [
    strut([0, 0, 0], [0, 0.17 * length, 0], 0.0065, 0.0055, 10),
    strut([0, 0.16 * length, 0], [0, 0.96 * length, 0], 0.0032, 0.001),
  ];
  // Manchon nervuré à l'emplanture.
  for (let i = 0; i < 9; i++) {
    const y = (0.045 + 0.012 * i) * length;
    metal.push(strut([0, y, 0], [0, y + 0.005 * length, 0], 0.0095 - 0.0003 * i, 0.0095 - 0.0003 * i, 10));
  }
  for (const y of [0.34, 0.5, 0.66, 0.8]) metal.push(box([0.86 * chord, 0.0022, 0.0026], [0, y * length, 0]));

  const wing = assemble([[blade, [vane]], [machinery, metal]]);
  wing.children.forEach((child) => child.position.setY(-length / 2));
  const root = new THREE.Group().add(wing);
  // Demi-tour autour de x : l'aile droite pointe vers -y en gardant son bord d'attaque vers l'avant.
  if (side < 0) wing.rotation.x = Math.PI;
  return root;
}
