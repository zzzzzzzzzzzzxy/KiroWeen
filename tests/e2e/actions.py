from __future__ import annotations

import math
from typing import Any

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

from .harness import BrowserHarness, TestSession

TWO_PI = 2.0 * math.pi
FRAMES_PER_REV = 12.0
RAD_PER_FRAME = TWO_PI / FRAMES_PER_REV

CURVE_POINTER_FINE_GAIN = 1.0
CURVE_POINTER_SWEEP_GAIN = 2.35
CURVE_POINTER_MAX_OMEGA = 48.0
CURVE_BOOST_SPEED_START = 6.0
CURVE_BOOST_SPEED_FULL = 16.0
CURVE_BOOST_STREAK_START = 0.85
CURVE_BOOST_STREAK_FULL = 1.75
CURVE_STREAK_RESET_GAP_MS = 120.0
CURVE_MIN_DT_MS = 8.0
CURVE_MAX_DT_MS = 80.0
CURVE_DEFAULT_DT_MS = 16.0


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _smoothstep01(t: float) -> float:
    x = _clamp(t, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _eval_pointer_curve_mag(in_rad: float, dt_sec: float, streak_before: float) -> float:
    omega_in = in_rad / dt_sec
    streak_mid = streak_before + in_rad * 0.5
    streak_t = _smoothstep01(
        (streak_mid - CURVE_BOOST_STREAK_START)
        / (CURVE_BOOST_STREAK_FULL - CURVE_BOOST_STREAK_START)
    )
    speed_t = _smoothstep01(
        (omega_in - CURVE_BOOST_SPEED_START)
        / (CURVE_BOOST_SPEED_FULL - CURVE_BOOST_SPEED_START)
    )
    sweep_t = streak_t * (0.55 + 0.45 * speed_t)
    mult = CURVE_POINTER_FINE_GAIN + (CURVE_POINTER_SWEEP_GAIN - CURVE_POINTER_FINE_GAIN) * sweep_t
    return min(in_rad * mult, CURVE_POINTER_MAX_OMEGA * dt_sec)


class PointerCurveTracker:
    def __init__(self) -> None:
        self.streak_rad = 0.0
        self.last_sign = 0
        self.last_time_ms: float | None = None

    def reset(self, now_ms: float | None = None) -> None:
        self.streak_rad = 0.0
        self.last_sign = 0
        self.last_time_ms = now_ms

    def next_dt_ms(self, now_ms: float) -> float:
        if self.last_time_ms is not None and now_ms > self.last_time_ms:
            return _clamp(now_ms - self.last_time_ms, CURVE_MIN_DT_MS, CURVE_MAX_DT_MS)
        return CURVE_DEFAULT_DT_MS

    def apply(self, base_rad: float, now_ms: float) -> float:
        if base_rad == 0.0:
            return 0.0
        sign = 1.0 if base_rad > 0.0 else -1.0
        abs_rad = abs(base_rad)
        has_prev = self.last_time_ms is not None
        gap_ms = (now_ms - self.last_time_ms) if has_prev and self.last_time_ms is not None else 0.0
        dt_ms = (
            _clamp(gap_ms, CURVE_MIN_DT_MS, CURVE_MAX_DT_MS)
            if has_prev and gap_ms > 0.0
            else CURVE_DEFAULT_DT_MS
        )
        dt_sec = dt_ms / 1000.0
        if not has_prev or gap_ms > CURVE_STREAK_RESET_GAP_MS or int(sign) != self.last_sign:
            self.streak_rad = 0.0
        streak_before = self.streak_rad
        self.streak_rad = streak_before + abs_rad
        self.last_sign = int(sign)
        self.last_time_ms = now_ms
        return sign * _eval_pointer_curve_mag(abs_rad, dt_sec, streak_before)

    def peek_invert(self, target_rad: float, now_ms: float) -> float:
        if target_rad == 0.0:
            return 0.0
        sign = 1.0 if target_rad > 0.0 else -1.0
        want = abs(target_rad)
        has_prev = self.last_time_ms is not None
        gap_ms = (now_ms - self.last_time_ms) if has_prev and self.last_time_ms is not None else 0.0
        dt_ms = (
            _clamp(gap_ms, CURVE_MIN_DT_MS, CURVE_MAX_DT_MS)
            if has_prev and gap_ms > 0.0
            else CURVE_DEFAULT_DT_MS
        )
        dt_sec = dt_ms / 1000.0
        streak_before = (
            0.0
            if (not has_prev or gap_ms > CURVE_STREAK_RESET_GAP_MS or int(sign) != self.last_sign)
            else self.streak_rad
        )
        max_out = CURVE_POINTER_MAX_OMEGA * dt_sec
        clamped_want = min(want, max_out)
        lo = 0.0
        hi = max(clamped_want, clamped_want / CURVE_POINTER_FINE_GAIN) * 1.25
        while _eval_pointer_curve_mag(hi, dt_sec, streak_before) < clamped_want and hi < 64.0:
            hi *= 2.0
        for _ in range(20):
            mid = 0.5 * (lo + hi)
            if _eval_pointer_curve_mag(mid, dt_sec, streak_before) < clamped_want:
                lo = mid
            else:
                hi = mid
        return sign * 0.5 * (lo + hi)


class PointerDriver:
    def __init__(self, session: TestSession, mode: str | None = None) -> None:
        self.session = session
        self.mode = mode or ("touch" if session.viewport_name == "mobile" else "mouse")
        self.is_down = False
        self.x = 0.0
        self.y = 0.0
        self.curve = PointerCurveTracker()
        if self.mode == "touch" and self.session.cdp is not None:
            self.session.page.evaluate(
                "() => {"
                " if (!window.__njPtrTrackInstalled) {"
                "  window.__njPtrTrackInstalled = true;"
                "  window.__njPtrSeq = 0;"
                "  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {"
                "   window.addEventListener(ev, () => { window.__njPtrSeq = (window.__njPtrSeq || 0) + 1; }, true);"
                "  }"
                " }"
                "}"
            )

    def _touch_seq(self) -> int:
        return int(self.session.page.evaluate("() => window.__njPtrSeq || 0"))

    def _wait_touch_seq(self, before: int) -> None:
        try:
            self.session.page.wait_for_function(
                "(b) => (window.__njPtrSeq || 0) > b",
                arg=before,
                timeout=200,
                polling=5,
            )
        except PlaywrightTimeoutError:
            pass

    def down(self, x: float, y: float, touch_id: int = 0) -> None:
        self.x = float(x)
        self.y = float(y)
        self.is_down = True
        self.curve.reset(self.session.sim_ms)
        if self.mode == "touch" and self.session.cdp is not None:
            before = self._touch_seq()
            self.session.cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchStart",
                    "touchPoints": [{"x": self.x, "y": self.y, "id": touch_id}],
                },
            )
            self._wait_touch_seq(before)
        else:
            self.session.page.mouse.move(self.x, self.y)
            self.session.page.mouse.down()

    def move(self, x: float, y: float, touch_id: int = 0) -> None:
        nx = float(x)
        ny = float(y)
        moved = abs(nx - self.x) >= 0.4 or abs(ny - self.y) >= 0.4
        self.x = nx
        self.y = ny
        if self.mode == "touch" and self.session.cdp is not None:
            before = self._touch_seq() if moved else 0
            self.session.cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchMove",
                    "touchPoints": [{"x": self.x, "y": self.y, "id": touch_id}],
                },
            )
            if moved:
                self._wait_touch_seq(before)
        else:
            self.session.page.mouse.move(self.x, self.y)

    def up(self, touch_id: int = 0) -> None:
        if not self.is_down:
            return
        self.is_down = False
        self.curve.reset(None)
        if self.mode == "touch" and self.session.cdp is not None:
            before = self._touch_seq()
            self.session.cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchEnd",
                    "touchPoints": [{"x": self.x, "y": self.y, "id": touch_id}],
                },
            )
            self._wait_touch_seq(before)
        else:
            self.session.page.mouse.up()

    def tap_or_click(self, x: float, y: float) -> None:
        if self.mode == "touch":
            self.session.page.touchscreen.tap(float(x), float(y))
        else:
            self.session.page.mouse.click(float(x), float(y))


