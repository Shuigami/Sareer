"""Exporte des étapes de l'apprentissage vers models/stages/, pour montrer sur la page une IA débutante.

Usage : uv run export_stages.py runs/seed2   (après `uv run train.py 2`, puis `export_onnx.py` pour l'IA finale)
Chaque étape vole FLIGHTS fois avec vent, sur des départs hors examen : les chiffres affichés sur le site viennent de là.
"""

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from itertools import repeat
from pathlib import Path

import numpy as np

from export_onnx import POLICY_PATH, export
from hover_env import HoverEnv
from train import PpoPilot

OUTPUT = POLICY_PATH.with_name("stages")
STAGES = [0, 81920, 122880, 286720]  # décisions, multiples de 20480 ; l'IA finale s'y ajoute
FLIGHTS = 100
FIRST_SEED = 1000
SAND = -0.47  # m, hauteur du corps quand il touche le sable de la page (CRASH dans main.ts) ; absent de la physique


def fly(path: Path, seed: int) -> tuple[float, bool]:
    """Durée du vol (s) jusqu'à la perte de l'engin ou au sable, et vol réussi selon hover.py."""
    env, pilot = HoverEnv(side_wind=1.0), PpoPilot(path)
    observation, _ = env.reset(seed=seed)
    done = False
    while not done:
        observation, _, terminated, truncated, info = env.step(pilot(observation))
        done = terminated or truncated
    log = np.array(env.log)
    crashed = log[log[:, 3] < SAND, 0]
    return crashed[0] if len(crashed) else env.data.time, not info["failures"]


def measure(path: Path, pool: ProcessPoolExecutor) -> dict:
    times, successes = zip(*pool.map(fly, repeat(path), range(FIRST_SEED, FIRST_SEED + FLIGHTS), chunksize=5))
    return {"kept": sum(bool(time > 11.99) for time in times), "median": round(float(np.median(times)), 1), "passed": sum(successes)}


if __name__ == "__main__":
    run = Path(sys.argv[1])
    OUTPUT.mkdir(exist_ok=True)
    total = json.loads(Path(__file__).with_name("ppo.json").read_text())["total_steps"]
    paths = {steps: run / "stages" / f"{steps}.zip" for steps in STAGES} | {total: run / "policy.zip"}
    stages = []
    with ProcessPoolExecutor(8) as pool:
        for steps, path in paths.items():
            if steps != total:
                export(PpoPilot(path), OUTPUT / f"{steps}.onnx")
            stages.append({"steps": steps, **measure(path, pool)})
            print(stages[-1])
    content = {"flights": FLIGHTS, "stages": stages}
    (OUTPUT / "stages.json").write_text(json.dumps(content, indent=1) + "\n", encoding="utf-8", newline="\n")
