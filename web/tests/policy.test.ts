import { readFileSync } from 'node:fs';
import loadMujoco from '@mujoco/mujoco';
import { expect, test } from 'vitest';
import { describeLean } from '../src/commands';
import { Flight, LIMITS } from '../src/flight';
import { loadPolicy } from '../src/policy';

const models = new URL('../../models/', import.meta.url);
const reference = JSON.parse(readFileSync(new URL('reference_policy.json', models), 'utf8'));

test('la politique ONNX donne les mêmes actions que Python', async () => {
  const policy = await loadPolicy(readFileSync(new URL('hover_policy.onnx', models)), undefined);
  let worst = 0;
  for (const [i, observation] of reference.observations.entries()) {
    const action = await policy(Float32Array.from(observation));
    expect(action).toHaveLength(6);
    reference.actions[i].forEach((x: number, j: number) => { worst = Math.max(worst, Math.abs(x - action[j])); });
  }
  console.log(`politique : écart max ${worst.toExponential(1)}`);
  expect(worst).toBeLessThan(1e-5); // tolérance justifiée dans docs/physics.md
});

test('les limites sont celles de hover.py', () => {
  for (const [name, value] of Object.entries(LIMITS)) expect(value).toBeCloseTo(reference.limits[name], 12);
  expect(Object.keys(LIMITS)).toHaveLength(Object.keys(reference.limits).length);
});

test('un vol piloté de 12 s suit celui de Python', async () => {
  const mujoco = await loadMujoco();
  const model = mujoco.MjModel.from_xml_string(readFileSync(new URL('ornithopter.xml', models), 'utf8'));
  const policy = await loadPolicy(readFileSync(new URL('hover_policy.onnx', models)), undefined);
  const { start, rows, failures } = reference.flight;
  const flight = new Flight(mujoco, model, policy, start);
  let worst = 0;
  for (const row of rows) {
    for (let i = 0; i < 80; i++) await flight.step();
    row.qpos.forEach((x: number, i: number) => { worst = Math.max(worst, Math.abs(x - flight.data.qpos[i])); });
  }
  console.log(`vol piloté : écart max ${worst.toExponential(1)}`);
  expect(failures).toEqual([]);
  expect(flight.lost).toBe(false);
  expect(flight.lastMiss).toBeLessThan(LIMITS.RECOVERY);
  expect(worst).toBeLessThan(1e-6); // tolérance justifiée dans docs/physics.md
}, 60_000);

test('face au vent, l\'engin penche du côté d\'où il vient', async () => {
  const mujoco = await loadMujoco();
  const model = mujoco.MjModel.from_xml_string(readFileSync(new URL('ornithopter.xml', models), 'utf8'));
  const policy = await loadPolicy(readFileSync(new URL('hover_policy.onnx', models)), undefined);
  const start = { qpos: [0, 0, 0, 1, 0, 0, 0], qvel: [0, 0, 0, 0, 0, 0] };
  // L'engin vise +x, sa gauche est +y : un vent vers +y vient de la droite.
  for (const [wind, side] of [[[0, 1, 0], 'droite'], [[0, -1, 0], 'gauche'], [[-1, 0, 0], 'avant'], [[1, 0, 0], 'arrière']] as const) {
    const flight = new Flight(mujoco, model, policy, { ...start, wind: [...wind] });
    for (let i = 0; i < 16_000; i++) await flight.step();
    expect(describeLean(flight.recent)).toMatch(new RegExp(`^([4-9]|1[0-2])° ${side}$`));
    flight.data.delete();
  }
}, 60_000);

test('les étapes de l\'apprentissage volent de mieux en mieux', async () => {
  const mujoco = await loadMujoco();
  const model = mujoco.MjModel.from_xml_string(readFileSync(new URL('ornithopter.xml', models), 'utf8'));
  const { stages } = JSON.parse(readFileSync(new URL('stages/stages.json', models), 'utf8'));
  const lost: boolean[] = [];
  for (const { steps } of stages.slice(0, -1)) { // la dernière est hover_policy.onnx, testée plus haut
    const policy = await loadPolicy(readFileSync(new URL(`stages/${steps}.onnx`, models)), undefined);
    const flight = new Flight(mujoco, model, policy, reference.flight.start);
    for (let i = 0; i < 24_000 && !flight.lost; i++) await flight.step(); // 6 s
    lost.push(flight.lost);
    flight.data.delete();
  }
  expect(lost[0]).toBe(true);
  expect(lost.at(-1)).toBe(false);
}, 60_000);
