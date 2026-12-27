"""Trajectoire de référence rejouée en WASM par web/tests/parity.test.ts.

Usage : uv run make_reference.py   (à relancer après tout changement du modèle ou du battement)
"""

import json
import math

import mujoco

from gait import MODEL_PATH, start, wing_targets

GAIT_PATH = MODEL_PATH.with_name("gait.json")
REFERENCE_PATH = MODEL_PATH.with_name("reference_trajectory.json")
PUSH = [0.1, 0.2, 0.3]  # rad/s, rotation initiale du cas libre : sans elle, la symétrie garde le corps droit
STEPS = 2000  # 0,5 s, soit 5 battements
SAMPLE_EVERY = 20


def compute() -> dict:
    model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))
    config = json.loads(GAIT_PATH.read_text())
    gait = config["frequency_hz"], math.radians(config["amplitude_deg"]), math.radians(config["angle_deg"])
    targets = [wing_targets(i * model.opt.timestep, *gait) for i in range(STEPS)]
    reference = {"mujoco_version": mujoco.mj_versionString(), "gait": config,
                 "sample_every": SAMPLE_EVERY, "push": PUSH, "targets": targets}
    for case, held in ("fixed", 1), ("free", 0):
        data = start(model, *gait)
        data.eq_active[0] = held
        if not held:
            data.qvel[3:6] = PUSH
        samples = []
        for i, target in enumerate(targets):
            data.ctrl[:] = target
            mujoco.mj_step(model, data)
            if (i + 1) % SAMPLE_EVERY == 0:
                samples.append({"qpos": data.qpos.tolist(), "qvel": data.qvel.tolist(),
                                "lift": float(data.qfrc_fluid[2])})
        reference[case] = samples
    return reference


if __name__ == "__main__":
    REFERENCE_PATH.write_text(json.dumps(compute()), encoding="utf-8", newline="\n")
