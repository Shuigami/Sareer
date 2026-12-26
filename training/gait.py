"""Battement codé à la main. Même formule que web/src/gait.ts (parité testée)."""

import math
from pathlib import Path

import mujoco

MODEL_PATH = Path(__file__).parents[1] / "models" / "ornithopter.xml"
FLIP_SHARPNESS = 2.0  # raideur du retournement de l'aile, voir docs/physics.md


def wing_targets(t: float, frequency: float, amplitude: float, angle: float) -> tuple[float, float]:
    """Cibles (battement, rotation) en rad. `angle` : angle corde/horizontale à mi-course."""
    phase = 2 * math.pi * frequency * t
    stroke = amplitude * math.sin(phase)
    flip = math.tanh(FLIP_SHARPNESS * math.cos(phase)) / math.tanh(FLIP_SHARPNESS)
    pitch = math.pi / 2 - (math.pi / 2 - angle) * flip
    return stroke, pitch


def start(model: mujoco.MjModel, frequency: float, amplitude: float, angle: float) -> mujoco.MjData:
    """État initial : ailes au repos sur la première cible."""
    data = mujoco.MjData(model)
    data.qpos[7:] = wing_targets(0.0, frequency, amplitude, angle) * 4
    return data