def _disc(session: TestSession) -> tuple[float, float, float, float, float]:
    snap = session.snapshot()
    d = snap["disc"]
    vp = snap["viewport"]
    return float(d["cx"]), float(d["cy"]), float(d["R"]), float(vp["w"]), float(vp["h"])


def start_run(session: TestSession) -> dict[str, Any]:
    cx, cy, r, _, _ = _disc(session)
    drv = PointerDriver(session)
    drv.down(cx, cy + 0.1 * r)
    session.step(32)
    drv.up()
    session.step(32)
    return session.snapshot()


def drag_dtheta(
    session: TestSession,
    d_theta: float,
    steps: int = 6,
    step_ms: int = 16,
    y_offset: float = 0.0,
    keep_grabbed: bool = False,
    driver: PointerDriver | None = None,
) -> PointerDriver:
    cx, cy, r, w, _ = _disc(session)
    drv = driver or PointerDriver(session)
    y = cy + y_offset * r

    margin = 28.0
    max_span = max(60.0, min(140.0, (w - 2.0 * margin) * 0.45))

    remaining = d_theta
    if not drv.is_down:
        est_dx = remaining * 0.45 * r
        start_x = cx - math.copysign(min(40.0, max_span * 0.3), est_dx) if est_dx != 0 else cx
        drv.down(start_x, y)
        session.step(step_ms)

    while abs(remaining) > 1e-3:
        max_seg_rad = max_span / (0.45 * r) if r > 0 else 1.0
        seg_rad = math.copysign(min(abs(remaining), max_seg_rad), remaining)
        next_dt_ms = drv.curve.next_dt_ms(session.sim_ms)
        max_step_rad = max(0.25, 0.72 * CURVE_POINTER_MAX_OMEGA * (next_dt_ms / 1000.0))
        seg_px_est = abs(seg_rad * 0.45 * r)
        seg_steps = max(
            1,
            int(math.ceil(abs(seg_rad) / max_step_rad)),
            min(steps, int(math.ceil(seg_px_est / 14.0))),
        )
        step_rad = seg_rad / seg_steps
        for _ in range(seg_steps):
            now_ms = session.sim_ms
            base_rad = drv.curve.peek_invert(step_rad, now_ms)
            dx = base_rad * 0.45 * r
            if drv.x + dx < margin or drv.x + dx > w - margin:
                drv.up()
                session.step(step_ms)
                regrab_x = cx - math.copysign(min(50.0, max_span * 0.4), remaining)
                drv.down(regrab_x, y)
                session.step(step_ms)
                now_ms = session.sim_ms
                base_rad = drv.curve.peek_invert(step_rad, now_ms)
                dx = base_rad * 0.45 * r
            drv.curve.apply(base_rad, now_ms)
            drv.move(drv.x + dx, y)
            session.step(step_ms)
            remaining -= step_rad

    if not keep_grabbed:
        drv.up()
        session.step(step_ms)
    return drv


