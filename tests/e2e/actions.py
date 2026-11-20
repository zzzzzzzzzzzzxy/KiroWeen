"""Opaque-box canvas interaction primitives for desktop (mouse/wheel) and mobile (CDP touch)."""

from __future__ import annotations

import math
from typing import Any

from .harness import BrowserHarness, TestSession

TWO_PI = 2.0 * math.pi
FRAMES_PER_REV = 12.0
RAD_PER_FRAME = TWO_PI / FRAMES_PER_REV


class PointerDriver:
    """Dispatches genuine mouse or CDP touch events against <canvas id='game'>."""

    def __init__(self, session: TestSession, mode: str | None = None) -> None:
        self.session = session
        self.mode = mode or ("touch" if session.viewport_name == "mobile" else "mouse")
        self.is_down = False
        self.x = 0.0
        self.y = 0.0

    def down(self, x: float, y: float, touch_id: int = 0) -> None:
        self.x = float(x)
        self.y = float(y)
        self.is_down = True
        if self.mode == "touch" and self.session.cdp is not None:
            self.session.cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchStart",
                    "touchPoints": [{"x": self.x, "y": self.y, "id": touch_id}],
                },
            )
        else:
            self.session.page.mouse.move(self.x, self.y)
            self.session.page.mouse.down()

    def move(self, x: float, y: float, touch_id: int = 0) -> None:
        self.x = float(x)
        self.y = float(y)
        if self.mode == "touch" and self.session.cdp is not None:
            self.session.cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchMove",
                    "touchPoints": [{"x": self.x, "y": self.y, "id": touch_id}],
                },
            )
        else:
            self.session.page.mouse.move(self.x, self.y)

    def up(self, touch_id: int = 0) -> None:
        if not self.is_down:
            return
        self.is_down = False
        if self.mode == "touch" and self.session.cdp is not None:
            self.session.cdp.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchEnd",
                    "touchPoints": [{"x": self.x, "y": self.y, "id": touch_id}],
                },
            )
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
    """Click/tap the turntable and release to start active gameplay & audio."""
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
    """Rotate disc by `d_theta` radians using horizontal hybrid drag, re-centering near margins."""
    cx, cy, r, w, _ = _disc(session)
    drv = driver or PointerDriver(session)
    # Hybrid formula at |x - cx| <= 0.35R gives dTheta = dx / (0.45 * R)
    total_dx = d_theta * 0.45 * r
    y = cy + y_offset * r

    margin = 28.0
    max_span = max(60.0, min(140.0, (w - 2.0 * margin) * 0.45))

    remaining = total_dx
    if not drv.is_down:
        start_x = cx - math.copysign(min(40.0, max_span * 0.3), total_dx) if total_dx != 0 else cx
        drv.down(start_x, y)
        session.step(step_ms)

    while abs(remaining) > 0.25:
        seg = math.copysign(min(abs(remaining), max_span), remaining)
        # If current x + seg would breach margin, release and re-grab on safe side
        if drv.x + seg < margin or drv.x + seg > w - margin:
            drv.up()
            session.step(step_ms)
            regrab_x = cx - math.copysign(min(50.0, max_span * 0.4), remaining)
            drv.down(regrab_x, y)
            session.step(step_ms)

        seg_steps = max(1, min(steps, int(math.ceil(abs(seg) / 14.0))))
        seg_origin = drv.x
        for k in range(1, seg_steps + 1):
            drv.move(seg_origin + seg * (k / seg_steps), y)
            session.step(step_ms)
        remaining -= seg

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
    """Closed-loop opaque-box scrub to frame coordinate target_T (mod 12)."""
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
    """Scrub into blue sector (5~6) and hold pointer stationary."""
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
    """Advance zombie via green sector (0~4) until inside enemy attackRangePx."""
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
    """Retreat zombie via counter-clockwise green sector (4~0) until target distance or xMin."""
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
    """Scrub to 6.75 and push clockwise across 7.0 to 7.25."""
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
    """Oscillate across 7.0 (or 7.0..7.5) at `step_ms` intervals."""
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
    """Arm saw at >= 7.8 in red sector, then continuously pull counter-clockwise <= 6.2."""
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
    """Oscillate strictly inside red sector without crossing 7.0/7.5/7.8/9.0 until heat >= target_heat."""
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
    target_heat: float = 0.82,
) -> dict[str, Any]:
    """Build heat into sweet spot [0.75, maxHeat) then drag forward across 9.0."""
    build_heat(session, target_heat=target_heat)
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
    """Fight the active enemy purely via opaque-box canvas controls until wave ends."""
    for _ in range(max_cycles):
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            return snap
        enemy = snap.get("enemy")
        if enemy is None:
            session.step(32)
            continue

        # Dodge AoE red ring if active and zombie is inside
        aoe = enemy.get("aoeZone")
        if enemy["phase"] == "windup_aoe" and aoe is not None:
            zx = snap["zombie"]["x"]
            if abs(zx - aoe["centerX"]) <= aoe["halfWidth"] + 6.0:
                retreat_to_left(session, target_dist=None, max_turns=2)
                session.step(200)
                continue

        # Parry melee windup when near completion or whenever in windup
        if enemy["phase"] == "windup_melee":
            rem = enemy["phaseDurationMs"] - enemy["phaseElapsedMs"]
            if rem <= 500:
                hold_parry_in_blue(session, duration_ms=max(120, int(rem) + 80), target_t=5.5, release=True)
                continue

        # If burned out, cool quickly in purple sector
        if snap["burnoutRemainingMs"] > 0:
            drv = scrub_to_T(session, 9.5, direction="shortest", keep_grabbed=True, step_ms=16)
            session.step(min(600, int(snap["burnoutRemainingMs"]) + 40))
            drv.up()
            continue

        # Approach if out of melee range
        dist = enemy["x"] - snap["zombie"]["x"]
        if dist > enemy["attackRangePx"] - 6.0:
            march_into_range(session, margin=10.0, max_turns=3)
            snap = session.snapshot()
            if snap["runPhase"] != "playing":
                return snap

        # Break shield via Reverse Draw-Slash
        if enemy["shield"] > 0:
            perform_reverse_draw(session)
            continue

        # Discharge Overload Burst if close to sweet spot
        if snap["heat"] >= 0.76 and snap["heat"] < snap["maxHeat"]:
            drv = scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=16)
            scrub_to_T(session, 9.25, direction="cw", keep_grabbed=False, step_ms=16, driver=drv)
            continue

        # Otherwise high-DPS chainsaw / reverse draw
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
    """Open session and play cleanly to target_wave (2 or 3) equipping exact `patches` via seeded drafts."""
    needed = list(patches)
    for seed in range(1, 32):
        session = harness.open_session(viewport=viewport, use_clock=use_clock, seed=seed)
        try:
            start_run(session)
            # Clear Wave 1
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

            # Clear Wave 2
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

    raise AssertionError(f"Could not draft requested patches={patches} for wave={target_wave} across 31 seeds")
