import { readFileSync } from 'node:fs';
import loadMujoco from '@mujoco/mujoco';
import { expect, test } from 'vitest';
import { gaitFromConfig, wingTargets } from '../src/gait';

const models = new URL('../../models/', import.meta.url);
const reference = JSON.parse(readFileSync(new URL('reference_trajectory.json', models), 'utf8'));
const mujoco = await loadMujoco();
const model = mujoco.MjModel.from_xml_string(readFileSync(new URL('ornithopter.xml', models), 'utf8'));

const maxError = (a: ArrayLike<number>, b: number[]) => Math.max(...b.map((x, i) => Math.abs(x - a[i])));

test('même version de MuJoCo des deux côtés', () => {
  expect(mujoco.mj_versionString()).toBe(reference.mujoco_version);
});

test('le battement TypeScript est celui de Python', () => {
  const gait = gaitFromConfig(reference.gait);
  reference.targets.forEach((target: number[], i: number) => {
    expect(maxError(wingTargets(i * model.opt.timestep, gait), target)).toBeLessThan(1e-12);
  });
});

test.each(['fixed', 'free'])('trajectoire WASM = trajectoire Python (%s)', (name) => {
  const data = new mujoco.MjData(model);
  data.eq_active[0] = name === 'fixed' ? 1 : 0;
  const spread = (wing: number[]) => [...wing, ...wing, ...wing, ...wing];
  data.qpos.set(spread(reference.targets[0]), 7);
  let [qpos, qvel, lift] = [0, 0, 0];
  reference.targets.forEach((target: number[], i: number) => {
    data.ctrl.set(spread(target));
    mujoco.mj_step(model, data);
    if ((i + 1) % reference.sample_every) return;
    const sample = reference[name][(i + 1) / reference.sample_every - 1];
    qpos = Math.max(qpos, maxError(data.qpos, sample.qpos));
    qvel = Math.max(qvel, maxError(data.qvel, sample.qvel));
    lift = Math.max(lift, Math.abs(data.qfrc_fluid[2] - sample.lift));
  });
  console.log(`${name} : écart max qpos ${qpos.toExponential(1)}, qvel ${qvel.toExponential(1)}, portance ${lift.toExponential(1)} N`);
  data.delete();
  // Tolérances justifiées dans docs/physics.md.
  expect(qpos).toBeLessThan(1e-10);
  expect(qvel).toBeLessThan(1e-8);
  expect(lift).toBeLessThan(1e-8);
});