def _signed_frame_delta(cur_t: float, target_t: float, direction: str) -> float:
    cur_m = cur_t % 12.0
    tgt_m = target_t % 12.0
    if direction == "cw":
        d = (tgt_m - cur_m) % 12.0
        return d
    if direction == "ccw":
        d = -((cur_m - tgt_m) % 12.0)
        return d
    return ((tgt_m - cur_m + 6.0) % 12.0) - 6.0


def scrub_to_T(
    session: TestSession,
    target_t: float,
    direction: str = "shortest",
    keep_grabbed: bool = True,
    step_ms: int = 16,
    tol: float = 0.04,
    max_iters: int = 5,
    driver: PointerDriver | None = None,
) -> PointerDriver:
    cx, cy, r, _, _ = _disc(session)
    drv = driver or PointerDriver(session)
    if not drv.is_down:
        drv.down(cx, cy + 0.1 * r)
        session.step(step_ms)

    for idx in range(max_iters):
        cur_t = session.snapshot()["T"] % 12.0
        d_frames = _signed_frame_delta(cur_t, target_t, direction if idx == 0 else "shortest")
        if abs(d_frames) <= tol:
            break
        drag_dtheta(
            session,
            d_frames * RAD_PER_FRAME,
            steps=max(2, min(8, int(abs(d_frames) * 2) + 2)),
            step_ms=step_ms,
            y_offset=0.1,
            keep_grabbed=True,
            driver=drv,
        )

    if not keep_grabbed:
        drv.up()
        session.step(step_ms)
    return drv


