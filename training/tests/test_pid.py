import numpy as np

import exam
from pid import Pid


def test_pid_passes_an_exam_flight():
    result = exam.fly(Pid, "calme", 0)
    assert result["failures"] == []
    assert result["distance"] < 0.25


def test_constant_gait_is_rejected():
    assert exam.fly(lambda: lambda observation: np.zeros(6), "calme", 0)["failures"]
