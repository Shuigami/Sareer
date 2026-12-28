# Sareer

An AI that taught itself to fly an ornithopter with eight flapping wings, by trial and error. The physics and the
trained policy both run in your browser, with no server behind them.

**[Fly it: sareer.shuii.net](https://sareer.shuii.net)** (the site is in French)

![The ornithopter hovering above the dunes, with the wind and the six commands of the AI](docs/sareer.jpg)

**Unofficial fan project** inspired by the world of Dune, not affiliated with its rights holders. The shape of the craft
is close to the one in the 2021 film, but it is modelled entirely in code here. No file, image, sound or logo comes from
the films.

## How it works

1. **Physics.** A MuJoCo model of a 300 g craft with a 1 m wingspan. At 10 Hz and ±35°, the average lift is 1.56 times
   the weight, with motors limited in torque.
2. **Training.** PPO, 3 million decisions, about 14 minutes per run on a desktop CPU. The network is small: two layers of
   64 neurons. It never observes the wind, so it has to adapt to it.
3. **Exam.** The passing criterion was set before training: hold the place for 10 s after a disturbed start, 100 times calm
   and 100 times in the wind, with at least 95 successes each.
4. **Browser.** The policy is exported to ONNX and flies in MuJoCo's WebAssembly build. Tests check that Python and the
   browser fly the same way: within a micrometre over 12 s.

## Results

Successful flights out of 100, 95 required:

| Pilot | Calm | Wind up to 1 m/s |
|---|---|---|
| Classic PID controller | 99 | 98 |
| PPO, seed 0 | 99 | 98 |
| PPO, seed 1 | 100 | 96 |
| PPO, seed 2 (on the site) | 100 | 100 |

**The AI ties with the classic controller, it does not beat it.** What matters is that nobody gave it a rule for flying.

Known limits:

- It trained with a steady wind of 1 m/s at most. When a wind rises at once and then reverses, it loses no craft out of 24
  up to 1.5 m/s, 3 at 2 m/s and 15 at 3 m/s.
- The lift of the model is about 20% optimistic, because MuJoCo ignores the air that the wings push down.

Every assumption, measure and tolerance is in [docs/physics.md](docs/physics.md) (in French).

## Run it

You need [uv](https://docs.astral.sh/uv/), Python 3.12, Node 24 and pnpm.

```sh
cd web
pnpm install
pnpm dev            # http://localhost:5173
pnpm test
```

```sh
cd training
uv sync
uv run pytest
uv run exam.py      # both exams, with the classic controller
uv run train.py 0   # trains a policy, about 14 minutes
```

## Layout

- `models/`: the craft and the trained policy, shared by Python and the web
- `training/`: environment, training, exam and classic controller (Gymnasium, Stable-Baselines3)
- `web/`: the site (TypeScript, Three.js, MuJoCo WASM, ONNX Runtime)
- `docs/`: physics and [deployment](docs/deploy.md), in French

## Licence

The code is under the [MIT licence](LICENSE). It gives no right over the world of Dune or its designs.