def hold_parry_in_blue(
    session: TestSession,
    duration_ms: int = 400,
    target_t: float = 5.5,
    step_ms: int = 20,
    release: bool = True,
) -> dict[str, Any]:
    drv = scrub_to_T(session, target_t, direction="shortest", keep_grabbed=True, step_ms=16)
    elapsed = 0
    while elapsed < duration_ms:
        chunk = min(step_ms, duration_ms - elapsed)
        session.step(chunk)
        elapsed += chunk
    snap = session.snapshot()
    if release:
        drv.up()
        session.step(16)
    return snap


def march_into_range(session: TestSession, margin: float = 8.0, max_turns: int = 8) -> dict[str, Any]:
    for _ in range(max_turns):
        snap = session.snapshot()
        enemy = snap.get("enemy")
        if not enemy:
            return snap
        dist = enemy["x"] - snap["zombie"]["x"]
        if dist <= enemy["attackRangePx"] - margin or snap["zombie"]["x"] >= snap["xMax"] - 1.5:
            return snap
        drv = scrub_to_T(session, 0.2, direction="shortest", keep_grabbed=True, step_ms=16)
        scrub_to_T(session, 4.8, direction="cw", keep_grabbed=False, step_ms=16, driver=drv)
    return session.snapshot()


def retreat_to_left(session: TestSession, target_dist: float | None = None, max_turns: int = 8) -> dict[str, Any]:
    for _ in range(max_turns):
        snap = session.snapshot()
        enemy = snap.get("enemy")
        if target_dist is not None and enemy is not None:
            if (enemy["x"] - snap["zombie"]["x"]) >= target_dist:
                return snap
        if snap["zombie"]["x"] <= snap["xMin"] + 1.5:
            return snap
        drv = scrub_to_T(session, 4.8, direction="shortest", keep_grabbed=True, step_ms=16)
        scrub_to_T(session, 0.2, direction="ccw", keep_grabbed=False, step_ms=16, driver=drv)
    return session.snapshot()


def perform_cleave(session: TestSession, release: bool = True) -> dict[str, Any]:
    cur_t = session.snapshot()["T"] % 12.0
    direction = "ccw" if 7.0 <= cur_t <= 8.9 else "shortest"
    drv = scrub_to_T(session, 6.75, direction=direction, keep_grabbed=True, step_ms=16)
    scrub_to_T(session, 7.25, direction="cw", keep_grabbed=not release, step_ms=16, driver=drv)
    return session.snapshot()


def perform_chainsaw(
    session: TestSession,
    cycles: int = 10,
    step_ms: int = 55,
    low_t: float = 6.85,
    high_t: float = 7.15,
    release: bool = True,
) -> dict[str, Any]:
    drv = scrub_to_T(session, low_t, direction="shortest", keep_grabbed=True, step_ms=16)
    d_frames = high_t - low_t
    d_theta = d_frames * RAD_PER_FRAME
    for i in range(cycles):
        target_dir = 1.0 if (i % 2 == 0) else -1.0
        drag_dtheta(
            session,
            target_dir * d_theta,
            steps=2,
            step_ms=max(16, step_ms // 2),
            y_offset=0.1,
            keep_grabbed=True,
            driver=drv,
        )
        if step_ms > 32:
            session.step(step_ms - 32)
    if release:
        drv.up()
        session.step(16)
    return session.snapshot()


def perform_reverse_draw(
    session: TestSession,
    arm_t: float = 7.95,
    pull_t: float = 6.05,
    release: bool = True,
) -> dict[str, Any]:
    cur_t = session.snapshot()["T"] % 12.0
    if cur_t >= 8.9:
        drv = scrub_to_T(session, 6.6, direction="cw", keep_grabbed=True, step_ms=16)
    else:
        drv = scrub_to_T(session, 6.6, direction="shortest", keep_grabbed=True, step_ms=16)
    scrub_to_T(session, arm_t, direction="cw", keep_grabbed=True, step_ms=16, driver=drv)
    scrub_to_T(session, pull_t, direction="ccw", keep_grabbed=not release, step_ms=16, driver=drv)
    return session.snapshot()


def build_heat(
    session: TestSession,
    target_heat: float = 0.80,
    low_t: float = 7.08,
    high_t: float = 7.42,
    max_strokes: int = 40,
) -> dict[str, Any]:
    drv = scrub_to_T(session, low_t, direction="shortest", keep_grabbed=True, step_ms=16)
    d_theta = (high_t - low_t) * RAD_PER_FRAME
    for i in range(max_strokes):
        snap = session.snapshot()
        if snap["heat"] >= target_heat or snap["burnoutRemainingMs"] > 0:
            break
        sign = 1.0 if (i % 2 == 0) else -1.0
        drag_dtheta(session, sign * d_theta, steps=2, step_ms=16, y_offset=0.1, keep_grabbed=True, driver=drv)
    drv.up()
    session.step(16)
    return session.snapshot()


def build_heat_and_discharge(
    session: TestSession,
    target_heat: float = 0.80,
) -> dict[str, Any]:
    build_heat(session, target_heat=target_heat, low_t=8.25, high_t=8.70)
    drv = scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=16)
    scrub_to_T(session, 9.25, direction="cw", keep_grabbed=False, step_ms=16, driver=drv)
    return session.snapshot()


