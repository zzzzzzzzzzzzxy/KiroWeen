from __future__ import annotations

import argparse
import contextlib
import json
import math
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tests.e2e.actions import (
        RAD_PER_FRAME,
        FastPointer,
        PointerDriver,
        fast_advance,
        fast_march_into_range,
        fast_scrub_to_T,
    )
    from tests.e2e.assertions import assert_layout_clean
    from tests.e2e.harness import REPO_ROOT, TestSession, get_harness
else:
    from .actions import (
        RAD_PER_FRAME,
        FastPointer,
        PointerDriver,
        fast_advance,
        fast_march_into_range,
        fast_scrub_to_T,
    )
    from .assertions import assert_layout_clean
    from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
SHOT_QUERY = "?debug=1&hud=0"

_started = time.monotonic()
_timed_out = False


class StepTimeout(Exception):
    pass


def _on_alarm(signum: int, frame: Any) -> None:
    global _timed_out
    _timed_out = True
    raise StepTimeout("step exceeded 60s limit")


def _remaining_total_s() -> float:
    return TOTAL_LIMIT_S - (time.monotonic() - _started)


@contextlib.contextmanager
def step(name: str) -> Iterator[None]:
    rem = _remaining_total_s()
    if rem <= 0:
        raise StepTimeout(f"overall 300s limit exceeded before step '{name}'")
    budget = max(1, min(STEP_LIMIT_S, int(math.ceil(rem))))
    signal.signal(signal.SIGALRM, _on_alarm)
    signal.alarm(budget)
    t0 = time.monotonic()
    try:
        yield
    except StepTimeout as exc:
        raise StepTimeout(f"step '{name}' exceeded {budget}s") from exc
    finally:
        signal.alarm(0)
        print(f"step '{name}' {time.monotonic() - t0:.1f}s", flush=True)


def _safe_close_session(session: TestSession | None) -> None:
    if session is None or _timed_out:
        return
    session.close()


