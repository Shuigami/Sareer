"""Critère de réussite du vol stationnaire. Fixé avant l'entraînement, justifié dans docs/physics.md.

Cible : le point (0, 0, 0), cap vers +x. Un vol dure RECOVERY + HOLD ; seule la tenue est jugée.
"""

import math

import mujoco
import numpy as np

RECOVERY = 2.0  # s, pour rattraper l'état initial
HOLD = 10.0  # s

MAX_DISTANCE = 0.25  # m
MAX_SPEED = 0.5  # m/s
MAX_TILT = math.radians(15)
MAX_HEADING = math.radians(30)
MAX_POWER = 75.0  # W, puissance mécanique positive moyenne

START_POSITION = 0.1  # m, par axe
START_VELOCITY = 0.3  # m/s, par axe
START_TILT = math.radians(10)
START_SPIN = 1.0  # rad/s, par axe
MAX_DOWNWASH = 2.0  # m/s, vent vertical vers le bas, constant pendant un vol

MAX_SIDE_WIND = 1.0  # m/s, vent horizontal de l'examen « vent », constant pendant un vol

# Nom de l'examen : (graine, vent horizontal max). Graines réservées : ne jamais entraîner avec.
EXAMS = {"calme": (2026, 0.0), "vent": (2027, MAX_SIDE_WIND)}
EXAM_FLIGHTS = 100
REQUIRED_SUCCESSES = 95


def randomize(model: mujoco.MjModel, data: mujoco.MjData, rng: np.random.Generator, side_wind: float = 0.0) -> None:
    """Tire l'état initial du corps et le vent. Libère le corps ; ne touche pas aux ailes."""
    data.eq_active[0] = 0
    data.qpos[:3] = rng.uniform(-START_POSITION, START_POSITION, 3)
    direction, tilt = rng.uniform(0, 2 * math.pi), rng.uniform(0, START_TILT)
    axis = np.array([math.cos(direction), math.sin(direction), 0])
    mujoco.mju_axisAngle2Quat(data.qpos[3:7], axis, tilt)
    data.qvel[:3] = rng.uniform(-START_VELOCITY, START_VELOCITY, 3)
    data.qvel[3:6] = rng.uniform(-START_SPIN, START_SPIN, 3)
    model.opt.wind[:] = 0, 0, -rng.uniform(0, MAX_DOWNWASH)
    if side_wind:
        speed, toward = rng.uniform(0, side_wind), rng.uniform(0, 2 * math.pi)
        model.opt.wind[:2] = speed * math.cos(toward), speed * math.sin(toward)


def exam_rngs(exam: str = "calme") -> list[np.random.Generator]:
    """Un générateur par vol : les 100 vols sont toujours les mêmes, dans n'importe quel ordre."""
    return [np.random.default_rng([EXAMS[exam][0], i]) for i in range(EXAM_FLIGHTS)]


def failures(time: np.ndarray, qpos: np.ndarray, qvel: np.ndarray, power: np.ndarray) -> list[str]:
    """Raisons de l'échec, vide si le vol est réussi. Une ligne par échantillon ; `power` : W, somme par moteur."""
    if not all(np.isfinite(a).all() for a in (time, qpos, qvel, power)):
        return ["simulation instable"]
    if time[-1] < RECOVERY + HOLD - 1e-6:
        return ["vol interrompu"]
    hold = time >= RECOVERY
    w, x, y, z = qpos[hold, 3:7].T
    tilt = np.arccos(np.clip(1 - 2 * (x * x + y * y), -1, 1))
    heading = np.arctan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
    checks = {
        "position": np.linalg.norm(qpos[hold, :3], axis=1).max() <= MAX_DISTANCE,
        "vitesse": np.linalg.norm(qvel[hold, :3], axis=1).max() <= MAX_SPEED,
        "inclinaison": tilt.max() <= MAX_TILT,
        "cap": np.abs(heading).max() <= MAX_HEADING,
        "puissance": power[hold].mean() <= MAX_POWER,
    }
    return [name for name, ok in checks.items() if not ok]