def wheel_scratch(session: TestSession, dx: float = 0.0, dy: float = 0.0, x: float | None = None, y: float | None = None) -> None:
    cx, cy, _, _, _ = _disc(session)
    session.page.mouse.move(cx if x is None else x, cy if y is None else y)
    session.page.mouse.wheel(dx, dy)


def click_mute(session: TestSession) -> dict[str, Any]:
    btn = session.snapshot()["uiRects"]["muteBtn"]
    drv = PointerDriver(session)
    drv.tap_or_click(btn["x"] + btn["w"] / 2.0, btn["y"] + btn["h"] / 2.0)
    session.step(32)
    return session.snapshot()


def pick_draft_card(session: TestSession, patch_id: str | None = None, index: int = 0) -> dict[str, Any]:
    snap = session.snapshot()
    if snap["runPhase"] != "drafting":
        raise AssertionError(f"Expected runPhase='drafting', got {snap['runPhase']}")
    cards = snap["uiRects"]["draftCards"]
    choices = snap.get("draftChoices") or []
    target_idx = index
    if patch_id is not None:
        found = [i for i, c in enumerate(choices) if c.get("id") == patch_id]
        if not found:
            raise AssertionError(f"Patch {patch_id} not in draftChoices={choices}")
        target_idx = found[0]
    rect = cards[target_idx]
    drv = PointerDriver(session)
    drv.tap_or_click(rect["x"] + rect["w"] / 2.0, rect["y"] + rect["h"] / 2.0)
    session.step(32)
    return session.snapshot()


def click_restart(session: TestSession) -> dict[str, Any]:
    snap = session.snapshot()
    btn = snap["uiRects"].get("restartBtn")
    if btn is None:
        raise AssertionError("restartBtn rect is null")
    drv = PointerDriver(session)
    drv.tap_or_click(btn["x"] + btn["w"] / 2.0, btn["y"] + btn["h"] / 2.0)
    session.step(32)
    return session.snapshot()


def clear_current_wave(session: TestSession, max_cycles: int = 45) -> dict[str, Any]:
    for _ in range(max_cycles):
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            return snap
        enemy = snap.get("enemy")
        if enemy is None:
            session.step(32)
            continue

        aoe = enemy.get("aoeZone")
        if enemy["phase"] == "windup_aoe" and aoe is not None:
            zx = snap["zombie"]["x"]
            if abs(zx - aoe["centerX"]) <= aoe["halfWidth"] + 6.0:
                retreat_to_left(session, target_dist=None, max_turns=2)
                session.step(200)
                continue

        if enemy["phase"] == "windup_melee":
            rem = enemy["phaseDurationMs"] - enemy["phaseElapsedMs"]
            if rem <= 500:
                hold_parry_in_blue(session, duration_ms=max(120, int(rem) + 80), target_t=5.5, release=True)
                continue

        if snap["burnoutRemainingMs"] > 0:
            drv = scrub_to_T(session, 9.5, direction="shortest", keep_grabbed=True, step_ms=16)
            session.step(min(600, int(snap["burnoutRemainingMs"]) + 40))
            drv.up()
            continue

        dist = enemy["x"] - snap["zombie"]["x"]
        if dist > enemy["attackRangePx"] - 6.0:
            march_into_range(session, margin=10.0, max_turns=3)
            snap = session.snapshot()
            if snap["runPhase"] != "playing":
                return snap

        if enemy["shield"] > 0:
            perform_reverse_draw(session)
            continue

        if snap["heat"] >= 0.76 and snap["heat"] < snap["maxHeat"]:
            drv = scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=16)
            scrub_to_T(session, 9.25, direction="cw", keep_grabbed=False, step_ms=16, driver=drv)
            continue

        if snap["heat"] > 0.72:
            build_heat_and_discharge(session, target_heat=0.78)
        else:
            perform_chainsaw(session, cycles=8, step_ms=55)

    return session.snapshot()