def verify_desktop_wheel(harness: BrowserHarness, outdir: Path) -> dict[str, Any]:
    session: TestSession | None = None
    try:
        with step("desktop:wheel: setup and slow wiggle in red sector"):
            session = harness.open_session(
                viewport="desktop",
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            fast_advance(session, 160)
            fast_march_into_range(session, margin=10.0, max_turns=4)
            snap0 = session.snapshot()
            cx = float(snap0["disc"]["cx"])
            cy = float(snap0["disc"]["cy"])
            session.page.mouse.move(cx, cy)
            for _ in range(32):
                cur_t = float(session.snapshot()["T"]) % 12.0
                df = ((6.82 - cur_t + 6.0) % 12.0) - 6.0
                if abs(df) <= 0.18:
                    break
                px = max(-240.0, min(240.0, df * RAD_PER_FRAME * 460.0))
                session.page.mouse.wheel(0.0, px)
                session.step(24)

            snap_w0 = session.snapshot()
            hp_before = int(snap_w0["enemy"]["hp"])
            wiggle_ts = [float(snap_w0["T"]) % 12.0]
            for idx in range(8):
                dy = 90.0 if idx % 2 == 0 else -90.0
                session.page.mouse.wheel(0.0, dy)
                session.step(32)
                cur = session.snapshot()
                t_mod = float(cur["T"]) % 12.0
                wiggle_ts.append(t_mod)
                if cur["grabSource"] != "wheel":
                    raise AssertionError(f"Expected grabSource='wheel' during wiggle, got {cur['grabSource']}")
                if not (6.5 <= t_mod < 8.9):
                    raise AssertionError(f"Wheel wiggle left red/attack zone: T={t_mod} history={wiggle_ts}")
            hp_after = int(session.snapshot()["enemy"]["hp"])
            if hp_after >= hp_before:
                raise AssertionError(f"Expected wheel wiggle saw damage, hp stayed {hp_before}->{hp_after} ts={wiggle_ts}")

            session.step(180)
            released = session.snapshot()
            if released["grabbing"] or released["grabSource"] != "none":
                raise AssertionError(f"Wheel grab did not release after idle: {released['grabSource']}")

        with step("desktop:wheel: runaway speed cap"):
            now_ts = int(session.page.evaluate("() => Date.now()"))
            session.page.clock.pause_at(now_ts + 50)
            fast_advance(session, 180)
            step_deltas: list[float] = []
            prev_theta = float(session.snapshot()["theta"])
            for _ in range(6):
                session.page.mouse.wheel(0.0, 600.0)
                fast_advance(session, 16)
                now_theta = float(session.snapshot()["theta"])
                step_deltas.append(now_theta - prev_theta)
                prev_theta = now_theta
            max_step_rad = max(step_deltas)
            if max_step_rad > 0.33:
                raise AssertionError(f"Wheel runaway exceeded max speed cap (20*0.016=0.32 rad): {step_deltas}")

            fast_advance(session, 180)

        with step("desktop:wheel: inertia tail suppression and release"):
            fast_advance(session, 180)
            for dy in (80.0, 120.0, 70.0, 30.0, 12.0):
                session.page.mouse.wheel(0.0, dy)
                fast_advance(session, 16)
            snap_before_tail = session.snapshot()
            if snap_before_tail["grabSource"] != "wheel":
                raise AssertionError(f"Expected grabSource='wheel' before tail, got {snap_before_tail['grabSource']}")
            theta_before_tail = float(snap_before_tail["theta"])
            for dy in (5.0, 4.0, 3.0):
                session.page.mouse.wheel(0.0, dy)
                fast_advance(session, 16)
            snap_after_tail = session.snapshot()
            if snap_after_tail["grabSource"] != "wheel":
                raise AssertionError(f"Wheel released prematurely during tail check: {snap_after_tail['grabSource']}")
            theta_after_tail = float(snap_after_tail["theta"])
            tail_delta = abs(theta_after_tail - theta_before_tail)
            if tail_delta > 1e-5:
                raise AssertionError(f"Mac wheel inertia tail leaked rotation: {tail_delta} rad")

            fast_advance(session, 180)
            end_snap = session.snapshot()
            if end_snap["grabbing"] or end_snap["grabSource"] != "none":
                raise AssertionError(f"Expected wheel release after inertia tail idle, got {end_snap['grabSource']}")
            assert_layout_clean(session, end_snap)
            shot_path = outdir / "desktop-gameplay.png"
            session.page.screenshot(path=str(shot_path))

        session.verify_clean()
        return {
            "wiggleSpanFrames": round(max(wiggle_ts) - min(wiggle_ts), 4),
            "wiggleHpDrop": hp_before - hp_after,
            "wheelCapMaxStepRad": round(max_step_rad, 4),
            "wheelInertiaTailDeltaRad": round(tail_delta, 6),
            "releasedAfterIdle": not end_snap["grabbing"] and end_snap["grabSource"] == "none",
            "screenshot": shot_path.name,
        }
    finally:
        _safe_close_session(session)


def verify_mobile_touch(harness: BrowserHarness, outdir: Path) -> dict[str, Any]:
    session: TestSession | None = None
    try:
        with step("mobile:touch: fine linearity vs sustained sweep boost"):
            session = harness.open_session(
                viewport="mobile",
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            fast_advance(session, 160)

            snap0 = session.snapshot()
            cx = float(snap0["disc"]["cx"])
            cy = float(snap0["disc"]["cy"])
            r = float(snap0["disc"]["R"])
            w = float(snap0["viewport"]["w"])

            now_ts = int(session.page.evaluate("() => Date.now()"))
            session.page.clock.pause_at(now_ts + 50)

            drv = PointerDriver(session)
            drv.down(cx, cy)
            fast_advance(session, 16)
            theta0 = float(session.snapshot()["theta"])
            fine_dx = 25.0
            drv.move(cx + fine_dx, cy)
            fast_advance(session, 32)
            theta1 = float(session.snapshot()["theta"])
            drv.up()
            fast_advance(session, 40)

            base_fine_rad = fine_dx / (0.45 * r)
            actual_fine_rad = theta1 - theta0
            fine_ratio = actual_fine_rad / base_fine_rad
            if not (0.90 <= fine_ratio <= 1.12):
                raise AssertionError(
                    f"Mobile fine touch ratio out of [0.90, 1.12]: ratio={fine_ratio:.4f} actual={actual_fine_rad:.4f} base={base_fine_rad:.4f}"
                )

            fast_advance(session, 140)
            start_x = 24.0
            n_steps = 14
            step_dx = min(22.0, (w - 48.0) / float(n_steps))
            drv.down(start_x, cy)
            fast_advance(session, 16)
            theta_sweep0 = float(session.snapshot()["theta"])
            x_cur = start_x
            for _ in range(n_steps):
                x_cur += step_dx
                drv.move(x_cur, cy)
                fast_advance(session, 16)
            theta_sweep1 = float(session.snapshot()["theta"])
            drv.up()
            fast_advance(session, 32)

            base_sweep_rad = (n_steps * step_dx) / (0.45 * r)
            actual_sweep_rad = theta_sweep1 - theta_sweep0
            sweep_ratio = actual_sweep_rad / base_sweep_rad
            if not (1.65 <= sweep_ratio <= 2.40):
                raise AssertionError(
                    f"Mobile sweep boost ratio out of [1.65, 2.40]: ratio={sweep_ratio:.4f} actual={actual_sweep_rad:.4f} base={base_sweep_rad:.4f} fine={fine_ratio:.4f}"
                )

            end_snap = session.snapshot()
            assert_layout_clean(session, end_snap)
            shot_path = outdir / "mobile-gameplay.png"
            session.page.screenshot(path=str(shot_path))

        session.verify_clean()
        return {
            "discRadiusPx": round(r, 2),
            "fineRatio": round(fine_ratio, 4),
            "sweepRatio": round(sweep_ratio, 4),
            "sweepTotalRevs": round(actual_sweep_rad / (2.0 * math.pi), 3),
            "screenshot": shot_path.name,
        }
    finally:
        _safe_close_session(session)


def verify_difficulty_runtime(harness: BrowserHarness) -> dict[str, Any]:
    session: TestSession | None = None
    try:
        with step("difficulty:runtime: wave 1 stats and burnout duration"):
            session = harness.open_session(
                viewport="desktop",
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            fast_advance(session, 160)
            init_snap = session.snapshot()
            penitent_max_hp = int(init_snap["enemy"]["maxHp"])
            if penitent_max_hp != 260:
                raise AssertionError(f"Expected penitent maxHp=260 after 2C, got {penitent_max_hp}")

            drv = fast_scrub_to_T(session, 7.35, direction="shortest", keep_grabbed=True, step_ms=32)
            for idx in range(20):
                cur = session.snapshot()
                if cur["burnoutActive"]:
                    break
                sign = 1.0 if idx % 2 == 0 else -1.0
                drv.drag_frames(sign * 1.1, step_ms=16, keep_grabbed=True)
            drv.up()
            fast_advance(session, 32)
            burned = session.snapshot()
            if not burned["burnoutActive"] or burned["burnoutRemainingMs"] <= 1200:
                raise AssertionError(
                    f"Expected burnoutActive=True and remaining>1200ms (BURNOUT_MS=1800), got {burned['burnoutActive']} rem={burned['burnoutRemainingMs']}"
                )

        session.verify_clean()
        return {
            "wave1EnemyMaxHp": penitent_max_hp,
            "burnoutActive": bool(burned["burnoutActive"]),
            "burnoutRemainingMs": round(float(burned["burnoutRemainingMs"]), 1),
        }
    finally:
        _safe_close_session(session)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("outdir", nargs="?", default=str(REPO_ROOT / "acceptance" / "m5-t8"))
    parser.add_argument("--target-url", default=None)
    args = parser.parse_args(sys.argv[1:] if argv is None else argv)

    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    harness = get_harness(target_url=args.target_url)

    try:
        with step("build and start preview"):
            harness.ensure_ready(force_build=True)
        desktop_res = verify_desktop_wheel(harness, outdir)
        mobile_res = verify_mobile_touch(harness, outdir)
        difficulty_res = verify_difficulty_runtime(harness)
        report = {
            "status": "passed",
            "durationSec": round(time.monotonic() - _started, 2),
            "desktopWheel": desktop_res,
            "mobileTouch": mobile_res,
            "difficulty": difficulty_res,
        }
        report_path = outdir / "report.json"
        report_text = json.dumps(report, ensure_ascii=False, indent=2)
        report_path.write_text(report_text + "\n", encoding="utf-8")
        print(report_text, flush=True)
        print("PASS M5-T8 feel tuning E2E", flush=True)
        return 0
    except StepTimeout as exc:
        harness.abandon()
        print(f"FAIL timeout: {exc}", flush=True)
        return 2
    except Exception as exc:
        print(f"FAIL {type(exc).__name__}: {exc}", flush=True)
        return 1
    finally:
        if not _timed_out:
            harness.shutdown()


if __name__ == "__main__":
    sys.exit(main())
