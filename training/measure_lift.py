"""Portance moyenne par cycle, corps fixé, comparée au poids. Écrit docs/lift_sweep.{csv,png}.

Usage : uv run measure_lift.py
"""

import csv
import itertools
import math
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import mujoco
import numpy as np

from gait import MODEL_PATH, start, wing_targets

DOCS = Path(__file__).parents[1] / "docs"
FREQUENCIES = range(4, 15)  # Hz
AMPLITUDES = range(15, 36, 5)  # deg
ANGLES = range(20, 71, 10)  # deg
SETTLE_CYCLES = 5
MEASURE_CYCLES = 10


def measure(model: mujoco.MjModel, frequency: float, amplitude_deg: float, angle_deg: float,
            free: bool = False) -> dict:
    """`free` : corps libre de reculer et de basculer, altitude maintenue pour mesurer la portance en stationnaire."""
    gait = frequency, math.radians(amplitude_deg), math.radians(angle_deg)
    data = start(model, *gait)
    data.eq_active[0] = not free
    dt = model.opt.timestep
    settle = round(SETTLE_CYCLES / frequency / dt)
    steps = round(MEASURE_CYCLES / frequency / dt)
    fluid, support = np.zeros((steps, 3)), np.zeros(steps)
    torque, power = np.zeros((steps, model.nu)), np.zeros((steps, model.nu))
    wings = np.zeros((steps, 2))
    drift = 0.0
    for i in range(settle + steps):
        data.ctrl[:] = wing_targets(data.time, *gait)
        if free:
            data.qvel[2] = 0
        mujoco.mj_step(model, data)
        if i < settle:
            continue
        k = i - settle
        # Les 3 premiers ddl du joint libre sont des translations dans le repère monde :
        # qfrc_*[:3] est donc la force totale sur l'engin.
        fluid[k] = data.qfrc_fluid[:3]
        support[k] = data.qfrc_constraint[2]
        # Avec l'intégrateur Euler, actuator_force est le couple réellement appliqué pendant le pas.
        torque[k] = data.actuator_force
        power[k] = torque[k] * (data.actuator_velocity + data.qvel[6:]) / 2
        wings[k] = data.qpos[7:9]
        drift = max(drift, np.abs(data.qpos[:3]).max())
    if data.warning.number.any():
        raise RuntimeError(f"Simulation instable : {frequency} Hz, {amplitude_deg}°, {angle_deg}°")

    weight = float(model.body_mass.sum() * -model.opt.gravity[2])
    lift = fluid[:, 2].mean()
    return {
        "frequency_hz": frequency,
        "amplitude_deg": amplitude_deg,
        "angle_deg": angle_deg,
        "lift_n": lift,
        "weight_n": weight,
        "lift_over_weight": lift / weight,
        # Recoupement indépendant : sur un cycle périodique, portance = poids - force du support.
        "lift_from_support_n": weight - support.mean(),
        "thrust_n": fluid[:, 0].mean(),
        "peak_stroke_torque_nm": np.abs(torque[:, ::2]).max(),
        "peak_pitch_torque_nm": np.abs(torque[:, 1::2]).max(),
        "mean_power_w": power.sum(axis=1).mean(),
        # Somme par moteur : l'un ne peut pas utiliser l'énergie rendue par l'autre.
        "mean_positive_power_w": np.maximum(power, 0).sum(axis=1).mean(),
        "actual_amplitude_deg": math.degrees(np.ptp(wings[:, 0]) / 2),
        "body_drift_m": drift,
    }