def open_at_wave_with_patches(
    harness: BrowserHarness,
    target_wave: int,
    patches: tuple[str, ...] = (),
    viewport: str = "desktop",
    use_clock: bool = True,
) -> TestSession:
    needed = list(patches)
    for seed in range(1, 32):
        session = harness.open_session(viewport=viewport, use_clock=use_clock, seed=seed)
        try:
            start_run(session)
            snap = clear_current_wave(session)
            if snap["runPhase"] != "drafting":
                session.close()
                continue

            choices1 = [c["id"] for c in (snap.get("draftChoices") or [])]
            pick1: str | None = None
            if len(needed) >= 1:
                matching = [p for p in needed if p in choices1]
                if not matching:
                    session.close()
                    continue
                pick1 = matching[0]
            snap = pick_draft_card(session, patch_id=pick1, index=0)

            if target_wave <= 2:
                return session

            snap = clear_current_wave(session)
            if snap["runPhase"] != "drafting":
                session.close()
                continue

            remaining_needed = [p for p in needed if p != pick1]
            choices2 = [c["id"] for c in (snap.get("draftChoices") or [])]
            pick2: str | None = None
            if remaining_needed:
                matching2 = [p for p in remaining_needed if p in choices2]
                if not matching2:
                    session.close()
                    continue
                pick2 = matching2[0]
            pick_draft_card(session, patch_id=pick2, index=0)
            return session
        except Exception:
            session.close()
            raise

    raise AssertionError(f"Could not draft requested splices={patches} for wave={target_wave} across 31 seeds")


def fast_advance(session: TestSession, ms: float) -> None:
    session.fast_advance(ms)


class FastPointer:
    def __init__(self, session: TestSession, snap: dict[str, Any] | None = None) -> None:
        self.session = session
        self.drv = PointerDriver(session)
        s = snap or session.snapshot()
        self.cx = float(s["disc"]["cx"])
        self.cy = float(s["disc"]["cy"])
        self.r = float(s["disc"]["R"])
        self.w = float(s["viewport"]["w"])
        self.x = self.cx
        self.y = self.cy
        self.is_down = False

    def down(self, x: float, y: float) -> None:
        self.drv.down(x, y)
        fast_advance(self.session, 24)
        self.x = self.drv.x
        self.y = self.drv.y
        self.is_down = True

    def move(self, x: float, y: float) -> None:
        self.drv.move(x, y)
        self.x = self.drv.x
        self.y = self.drv.y

    def up(self) -> None:
        if not self.is_down:
            self.drv.is_down = False
            return
        self.drv.up()
        fast_advance(self.session, 16)
        self.is_down = False

    def drag_frames(
        self,
        d_frames: float,
        step_ms: int = 40,
        y_offset: float = 0.0,
        keep_grabbed: bool = True,
    ) -> None:
        rem_rad = d_frames * RAD_PER_FRAME
        margin = 16.0
        target_y = self.cy + y_offset * self.r
        dx_est = rem_rad * 0.45 * self.r
        if not self.is_down:
            start_x = ((self.w - margin) if dx_est < 0 else margin) if abs(dx_est) > self.w * 0.3 else self.cx
            self.down(start_x, target_y)
        while abs(rem_rad) > 1e-3:
            now_ms = self.session.sim_ms
            next_dt_ms = self.drv.curve.next_dt_ms(now_ms)
            safe_single_rad = 0.78 * CURVE_POINTER_MAX_OMEGA * (next_dt_ms / 1000.0)
            total_mag = abs(rem_rad)
            if total_mag <= safe_single_rad:
                step_rad = rem_rad
                advance_ms = step_ms
            else:
                sub_cap = max(0.35, min(0.68, safe_single_rad))
                n_steps = max(2, int(math.ceil(total_mag / sub_cap)))
                step_rad = rem_rad / n_steps
                advance_ms = max(16, int(round(step_ms / n_steps)))
            base_rad = self.drv.curve.peek_invert(step_rad, now_ms)
            dx = base_rad * 0.45 * self.r
            lo = margin - self.x
            hi = (self.w - margin) - self.x
            if (dx < 0 and self.x + dx < margin) or (dx > 0 and self.x + dx > self.w - margin):
                if (dx < 0 and abs(lo) >= 24.0) or (dx > 0 and abs(hi) >= 24.0):
                    part = lo if dx < 0 else hi
                    part_base_rad = part / (0.45 * self.r)
                    achieved_rad = self.drv.curve.apply(part_base_rad, now_ms)
                    self.move(self.x + part, target_y)
                    fast_advance(self.session, advance_ms)
                    rem_rad -= achieved_rad
                self.up()
                regrab_x = (self.w - margin) if rem_rad < 0 else margin
                self.down(regrab_x, target_y)
                continue
            self.drv.curve.apply(base_rad, now_ms)
            self.move(self.x + dx, target_y)
            fast_advance(self.session, advance_ms)
            rem_rad -= step_rad
        if not keep_grabbed:
            self.up()


