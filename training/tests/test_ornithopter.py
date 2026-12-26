import json
import math

import mujoco
import numpy as np
import pytest

from gait import MODEL_PATH, start, wing_targets
from make_reference import REFERENCE_PATH, compute
from measure_lift import measure


@pytest.fixture
def model():
    return mujoco.MjModel.from_xml_path(str(MODEL_PATH))


def test_lift_exceeds_weight_and_matches_support_force(model):
    r = measure(model, 12, 60, 40)
    assert r["weight_n"] == pytest.approx(0.3 * 9.81)
    assert r["lift_over_weight"] > 1.3
    assert r["lift_n"] == pytest.approx(r["lift_from_support_n"], rel=0.01)


def test_vertical_wing_has_no_mean_lift(model):
    # Corde verticale : le battement est symétrique, la portance moyenne doit s'annuler.
    assert abs(measure(model, 12, 60, 90)["lift_over_weight"]) < 0.01


def test_no_air_no_lift(model):
    model.opt.density = model.opt.viscosity = 0
    assert measure(model, 12, 60, 40)["lift_n"] == 0


def test_free_body_keeps_the_lift(model):
    # Paires d'ailes en miroir : le corps ne recule ni ne bascule, la portance ne baisse pas.
    held, free = (measure(model, 12, 60, 40, free=x)["lift_over_weight"] for x in (False, True))
    assert free == pytest.approx(held, rel=0.01)


@pytest.mark.parametrize("amplitude", [60, 70])
def test_wings_never_touch(model, amplitude):
    gait = 12, math.radians(amplitude), math.radians(40)
    data = start(model, *gait)
    names = "front_left", "front_right", "rear_left", "rear_right"
    front_left, front_right, rear_left, rear_right = (model.geom(n).id for n in names)
    pairs = (front_left, rear_left), (front_left, front_right), (rear_left, rear_right)
    gap = math.inf
    for _ in range(round(2 / 12 / model.opt.timestep)):
        data.ctrl[:] = wing_targets(data.time, *gait)
        mujoco.mj_step(model, data)
        gap = min(gap, *(mujoco.mj_geomDistance(model, data, a, b, 1, np.zeros(6)) for a, b in pairs))
    assert gap > 0.01


def test_reference_is_up_to_date():
    stored, fresh = json.loads(REFERENCE_PATH.read_text()), compute()
    assert stored["mujoco_version"] == fresh["mujoco_version"]
    assert stored["gait"] == fresh["gait"]
    np.testing.assert_allclose(stored["targets"], fresh["targets"], atol=1e-12)
    for case in "fixed", "free":
        for a, b in zip(stored[case], fresh[case], strict=True):
            np.testing.assert_allclose(a["qpos"], b["qpos"], rtol=0, atol=1e-10)
