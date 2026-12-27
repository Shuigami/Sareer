// Décor : ciel, dunes et sable emporté par le vent. Purement visuel, la physique n'a pas de sol.
import * as THREE from 'three';

export const GROUND = -0.55; // m, sous le point visé
const HAZE = 0xd8cdb9;
const SAND = 0xbd9c74;

/** Dôme en dégradé : fond, éclairage ambiant et reflets du vitrage. */
export function createSky(): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(70, 48, 48);
  const [zenith, haze, sand] = [new THREE.Color(0x7f959c), new THREE.Color(HAZE), new THREE.Color(SAND).multiplyScalar(0.7)];
  const position = geometry.getAttribute('position');
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: position.count }, (_, i) => {
    const z = position.getZ(i) / 70;
    return (z > -0.05 ? haze.clone().lerp(zenith, Math.max(0, z) ** 0.7) : sand).toArray();
  }).flat(), 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
}

export const createFog = () => new THREE.FogExp2(HAZE, 0.042);

/** Hauteur du sable en m : plat sous l'engin, puis des dunes à pente douce au vent et raide sous le vent. */
function height(x: number, y: number): number {
  const ridge = (t: number) => {
    const p = t - Math.floor(t);
    const s = p < 0.72 ? p / 0.72 : (1 - p) / 0.28;
    return s * s * (3 - 2 * s);
  };
  const large = ridge((x * 0.8 + y * 0.6 + 2.2 * Math.sin(y * 0.21 - x * 0.13)) / 13);
  const small = ridge((x * 0.55 - y * 0.83 + 1.1 * Math.sin(x * 0.4 + 1)) / 5.5);
  const patches = 0.65 + 0.35 * Math.sin(x * 0.17 + 2) * Math.cos(y * 0.15);
  const away = THREE.MathUtils.smoothstep(Math.hypot(x, y), 3.5, 14);
  return away * patches * (2.1 * large + 0.35 * small);
}

/** Rides du sable, en carte de normales répétable. */
function rippleNormals(anisotropy: number): THREE.DataTexture {
  const size = 512;
  const turn = (2 * Math.PI) / size;
  const relief = (i: number, j: number) =>
    Math.sin(14 * j * turn + 1.6 * Math.sin(i * turn) + 0.9 * Math.sin(3 * i * turn + 2 * j * turn)) * (0.75 + 0.25 * Math.sin(2 * i * turn + j * turn));
  const pixels = new Uint8Array(4 * size * size);
  const normal = new THREE.Vector3();
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const grain = () => (Math.random() - 0.5) * 0.35;
    normal.set((relief(i - 1, j) - relief(i + 1, j)) * 1.5 + grain(), (relief(i, j - 1) - relief(i, j + 1)) * 1.5 + grain(), 1).normalize();
    pixels.set([...normal.toArray().map((v) => 127.5 * (v + 1)), 255], 4 * (j * size + i));
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createGround(anisotropy: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  // Anneaux de plus en plus espacés : fin près de l'engin, large à l'horizon.
  const [rings, sectors] = [170, 288];
  const positions = [0, 0, GROUND];
  const uvs = [0, 0];
  const index: number[] = [];
  for (let r = 0; r < rings; r++) {
    const radius = 0.4 * (65 / 0.4) ** (r / (rings - 1));
    for (let s = 0; s < sectors; s++) {
      const angle = (2 * Math.PI * s) / sectors;
      const [x, y] = [radius * Math.cos(angle), radius * Math.sin(angle)];
      positions.push(x, y, GROUND + height(x, y));
      uvs.push(x / 0.8, y / 0.8); // la texture couvre 0,8 m
      const [a, b] = [1 + r * sectors + s, 1 + r * sectors + ((s + 1) % sectors)];
      if (r === 0) index.push(0, a, b);
      if (r < rings - 1) index.push(a, a + sectors, b + sectors, a, b + sectors, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    color: SAND, roughness: 1, envMapIntensity: 0.55, normalMap: rippleNormals(anisotropy), normalScale: new THREE.Vector2(0.55, 0.55),
  });
  const ground = new THREE.Mesh(geometry, material);
  ground.receiveShadow = true;
  return ground;
}

/** Grains emportés par le vent simulé : même direction, même vitesse. */
export function createDust(): { lines: THREE.LineSegments; update: (wind: ArrayLike<number>, dt: number) => void } {
  const [count, half, top] = [900, 1.8, 1]; // boîte de 3,6 m de côté au-dessus du sable
  const TRAIL = 0.07; // s de trajet dessinées par grain
  const grains = Array.from({ length: count }, () => ({
    x: (2 * Math.random() - 1) * half, y: (2 * Math.random() - 1) * half,
    z: GROUND + 0.01 + top * Math.random() ** 3, pace: 0.8 + 0.4 * Math.random(),
  }));
  const points = new THREE.BufferAttribute(new Float32Array(6 * count), 3);
  const geometry = new THREE.BufferGeometry().setAttribute('position', points);
  // Chaque grain a son éclat, et sa traînée s'efface.
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(grains.flatMap(() => {
    const alpha = 0.15 + 0.6 * Math.random() ** 2;
    return [1, 0.94, 0.84, alpha, 1, 0.94, 0.84, 0];
  }), 4));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  lines.frustumCulled = false;
  const wrap = (v: number) => (v > half ? v - 2 * half : v < -half ? v + 2 * half : v);
  return {
    lines,
    update(wind, dt) {
      grains.forEach((grain, i) => {
        const [vx, vy] = [wind[0] * grain.pace, wind[1] * grain.pace];
        grain.x = wrap(grain.x + vx * dt);
        grain.y = wrap(grain.y + vy * dt);
        points.setXYZ(2 * i, grain.x, grain.y, grain.z);
        points.setXYZ(2 * i + 1, grain.x - vx * TRAIL, grain.y - vy * TRAIL, grain.z);
      });
      points.needsUpdate = true;
    },
  };
}
