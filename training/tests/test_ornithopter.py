import json

import mujoco
import numpy as np
import pytest

from gait import MODEL_PATH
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


def test_reference_is_up_to_date():
    stored, fresh = json.loads(REFERENCE_PATH.read_text()), compute()
    assert stored["mujoco_version"] == fresh["mujoco_version"]
    assert stored["gait"] == fresh["gait"]
    np.testing.assert_allclose(stored["targets"], fresh["targets"], atol=1e-12)
    for case in "fixed", "free":
        for a, b in zip(stored[case], fresh[case], strict=True):
            np.testing.assert_allclose(a["qpos"], b["qpos"], rtol=0, atol=1e-10)
