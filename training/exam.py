"""Examen du vol stationnaire : les 100 vols fixes de hover.py, jugés par son critère.

Usage : uv run exam.py   (contrôleur classique)
"""

from collections import Counter
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from itertools import repeat

import numpy as np

import hover
from hover_env import HoverEnv
from pid import Pid


def fly(make_pilot: Callable, flight: int) -> dict:
    """`make_pilot()` rend un pilote neuf : une fonction observation -> action."""
    env, pilot = HoverEnv(), make_pilot()
    observation, _ = env.reset(options={"exam": flight})
    done = False
    while not done:
        observation, _, terminated, truncated, info = env.step(pilot(observation))
        done = terminated or truncated
    log = np.array(env.log)
    held = log[log[:, 0] >= hover.RECOVERY]
    if not len(held):  # perdu pendant le rattrapage
        return {"failures": info["failures"], "distance": np.nan, "speed": np.nan, "power": np.nan}
    return {
        "failures": info["failures"],
        "distance": np.linalg.norm(held[:, 1:4], axis=1).max(),
        "speed": np.linalg.norm(held[:, 8:11], axis=1).max(),
        "power": held[:, 14].mean(),
    }


def run(make_pilot: Callable) -> list[dict]:
    with ProcessPoolExecutor(8) as pool:
        return list(pool.map(fly, repeat(make_pilot), range(hover.EXAM_FLIGHTS), chunksize=4))


def report(flights: list[dict]) -> None:
    successes = sum(not f["failures"] for f in flights)
    verdict = "REÇU" if successes >= hover.REQUIRED_SUCCESSES else "RECALÉ"
    print(f"{verdict} : {successes}/{len(flights)} vols réussis, {hover.REQUIRED_SUCCESSES} exigés.")
    print("Raisons d'échec :", dict(Counter(reason for f in flights for reason in f["failures"])) or "aucune")
    for key, label, limit in (("distance", "Distance max (m)", hover.MAX_DISTANCE),
                              ("speed", "Vitesse max (m/s)", hover.MAX_SPEED),
                              ("power", "Puissance moyenne (W)", hover.MAX_POWER)):
        values = [f[key] for f in flights]
        print(f"{label} : médiane {np.nanmedian(values):.2f}, pire vol {np.nanmax(values):.2f}, limite {limit}")


if __name__ == "__main__":
    report(run(Pid))
