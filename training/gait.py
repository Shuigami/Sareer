"""Battement codé à la main. Même formule que web/src/gait.ts (parité testée)."""

import math
from pathlib import Path

import mujoco

MODEL_PATH = Path(__file__).parents[1] / "models" / "ornithopter.xml"
FLIP_SHARPNESS = 2.0  # raideur du retournement de l'aile, voir docs/physics.md
# Centre du battement des ailes 1 (avant, extérieure) et 2 (avant, intérieure) : elles se déploient en éventail.
STROKE_CENTERS = math.radians(50), math.radians(33)


def wing_targets(t: float, frequency: float, amplitude: float, angle: float) -> list[float]:
    """Les 16 cibles en rad, dans l'ordre des actionneurs. `angle` : angle corde/horizontale à mi-course.

    Le groupe arrière est le miroir du groupe avant : leurs forces horizontales s'annulent.
    """
    phase = 2 * math.pi * frequency * t
    swing = amplitude * math.sin(phase)
    outer, inner = (center + swing for center in STROKE_CENTERS)
    flip = math.tanh(FLIP_SHARPNESS * math.cos(phase)) / math.tanh(FLIP_SHARPNESS)
    pitch = math.pi / 2 - (math.pi / 2 - angle) * flip
    front, rear = pitch, math.pi - pitch
    return [outer, front] * 2 + [inner, front] * 2 + [-inner, rear] * 2 + [-outer, rear] * 2


def start(model: mujoco.MjModel, frequency: float, amplitude: float, angle: float) -> mujoco.MjData:
    """État initial : ailes au repos sur la première cible."""
    data = mujoco.MjData(model)
    data.qpos[7:] = wing_targets(0.0, frequency, amplitude, angle)
    return data
