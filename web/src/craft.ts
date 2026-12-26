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
const glass = new THREE.MeshStandardMaterial({ color: 0x20262a, roughness: 0.08, metalness: 0.85 });

// Une seule coque en goutte, du menton jusqu'au bout de la queue.
const HULL: Section[] = [
  { x: 0.25, half: [[0.013, -0.06], [0.021, -0.053], [0.024, -0.043], [0.019, -0.033], [0.011, -0.029]] },
  { x: 0.215, half: [[0.019, -0.067], [0.035, -0.055], [0.041, -0.031], [0.032, -0.005], [0.017, 0.005]] },
  { x: 0.15, half: [[0.023, -0.069], [0.042, -0.053], [0.053, -0.021], [0.042, 0.024], [0.022, 0.04]] },
  { x: 0.07, half: [[0.024, -0.063], [0.041, -0.046], [0.054, -0.01], [0.045, 0.04], [0.024, 0.06]] },
  { x: -0.04, half: [[0.022, -0.051], [0.037, -0.036], [0.05, -0.002], [0.043, 0.049], [0.024, 0.068]] },
  { x: -0.13, half: [[0.016, -0.031], [0.026, -0.02], [0.035, 0.008], [0.03, 0.045], [0.017, 0.06]] },
  { x: -0.21, half: [[0.01, -0.009], [0.017, -0.002], [0.022, 0.016], [0.019, 0.038], [0.011, 0.047]] },
  { x: -0.43, half: [[0.006, 0.019], [0.009, 0.022], [0.012, 0.031], [0.01, 0.041], [0.006, 0.045]] },
];
const TAIL: Section[] = [
  { x: -0.4, half: [[0.008, 0.013], [0.013, 0.018], [0.016, 0.031], [0.013, 0.045], [0.008, 0.05]] },
  { x: -0.425, half: [[0.011, 0.01], [0.018, 0.016], [0.021, 0.032], [0.018, 0.048], [0.011, 0.054]] },
  { x: -0.475, half: [[0.009, 0.016], [0.014, 0.02], [0.017, 0.033], [0.014, 0.046], [0.009, 0.05]] },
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
 * Plaque posée sur la facette `face` entre les sections `i` et `i + 1` de la coque.
 * u va de l'avant à l'arrière, v suit la section ; `inset` est la marge en mètres.
 */
function patch(i: number, face: number, inset: number, [u0, u1] = [0, 1], [v0, v1] = [0, 1]): THREE.BufferGeometry {
  const [front, back] = [ring(HULL[i]), ring(HULL[i + 1])];
  const corner = (r: Vec3[], j: number) => new THREE.Vector3(...r[j]);
  const [a, b, c, d] = [corner(front, face), corner(front, face + 1), corner(back, face + 1), corner(back, face)];
  const normal = c.clone().sub(a).cross(b.clone().sub(d)).normalize();
  const du = inset / a.clone().lerp(b, 0.5).distanceTo(d.clone().lerp(c, 0.5));
  const at = (u: number, v: number): Vec3 => {
    const [start, end] = [a.clone().lerp(d, u), b.clone().lerp(c, u)];
    const dv = inset / start.distanceTo(end);
    return start.lerp(end, v + (v < 0.5 ? dv : -dv)).addScaledVector(normal, 0.0009).toArray();
  };
  const [lo, hi] = [u0 + du, u1 - du];
  return fromTriangles([at(lo, v0), at(hi, v1), at(lo, v1), at(lo, v0), at(hi, v0), at(hi, v1)]);
}
/** La même plaque des deux côtés. */
const patches = (i: number, face: number, ...rest: [number, [number, number]?]) =>
  [patch(i, face, ...rest), patch(i, RING - 2 - face, ...rest)];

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
  const hull = [loft(HULL), loft(TAIL)];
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

  // Quatre pattes massives : cuisse, vérin, tibia, pied à deux patins.
  for (const side of [1, -1]) {
    for (const [hip, knee, foot] of [[0.13, 0.19, 0.165], [-0.03, -0.085, -0.06]]) {
      const h: Vec3 = [hip, side * 0.024, -0.056];
      const k: Vec3 = [knee, side * 0.064, -0.074];
      const f: Vec3 = [foot, side * 0.074, -0.108];
      hull.push(strut(h, k, 0.012, 0.009, 6));
      machine.push(strut(k, f, 0.0075, 0.006, 6), strut([hip, side * 0.03, -0.068], [knee * 0.6 + foot * 0.4, side * 0.068, -0.088], 0.003));
      machine.push(new THREE.IcosahedronGeometry(0.0095, 1).translate(...k));
      for (const dy of [0.007, -0.007]) hull.push(box([0.05, 0.008, 0.006], [f[0] + 0.006, f[1] + dy, f[2] - 0.003]));
    }
  }
  // Châssis ventral et tuyauterie.
  machine.push(box([0.2, 0.03, 0.014], [0.05, 0, -0.068]));
  for (const y of [0.018, -0.018]) {
    machine.push(strut([0.14, y, -0.07], [-0.12, y * 0.9, -0.036], 0.0035));
    machine.push(strut([-0.12, y * 0.8, 0.061], [-0.4, y * 0.35, 0.046], 0.0022));
    machine.push(strut([0.24, y * 0.7, -0.058], [0.285, y * 0.7, -0.06], 0.0022, 0.0012));
    machine.push(strut([-0.47, y * 0.45, 0.033], [-0.498, y * 0.45, 0.034], 0.006, 0.008, 14));
  }
  // Colliers de la poutre de queue.
  for (const x of [-0.225, -0.262, -0.298, -0.333, -0.367]) machine.push(band(x, 0.009, 0.0022));

  // Pare-brise du menton au front, puis vitres latérales ; le reste de la tôle dessine les montants.
  const windows = [
    ...patches(0, 2, 0.0028), ...patches(0, 3, 0.0024), patch(0, 4, 0.0024),
    ...patches(1, 2, 0.0032), ...patches(1, 3, 0.003), patch(1, 4, 0.003), ...patches(1, 1, 0.0036),
    ...patches(2, 2, 0.0065, [0, 0.62]),
  ];
  // Joints de tôle et ouïes d'aération.
  const seams = [0.118, 0.02, -0.075, -0.165].map((x) => band(x, 0.0016, 0.0004));
  for (let n = 0; n < 5; n++) seams.push(...patches(4, 1, 0.0022, [0.3 + 0.11 * n, 0.38 + 0.11 * n]));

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
