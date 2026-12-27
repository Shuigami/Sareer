import { expect, test, vi } from 'vitest';
import { adaptQuality } from '../src/quality';

test('la définition baisse quand ça rame et revient quand c\'est fluide', () => {
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
  let ratio = 2;
  const lights: boolean[] = [];
  const watch = adaptQuality({ getPixelRatio: () => ratio, setPixelRatio: (value) => (ratio = value) }, (light) => lights.push(light));
  let now = 1;
  const run = (ms: number, frames: number) => { for (let i = 0; i < frames; i++) watch((now += ms)); };
  run(16, 100);
  expect(ratio).toBe(2);
  run(300, 30);
  expect(ratio).toBeCloseTo(0.6);
  run(30, 200); // ni lent ni fluide : rien ne bouge
  expect(ratio).toBeCloseTo(0.6);
  run(16, 100);
  expect(ratio).toBe(2);
  run(300, 30);
  run(16, 100); // 1,6 s : la deuxième remontée en demande 2
  expect(ratio).toBeCloseTo(0.6);
  run(16, 50);
  expect(ratio).toBe(2);
  expect(lights).toEqual([true, false, true, false]);
  vi.unstubAllGlobals();
});