def plot(rows: list[dict]) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap, TwoSlopeNorm

    ink, muted = "#191919", "#666666"
    plt.rcParams.update({"font.size": 10, "text.color": ink, "axes.labelcolor": muted,
                         "xtick.color": muted, "ytick.color": muted})
    ratio = np.array([r["lift_over_weight"] for r in rows]).reshape(
        len(FREQUENCIES), len(AMPLITUDES), len(ANGLES))
    cmap = LinearSegmentedColormap.from_list("lift", ["#ec4647", "#efefef", "#257de0"])
    norm = TwoSlopeNorm(1, 0, max(2, ratio.max()))
    fig, axes = plt.subplots(1, len(AMPLITUDES), figsize=(14, 4.2), sharey=True, layout="constrained")
    for j, (ax, amplitude) in enumerate(zip(axes, AMPLITUDES)):
        panel = ratio[:, j, :].T
        mesh = ax.pcolormesh(FREQUENCIES, ANGLES, panel, cmap=cmap, norm=norm, edgecolors="white", linewidth=1)
        if panel.min() < 1 < panel.max():
            ax.contour(FREQUENCIES, ANGLES, panel, levels=[1], colors=ink, linewidths=2)
        a, f = np.unravel_index(panel.argmax(), panel.shape)
        ax.annotate(f"{panel[a, f]:.2f}".replace(".", ","), (FREQUENCIES[f] + 0.4, ANGLES[a]),
                    ha="right", va="center", color=ink, weight="bold", size=10)
        ax.set_title(f"Amplitude ±{amplitude}°", size=11, color=ink)
        ax.set_xticks(FREQUENCIES[::2])
        ax.set_yticks(ANGLES)
        ax.set_xlabel("Fréquence (Hz)")
        ax.spines[:].set_visible(False)
        ax.tick_params(length=0)
    axes[0].set_ylabel("Angle d'aile à mi-course (°)")
    fig.colorbar(mesh, ax=axes, label="Portance moyenne / poids", ticks=[0, 0.5, 1, *range(2, int(norm.vmax) + 1)]
                 ).outline.set_visible(False)
    fig.suptitle("Portance moyenne par cycle, corps fixé. Trait noir : portance = poids. "
                 "Chiffre : maximum du panneau.", size=12, x=0.01, ha="left")
    fig.savefig(DOCS / "lift_sweep.png", dpi=140)


def main() -> None:
    model = mujoco.MjModel.from_xml_path(str(MODEL_PATH))
    gaits = list(itertools.product(FREQUENCIES, AMPLITUDES, ANGLES))
    with ProcessPoolExecutor(8) as pool:
        rows = list(pool.map(measure, itertools.repeat(model), *zip(*gaits), chunksize=8))
    with open(DOCS / "lift_sweep.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows({k: f"{v:.6g}" for k, v in r.items()} for r in rows)
    plot(rows)

    print(f"Poids : {rows[0]['weight_n']:.3f} N. {sum(r['lift_over_weight'] > 1 for r in rows)}/{len(rows)} "
          "réglages portent plus que le poids.")
    print("\nMeilleur angle d'aile par fréquence et amplitude (portance / poids @ angle) :")
    print("  Hz " + "".join(f"{f'±{a}°':>12}" for a in AMPLITUDES))
    for f in FREQUENCIES:
        best = [max((r for r in rows if (r["frequency_hz"], r["amplitude_deg"]) == (f, a)),
                    key=lambda r: r["lift_n"]) for a in AMPLITUDES]
        print(f"{f:>4} " + "".join(f"{b['lift_over_weight']:>7.2f} @{b['angle_deg']}°" for b in best))
    print("\nÉcart max portance directe / support : "
          f"{max(abs(r['lift_n'] - r['lift_from_support_n']) for r in rows):.2e} N ; "
          f"dérive max du corps : {max(r['body_drift_m'] for r in rows):.1e} m")

    print("\nMême battement ±35°, 40°, corps fixé puis libre (recul et tangage, altitude maintenue) :")
    for f in range(8, 13):
        held, free = (measure(model, f, 35, 40, free=x)["lift_over_weight"] for x in (False, True))
        print(f"  {f} Hz : {held:.2f} -> {free:.2f}")

    print("\nSouffle vers le bas, 10 Hz ±35°, portance / poids (voir docs/physics.md) :")
    for angle in (40, 50):
        lifts = []
        for wash in (0, 1, 1.5, 2, 2.5):
            model.opt.wind[2] = -wash
            lifts.append(f"{wash} m/s : {measure(model, 10, 35, angle)['lift_over_weight']:.2f}")
        print(f"  {angle}° : " + ", ".join(lifts))
    model.opt.wind[2] = 0

    best = max(rows, key=lambda r: r["lift_n"])
    gait = best["frequency_hz"], best["amplitude_deg"], best["angle_deg"]
    print(f"\nConvergence en pas de temps au réglage le plus rapide {gait} :")
    for dt in (2.5e-4, 1e-4, 5e-5):
        model.opt.timestep = dt
        r = measure(model, *gait)
        print(f"  dt = {dt * 1000:.2f} ms : portance / poids = {r['lift_over_weight']:.4f}, "
              f"couple max = {r['peak_stroke_torque_nm']:.3f} N·m, puissance = {r['mean_positive_power_w']:.1f} W, "
              f"écart support = {r['lift_n'] - r['lift_from_support_n']:.4f} N")


if __name__ == "__main__":
    main()