def fast_scrub_to_T(
    session: TestSession,
    target_t: float,
    direction: str = "shortest",
    keep_grabbed: bool = True,
    step_ms: int = 40,
    ptr: FastPointer | None = None,
) -> FastPointer:
    snap = session.snapshot()
    drv = ptr or FastPointer(session, snap)
    for idx in range(3):
        cur_t = (snap if idx == 0 else session.snapshot())["T"] % 12.0
        tgt_m = target_t % 12.0
        d = direction if idx == 0 else "shortest"
        if d == "cw":
            df = (tgt_m - cur_t) % 12.0
        elif d == "ccw":
            df = -((cur_t - tgt_m) % 12.0)
        else:
            df = ((tgt_m - cur_t + 6.0) % 12.0) - 6.0
        if abs(df) <= 0.05:
            if not drv.is_down:
                drv.down(drv.cx, drv.cy)
            break
        drv.drag_frames(df, step_ms=step_ms, keep_grabbed=True)
    if not keep_grabbed:
        drv.up()
    return drv


def fast_march_into_range(
    session: TestSession,
    margin: float = 10.0,
    max_turns: int = 6,
) -> dict[str, Any]:
    snap = session.snapshot()
    enemy = snap.get("enemy")
    if not enemy:
        return snap
    if enemy["x"] - snap["zombie"]["x"] <= enemy["attackRangePx"] - margin or snap["zombie"]["x"] >= snap["xMax"] - 1.5:
        return snap
    drv = FastPointer(session, snap)
    try:
        for _ in range(max_turns):
            cur = session.snapshot()
            en = cur.get("enemy")
            if not en:
                break
            if en["x"] - cur["zombie"]["x"] <= en["attackRangePx"] - margin or cur["zombie"]["x"] >= cur["xMax"] - 1.5:
                break
            cur_t = cur["T"] % 12.0
            if cur_t > 4.8:
                drv.drag_frames((0.2 - cur_t) % 12.0, step_ms=32, keep_grabbed=True)
                cur_t = 0.2
            elif cur_t < 0.2:
                drv.drag_frames(0.2 - cur_t, step_ms=32, keep_grabbed=True)
                cur_t = 0.2
            drv.drag_frames(4.8 - cur_t, step_ms=32, keep_grabbed=True)
            after_fwd = session.snapshot()
            en_after = after_fwd.get("enemy")
            if en_after and (
                en_after["x"] - after_fwd["zombie"]["x"] <= en_after["attackRangePx"] - margin
                or after_fwd["zombie"]["x"] >= after_fwd["xMax"] - 1.5
            ):
                break
            drv.drag_frames(-4.6, step_ms=32, keep_grabbed=True)
    finally:
        drv.up()
    return session.snapshot()


