import loadMujoco from '@mujoco/mujoco';
import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import modelXml from '../../models/ornithopter.xml?raw';
import gaitConfig from '../../models/gait.json';
import { gaitFromConfig, wingTargets } from './gait';

const SAND = 0xd9a066;
const SKY = 0xf0d3a8;

async function main() {
  const mujoco = await loadMujoco({ locateFile: () => wasmUrl });
  const model = mujoco.MjModel.from_xml_string(modelXml);
  const data = new mujoco.MjData(model);
  const gait = gaitFromConfig(gaitConfig);
  const dt: number = model.opt.timestep;
  const weight = -model.opt.gravity[2] * model.body_mass.reduce((sum: number, m: number) => sum + m, 0);

  const applyTargets = (target: Float64Array, offset: number) => {
    const wing = wingTargets(data.time, gait);
    for (let i = 0; i < 4; i++) target.set(wing, offset + 2 * i);
  };
  applyTargets(data.qpos, 7);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  const view = document.querySelector('#view')!;
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 3, 9);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
  camera.up.set(0, 0, 1); // MuJoCo : z vers le haut
  camera.position.set(1.0, 0.85, 0.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minDistance = 0.4;
  controls.maxDistance = 4;
  controls.maxPolarAngle = Math.PI * 0.6;

  scene.add(new THREE.HemisphereLight(0xfff1dc, SAND, 1.6));
  const sun = new THREE.DirectionalLight(0xfff0d8, 3);
  sun.position.set(-1, 1.2, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -0.8, right: 0.8, top: 0.8, bottom: -0.8, far: 5 });
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: SAND, roughness: 1 }));
  ground.position.z = -0.4;
  ground.receiveShadow = true;
  scene.add(ground);

  // Le modèle ne contient que des ellipsoïdes : une sphère unité mise à l'échelle suffit.
  const sphere = new THREE.SphereGeometry(1, 48, 24);
  const meshes = Array.from({ length: model.ngeom as number }, (_, i) => {
    const [r, g, b, a] = model.geom_rgba.subarray(4 * i, 4 * i + 4);
    const material = new THREE.MeshStandardMaterial({ opacity: a, transparent: a < 1, roughness: 0.7 });
    material.color.setRGB(r, g, b, THREE.SRGBColorSpace);
    const mesh = new THREE.Mesh(sphere, material);
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  });
  const drawModel = () => {
    const { geom_xpos: p, geom_xmat: m } = data;
    const s = model.geom_size;
    meshes.forEach((mesh, i) => {
      const [j, k] = [3 * i, 9 * i];
      const [sx, sy, sz] = [s[j], s[j + 1], s[j + 2]];
      mesh.matrix.set(
        m[k] * sx, m[k + 1] * sy, m[k + 2] * sz, p[j],
        m[k + 3] * sx, m[k + 4] * sy, m[k + 5] * sz, p[j + 1],
        m[k + 6] * sx, m[k + 7] * sy, m[k + 8] * sz, p[j + 2],
        0, 0, 0, 1,
      );
    });
  };

  // Portance moyennée sur le dernier cycle complet.
  const cycleSteps = Math.round(1 / (gait.frequency * dt));
  const lifts: number[] = [];
  const step = () => {
    applyTargets(data.ctrl, 0);
    mujoco.mj_step(model, data);
    lifts.push(data.qfrc_fluid[2]);
    if (lifts.length > cycleSteps) lifts.shift();
  };

  const speed = document.querySelector<HTMLSelectElement>('#speed')!;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) speed.value = '0';
  const ratio = document.querySelector('#ratio')!;
  document.querySelector('#settings')!.textContent =
    `${gaitConfig.frequency_hz} Hz, amplitude ±${gaitConfig.amplitude_deg}°, angle ${gaitConfig.angle_deg}°`;

  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(view.clientWidth, view.clientHeight);
    camera.aspect = view.clientWidth / view.clientHeight;
    // Au moins 40° de champ horizontal, pour garder l'envergure visible en portrait.
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 9) / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  mujoco.mj_forward(model, data);
  let last = performance.now();
  let lastHud = 0;
  let pending = 0;
  renderer.setAnimationLoop((now) => {
    // Plafond à 50 ms : après un onglet en arrière-plan, on ne rattrape pas le retard.
    pending += (Math.min(Math.max(now - last, 0), 50) / 1000) * Number(speed.value);
    last = now;
    for (; pending >= dt; pending -= dt) step();
    drawModel();
    if (lifts.length === cycleSteps && now - lastHud > 250) {
      const mean = lifts.reduce((a, b) => a + b) / cycleSteps / weight;
      ratio.textContent = mean.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      lastHud = now;
    }
    controls.update();
    renderer.render(scene, camera);
  });
}

main().catch((error) => {
  console.error(error);
  document.querySelector('#error')!.textContent = `Impossible de lancer la simulation : ${error.message ?? error}`;
});
