// Habillage 3D de l'ornithoptère, entièrement modélisé ici : aucun fichier importé.
// Purement visuel : la physique ne connaît que les ellipsoïdes de models/ornithopter.xml.
// Repère du corps, en mètres : x avant, y gauche, z haut.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Vec3 = [number, number, number];
/** Demi-section de coque : cinq points [demi-largeur, hauteur], du ventre au dos. */
interface Section { x: number; half: [number, number][] }

/** Peinture usée : poussière et salissures par bruit 3D, calculées dans le shader. */
function worn(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal;
        float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float stain = noise(vLocal * 45.0) * 0.6 + noise(vLocal * vec3(60.0, 200.0, 200.0)) * 0.4;
        diffuseColor.rgb *= 0.78 + 0.4 * stain;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.26, 0.15), 0.22 * smoothstep(0.55, 0.85, noise(vLocal * 28.0 + 7.0)));`);
  };
  return material;
}

const hullPaint = worn(0x6d664f, 0.8, 0.15);
const machinery = worn(0x423d33, 0.6, 0.45);
const blade = worn(0x5f5945, 0.75, 0.2);
const seam = new THREE.MeshStandardMaterial({ color: 0x3a3227, roughness: 0.9 });
const glass = new THREE.MeshStandardMaterial({ color: 0x3f4543, roughness: 0.12, metalness: 0.7 });

// Coque : toit presque horizontal, nez haut au menton rentrant, puis poutre de queue pleine.
const HULL: Section[] = [
  { x: 0.29, half: [[0.013, 0.022], [0.018, 0.027], [0.024, 0.04], [0.019, 0.053], [0.013, 0.058]] },
  { x: 0.25, half: [[0.017, -0.056], [0.024, -0.048], [0.034, 0.035], [0.027, 0.055], [0.016, 0.061]] },
  { x: 0.195, half: [[0.019, -0.067], [0.028, -0.057], [0.044, 0.031], [0.034, 0.056], [0.02, 0.064]] },
  { x: 0.125, half: [[0.021, -0.066], [0.032, -0.053], [0.052, 0.025], [0.041, 0.057], [0.024, 0.067]] },
  { x: 0, half: [[0.021, -0.058], [0.032, -0.045], [0.05, 0.015], [0.041, 0.056], [0.023, 0.069]] },
  { x: -0.115, half: [[0.017, -0.038], [0.027, -0.027], [0.041, 0.017], [0.033, 0.05], [0.018, 0.063]] },
  { x: -0.175, half: [[0.011, -0.012], [0.018, -0.006], [0.026, 0.022], [0.021, 0.046], [0.012, 0.057]] },
  { x: -0.47, half: [[0.006, 0.021], [0.009, 0.024], [0.012, 0.033], [0.01, 0.042], [0.006, 0.046]] },
];
/** Section de caisson biseauté, centrée en y. */
const boxy = (x: number, width: number, low: number, high: number): Section => {
  const bevel = Math.min(width, (high - low) / 2) * 0.35;
  return { x, half: [[width - bevel, low], [width, low + bevel], [width, (low + high) / 2], [width, high - bevel], [width - bevel, high]] };
};
// Bloc de queue : caisson, étage plus étroit, carénage suspendu dessous.
const TAIL = [
  [boxy(-0.405, 0.011, 0.024, 0.049), boxy(-0.425, 0.02, 0.018, 0.057), boxy(-0.51, 0.021, 0.018, 0.056), boxy(-0.52, 0.016, 0.022, 0.052)],
  [boxy(-0.518, 0.0155, 0.022, 0.051), boxy(-0.55, 0.014, 0.024, 0.049)],
  [boxy(-0.415, 0.007, 0.014, 0.022), boxy(-0.435, 0.014, 0.006, 0.022), boxy(-0.49, 0.013, 0.008, 0.022), boxy(-0.505, 0.008, 0.014, 0.022)],
];

const RING = 10;
const ring = ({ x, half }: Section): Vec3[] => [
  ...half.map(([y, z]): Vec3 => [x, y, z]),
  ...half.toReversed().map(([y, z]): Vec3 => [x, -y, z]),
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
    for (let j = 0; j < RING; j++) {
      const k = (j + 1) % RING;
      triangles.push(a[j], b[k], a[k], a[j], b[j], b[k]);
    }
  }
  const [first, last] = [rings[0], rings[rings.length - 1]];
  for (let j = 1; j < RING - 1; j++) triangles.push(first[0], first[j], first[j + 1], last[0], last[j + 1], last[j]);
  return fromTriangles(triangles);
}

/** Section de la coque à l'abscisse x, gonflée de `grow` mètres. */
function hullAt(x: number, grow: number): Section {
  const i = HULL.findIndex((section, n) => n + 1 < HULL.length && HULL[n + 1].x <= x && x <= section.x);
  const [a, b] = [HULL[i], HULL[i + 1]];
  const t = (a.x - x) / (a.x - b.x);
  const middle = a.half[2][1] + (b.half[2][1] - a.half[2][1]) * t;
  const half = a.half.map(([y, z], n): [number, number] => {
    const height = z + (b.half[n][1] - z) * t;
    return [y + (b.half[n][0] - y) * t + grow, height + Math.sign(height - middle) * grow];
  });
  return { x, half };
}

/** Bande qui ceinture la coque : joint de tôle ou collier. */
const band = (x: number, width: number, grow: number) =>
  loft([hullAt(x + width / 2, grow), hullAt(x, grow), hullAt(x - width / 2, grow)]);

/**
 * Panneau posé sur la facette `face` entre les sections `i` et `i + 1` de la coque, et sur la facette symétrique.
 * Contour en (u, v), sens direct : u va de l'avant à l'arrière, v du ventre vers le dos.
 */
function panel(i: number, face: number, outline: [number, number][]): THREE.BufferGeometry[] {
  const place = (j: number, contour: [number, number][]) => {
    const [front, back] = [ring(HULL[i]), ring(HULL[i + 1])];
    const [a, b, c, d] = [front[j], front[(j + 1) % RING], back[(j + 1) % RING], back[j]].map((point) => new THREE.Vector3(...point));
    const normal = c.clone().sub(a).cross(b.clone().sub(d)).normalize();
    const points = contour.map(([u, v]) =>
      a.clone().lerp(d, u).lerp(b.clone().lerp(c, u), v).addScaledVector(normal, 0.002).toArray());
    return fromTriangles(points.slice(2).flatMap((point, n) => [points[0], points[n + 1], point]));
  };
  const mirror = face === RING - 1 ? face : RING - 2 - face; // la face ventrale est sa propre symétrique
  const panels = [place(face, outline)];
  if (mirror !== face) panels.push(place(mirror, outline.map(([u, v]): [number, number] => [u, 1 - v]).toReversed()));
  return panels;
}
/** Point de la facette `face` côté gauche, pour poser un cadre. */
function onHull(i: number, face: number, u: number, v: number): THREE.Vector3 {
  const [a, b, c, d] = [HULL[i].half[face], HULL[i].half[face + 1], HULL[i + 1].half[face + 1], HULL[i + 1].half[face]];
  const mix = (n: 0 | 1) => (a[n] * (1 - u) + d[n] * u) * (1 - v) + (b[n] * (1 - u) + c[n] * u) * v;
  return new THREE.Vector3(HULL[i].x * (1 - u) + HULL[i + 1].x * u, mix(0), mix(1));
}
const rect = (u0: number, u1: number, v0: number, v1: number): [number, number][] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** Poutre à section rectangulaire [largeur, hauteur], effilée d'un bout à l'autre. */
function beam(from: Vec3, to: Vec3, start: [number, number], end: [number, number]): THREE.BufferGeometry {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const axis = b.clone().sub(a).normalize();
  const across = new THREE.Vector3(0, 0, 1).cross(axis).normalize();
  const up = axis.clone().cross(across);
  const corners = (center: THREE.Vector3, [w, h]: [number, number]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
    center.clone().addScaledVector(across, i * w / 2).addScaledVector(up, j * h / 2).toArray());
  const [p, q] = [corners(a, start), corners(b, end)];
  const triangles: Vec3[] = [p[0], p[2], p[1], p[0], p[3], p[2], q[0], q[1], q[2], q[0], q[2], q[3]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    triangles.push(p[i], p[j], q[j], p[i], q[j], q[i]);
  }
  return fromTriangles(triangles);
}

/** Barre entre deux points : cylindre à `sides` côtés. */
function strut(from: Vec3, to: Vec3, radius: number, endRadius = radius, sides = 8): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const axis = new THREE.Vector3(...to).sub(a);
  const geometry = new THREE.CylinderGeometry(endRadius, radius, axis.length(), sides);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()));
  return geometry.translate(...a.addScaledVector(axis, 0.5).toArray());
}

const box = (size: Vec3, center: Vec3) => new THREE.BoxGeometry(...size).translate(...center);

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
  const hull = [loft(HULL), ...TAIL.map(loft)];
  const machine: THREE.BufferGeometry[] = [];

  // Moyeux : carénage qui sort de la coque, bague, puis rotule sur l'articulation.
  for (const [x, y, z] of shoulders) {
    const out = Math.sign(y);
    const base: Vec3 = [x * 0.85, out * 0.022, z * 0.75];
    const collar: Vec3 = [x, y - out * 0.01, z];
    hull.push(strut(base, collar, 0.03, 0.024, 14));
    machine.push(strut([x, y - out * 0.012, z], [x, y - out * 0.004, z], 0.0205, 0.0205, 20));
    machine.push(new THREE.IcosahedronGeometry(0.0165, 3).translate(x, y, z));
  }

  // Deux pattes à l'avant et, sur le même principe, les deux petits bras qui stabilisent la rampe arrière.
  const legs: { hip: Vec3; knee: Vec3; ankle: Vec3; heel: Vec3; toe: Vec3; width: number }[] = [
    { hip: [0.1, 0.018, -0.062], knee: [0.16, 0.058, -0.07], ankle: [0.2, 0.074, -0.101], heel: [0.172, 0.07, -0.111], toe: [0.262, 0.084, -0.115], width: 0.02 },
    { hip: [-0.11, 0.02, -0.08], knee: [-0.075, 0.045, -0.084], ankle: [-0.045, 0.056, -0.103], heel: [-0.062, 0.053, -0.111], toe: [-0.008, 0.063, -0.114], width: 0.013 },
  ];
  for (const side of [1, -1]) {
    for (const { hip, knee, ankle, heel, toe, width } of legs) {
      const [h, k, a, b, t] = [hip, knee, ankle, heel, toe].map(([x, y, z]): Vec3 => [x, side * y, z]);
      const shift = (point: Vec3, x: number, z: number): Vec3 => [point[0] + x, point[1], point[2] + z];
      const mid = (p: Vec3, q: Vec3, n: number) => new THREE.Vector3(...p).lerp(new THREE.Vector3(...q), n).toArray();
      machine.push(beam(h, k, [width * 0.7, 0.014], [width * 0.6, 0.012]), beam(k, a, [width * 0.55, 0.013], [width * 0.45, 0.01]));
      machine.push(new THREE.IcosahedronGeometry(width * 0.42, 1).translate(...k), new THREE.IcosahedronGeometry(width * 0.36, 1).translate(...a));
      // Vérins de part et d'autre du genou.
      for (const dx of [0.35 * width, -0.35 * width]) machine.push(strut(shift(mid(h, k, 0.35), dx, -0.006), shift(mid(k, a, 0.7), dx, -0.003), 0.12 * width, 0.09 * width, 6));
      // Blindages, puis patin effilé et ses crampons.
      hull.push(beam(shift(mid(h, k, 0.15), 0, 0.006), shift(mid(h, k, 0.95), 0, 0.007), [width, 0.007], [width * 0.8, 0.006]));
      hull.push(beam(shift(mid(k, a, 0.12), 0, 0.007), shift(mid(k, a, 0.8), 0, 0.007), [width * 0.8, 0.006], [width * 0.6, 0.005]));
      hull.push(beam(b, mid(b, t, 0.6), [width * 0.8, 0.008], [width, 0.012]), beam(mid(b, t, 0.6), t, [width, 0.012], [width * 0.3, 0.003]));
      for (const n of [0.1, 0.3, 0.5, 0.7]) machine.push(box([0.005, width * 1.05, 0.005], shift(mid(b, t, n), 0, -0.006)));
    }
  }
  // Rampe arrière centrale : panneau large, bout biseauté, rebords, barreaux et vérins.
  const [hinge, bend, tip]: Vec3[] = [[-0.04, 0, -0.052], [-0.175, 0, -0.1], [-0.232, 0, -0.114]];
  hull.push(beam(hinge, bend, [0.046, 0.013], [0.04, 0.013]), beam(bend, tip, [0.04, 0.013], [0.026, 0.004]));
  machine.push(strut([-0.045, -0.027, -0.05], [-0.045, 0.027, -0.05], 0.009, 0.009, 12));
  for (let n = 0; n < 7; n++) {
    const [x, , z] = new THREE.Vector3(...hinge).lerp(new THREE.Vector3(...bend), 0.42 + 0.085 * n).toArray();
    machine.push(beam([x, -0.015, z + 0.0075], [x, 0.015, z + 0.0075], [0.004, 0.004], [0.004, 0.004]));
  }
  for (const side of [1, -1]) {
    hull.push(beam([-0.06, side * 0.023, -0.056], [-0.18, side * 0.02, -0.098], [0.005, 0.02], [0.004, 0.012]));
    machine.push(strut([-0.115, side * 0.01, -0.03], [-0.135, side * 0.016, -0.081], 0.0045, 0.003));
  }
  // Phares sous le menton.
  for (const side of [1, -1]) {
    for (const [x, z] of [[0.218, -0.072], [0.21, -0.081]]) {
      for (const y of [0.006, 0.016]) machine.push(strut([x - 0.02, side * y, z], [x, side * y, z], 0.0045, 0.0045, 10));
    }
  }

  // Châssis ventral et tuyauterie.
  machine.push(box([0.17, 0.036, 0.014], [0.035, 0, -0.062]), box([0.06, 0.03, 0.012], [0.09, 0, -0.07]));
  for (const y of [0.018, -0.018]) {
    machine.push(strut([0.14, y, -0.07], [-0.12, y * 0.9, -0.036], 0.0035));
  }

  // Queue : rail nervuré sous chaque flanc, nacelle ventrale, persiennes du bloc, trois canons.
  for (const side of [1, -1]) {
    machine.push(strut([-0.165, side * 0.0205, -0.004], [-0.43, side * 0.0105, 0.0225], 0.0028, 0.002, 4));
    for (let n = 0; n < 9; n++) {
      const t = (n + 0.5) / 9;
      machine.push(box([0.004, 0.005, 0.009], [-0.165 - 0.265 * t, side * (0.021 - 0.0095 * t), -0.002 + 0.0265 * t]));
    }
    for (let n = 0; n < 7; n++) machine.push(box([0.006, 0.002, 0.014], [-0.435 - 0.0105 * n, side * 0.021, 0.039]));
    // Deux grilles de refroidissement derrière les moyeux arrière.
    for (const z of [0.002, 0.026]) {
      for (let n = 0; n < 5; n++) machine.push(box([0.005, 0.01, 0.018], [-0.125 - 0.0085 * n, side * (0.037 - 0.0022 * n), z + 0.0012 * n]));
    }
    machine.push(strut([-0.545, side * 0.0075, 0.031], [-0.58, side * 0.0075, 0.031], 0.0052, 0.0044, 12));
  }
  machine.push(strut([-0.545, 0, 0.043], [-0.57, 0, 0.043], 0.0045, 0.0045, 12));
  machine.push(box([0.05, 0.014, 0.01], [-0.225, 0, -0.005]), box([0.07, 0.01, 0.005], [-0.465, 0, 0.0575]));

  // Cadre en relief de la vitre latérale.
  const frame = [[0, 0.5, 0.2], [1, 0, 0.16], [2, 0, 0.22], [2, 0.35, 0.32], [2, 0.92, 0.88], [1, 0, 0.88], [0, 0.25, 0.86]]
    .map(([i, u, v]) => onHull(i, 1, u, v));
  for (const side of [1, -1]) {
    frame.forEach((from, n) => {
      const to = frame[(n + 1) % frame.length];
      hull.push(strut([from.x, side * from.y, from.z], [to.x, side * to.y, to.z], 0.0034, 0.0034, 6));
    });
  }

  const windows = [
    ...panel(0, 9, rect(0.12, 0.85, 0.12, 0.88)), // vitre sous le nez
    // Pare-brise : grande vitre basse en trapèze, puis trois vitres sous le front.
    ...panel(0, 4, [[0.35, 0.14], [1, 0.06], [1, 0.94], [0.35, 0.86]]), ...panel(1, 4, rect(0, 0.9, 0.06, 0.94)), ...panel(1, 3, rect(0.05, 0.9, 0.2, 0.9)),
    ...panel(2, 4, rect(0.06, 0.74, 0.06, 0.94)), ...panel(2, 3, [[0.06, 0.2], [0.62, 0.3], [0.7, 0.9], [0.06, 0.9]]),
    // Vitre latérale d'un seul tenant, en pointe vers l'arrière.
    ...panel(0, 1, [[0.5, 0.2], [1, 0.16], [1, 0.88], [0.25, 0.86]]), ...panel(1, 1, [[0, 0.16], [1, 0.22], [1, 0.88], [0, 0.88]]),
    ...panel(2, 1, [[0, 0.22], [0.35, 0.32], [0.92, 0.88], [0, 0.88]]),
  ];
  const seams = [0.108, -0.112, -0.27, -0.35].map((x) => band(x, 0.0014, 0.0004));

  return assemble([[hullPaint, hull], [machinery, machine], [glass, windows], [seam, seams]]);
}

/** Aile dans le repère de son ellipsoïde physique : centrée à mi-envergure, emplanture côté corps. */
export function createWing(length: number, chord: number, side: 1 | -1): THREE.Group {
  // Lame droite à bout coupé, bord de fuite cranté. Même surface que l'ellipse physique, à quelques pour cent près.
  const outline: [number, number][] = [
    [0.17, 0.1], [0.235, 0.36], [0.95, 0.42], [1, 0.16], [0.985, -0.3], [0.8, -0.46],
    [0.795, -0.41], [0.56, -0.47], [0.555, -0.42], [0.3, -0.42], [0.225, -0.24], [0.17, -0.1],
  ];
  const shape = new THREE.Shape(outline.map(([y, x]) => new THREE.Vector2(x * chord, y * length)));
  const vane = new THREE.ExtrudeGeometry(shape, { depth: 0.0018, bevelEnabled: false }).translate(0, 0, -0.0009);

  const metal = [
    strut([0, 0, 0], [0, 0.2 * length, 0], 0.0062, 0.0052, 12),
    strut([0.06 * chord, 0.18 * length, 0], [0.12 * chord, 0.97 * length, 0], 0.0034, 0.0012),
  ];
  // Manchon nervuré, serré par quatre tirants.
  for (let i = 0; i < 10; i++) {
    const y = (0.042 + 0.0115 * i) * length;
    const radius = 0.0092 - 0.0003 * i;
    metal.push(strut([0, y, 0], [0, y + 0.0062 * length, 0], radius, radius, 14));
  }
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    metal.push(strut([x * 0.0072, 0.03 * length, z * 0.0072], [x * 0.005, 0.19 * length, z * 0.003], 0.0013, 0.0013, 5));
  }
  const lines = [box([0.0012, 0.68 * length, 0.0023], [-0.18 * chord, 0.6 * length, 0])];
  for (const y of [0.4, 0.68, 0.88]) lines.push(box([0.78 * chord, 0.0012, 0.0023], [-0.02 * chord, y * length, 0]));

  const wing = assemble([[blade, [vane]], [machinery, metal], [seam, lines]]);
  wing.children.forEach((child) => child.position.setY(-length / 2));
  // Demi-tour autour de x : l'aile droite pointe vers -y en gardant son bord d'attaque vers l'avant.
  if (side < 0) wing.rotation.x = Math.PI;
  return new THREE.Group().add(wing);
}