def fast_clear_wave(session: TestSession, max_loops: int = 120) -> dict[str, Any]:
    for _ in range(max_loops):
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            return snap
        enemy = snap.get("enemy")
        if enemy is None:
            fast_advance(session, 32)
            continue
        if enemy["id"] == "executioner" and enemy["phase"] == "idle_ready":
            drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=24)
            for _ in range(25):
                cur_s = session.snapshot()
                cur_en = cur_s.get("enemy")
                if (
                    cur_s["runPhase"] != "playing"
                    or not cur_en
                    or cur_en["phase"] in ("stunned", "windup_aoe", "vulnerable", "approaching")
                ):
                    break
                fast_advance(session, 64)
            drv.up()
            continue
        if enemy["phase"] == "windup_melee":
            rem = enemy["phaseDurationMs"] - enemy["phaseElapsedMs"]
            drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, max(60, int(rem) + 40))
            drv.up()
            continue
        if enemy["phase"] == "windup_aoe" and enemy.get("aoeZone") is not None:
            aoe = enemy["aoeZone"]
            if abs(snap["zombie"]["x"] - aoe["centerX"]) <= aoe["halfWidth"] + 8.0:
                drv = FastPointer(session, snap)
                try:
                    for _ in range(4):
                        cur = session.snapshot()
                        en = cur.get("enemy")
                        if cur["runPhase"] != "playing" or not en or en["phase"] != "windup_aoe":
                            break
                        az = en.get("aoeZone")
                        if (
                            not az
                            or abs(cur["zombie"]["x"] - az["centerX"]) > az["halfWidth"] + 8.0
                            or cur["zombie"]["x"] <= cur["xMin"] + 1.5
                        ):
                            break
                        cur_t = cur["T"] % 12.0
                        if cur_t < 0.2 or cur_t > 4.8:
                            fast_scrub_to_T(session, 4.8, direction="shortest", keep_grabbed=True, step_ms=24, ptr=drv)
                            cur_t = session.snapshot()["T"] % 12.0
                        drv.drag_frames(0.2 - cur_t, step_ms=24, keep_grabbed=True)
                finally:
                    drv.up()
                cur = session.snapshot()
                en = cur.get("enemy")
                if cur["runPhase"] == "playing" and en and en["phase"] == "windup_aoe":
                    rem = max(0, int(round(en["phaseDurationMs"] - en["phaseElapsedMs"])))
                    fast_advance(session, rem + 40)
                continue
        if snap["burnoutRemainingMs"] > 0:
            drv = fast_scrub_to_T(session, 10.0, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, int(snap["burnoutRemainingMs"]) + 48)
            drv.up()
            continue
        dist = enemy["x"] - snap["zombie"]["x"]
        if dist > enemy["attackRangePx"] - 6.0:
            fast_march_into_range(session, margin=10.0, max_turns=4)
            snap = session.snapshot()
            if snap["runPhase"] != "playing":
                return snap
        if enemy["shield"] > 0:
            drv = fast_scrub_to_T(session, 6.6, direction="shortest", keep_grabbed=True, step_ms=32)
            drv.drag_frames(1.4, step_ms=32, keep_grabbed=True)
            drv.drag_frames(-1.9, step_ms=32, keep_grabbed=False)
            continue
        if snap["heat"] >= 0.755 and snap["heat"] < snap["maxHeat"]:
            cur_t_mod = snap["T"] % 12.0
            if 7.0 <= cur_t_mod < 9.0 or snap["heat"] < 0.78:
                drv = fast_scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=32)
                drv.drag_frames(0.55, step_ms=40, keep_grabbed=False)
            else:
                fast_advance(session, 280)
            continue
        drv = fast_scrub_to_T(session, 5.95, direction="shortest", keep_grabbed=True, step_ms=32)
        for _ in range(2):
            drv.drag_frames(2.25, step_ms=32, keep_grabbed=True)
            mid = session.snapshot()
            en_mid = mid.get("enemy")
            if (
                mid["runPhase"] != "playing"
                or mid["burnoutRemainingMs"] > 0
                or (en_mid and en_mid["phase"] in ("windup_melee", "windup_aoe"))
            ):
                break
            if mid["heat"] >= 0.755 and mid["heat"] < mid["maxHeat"]:
                fast_scrub_to_T(session, 9.25, direction="cw", keep_grabbed=True, step_ms=32, ptr=drv)
                break
            drv.drag_frames(-2.25, step_ms=32, keep_grabbed=True)
            cur = session.snapshot()
            en = cur.get("enemy")
            if (
                cur["runPhase"] != "playing"
                or cur["burnoutRemainingMs"] > 0
                or (en and en["phase"] in ("windup_melee", "windup_aoe"))
            ):
                break
        drv.up()
    return session.snapshot()
