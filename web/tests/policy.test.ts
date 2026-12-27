import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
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
