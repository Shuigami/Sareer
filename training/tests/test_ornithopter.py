import itertools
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
    r = measure(model, 10, 35, 40)
    assert r["weight_n"] == pytest.approx(0.3 * 9.81)
    assert r["lift_over_weight"] > 1.2
    assert r["lift_n"] == pytest.approx(r["lift_from_support_n"], rel=0.01)


def test_motors_stay_within_limits(model):
    # Budget de docs/physics.md : 75 W. Le MJCF borne le couple, pas la puissance.
    r = measure(model, 10, 35, 40)
    assert r["peak_stroke_torque_nm"] <= 0.5 and r["peak_pitch_torque_nm"] <= 0.1
    assert r["mean_positive_power_w"] < 75


def test_still_lifts_in_its_own_downwash(model):
    # 1,6 m/s : souffle estimé en vol stationnaire, voir docs/physics.md.
    model.opt.wind[2] = -1.6
    assert 1 < measure(model, 10, 35, 40)["lift_over_weight"] < 1.2


def test_spin_drag_uses_the_chord_not_the_span(model):
    # Une aile en un seul bloc donne 0,51 N·m à cette vitesse, voir docs/physics.md.
    data = mujoco.MjData(model)
    dof = model.joint("wing1_left_pitch").dofadr[0]
    data.qvel[dof] = 113
    mujoco.mj_forward(model, data)
    assert abs(data.qfrc_fluid[dof]) < 0.03


def test_vertical_wing_has_no_mean_lift(model):
    # Corde verticale : le battement est symétrique, la portance moyenne doit s'annuler.
    assert abs(measure(model, 10, 35, 90)["lift_over_weight"]) < 0.01


def test_no_air_no_lift(model):
    model.opt.density = model.opt.viscosity = 0
    assert measure(model, 10, 35, 40)["lift_n"] == 0


def test_free_body_keeps_the_lift(model):
    # Groupes d'ailes en miroir : le corps ne recule ni ne bascule, la portance ne baisse pas.
    held, free = (measure(model, 10, 35, 40, free=x)["lift_over_weight"] for x in (False, True))
    assert free == pytest.approx(held, rel=0.01)


@pytest.mark.parametrize("amplitude", [15, 35])
def test_wings_never_touch(model, amplitude):
    gait = 10, math.radians(amplitude), math.radians(40)
    data = start(model, *gait)
    pairs = [(a, b) for a, b in itertools.combinations(range(1, model.ngeom), 2) if model.geom_bodyid[a] != model.geom_bodyid[b]]
    gap = math.inf
    for _ in range(round(2 / 10 / model.opt.timestep)):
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
