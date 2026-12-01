from __future__ import annotations

import argparse
import contextlib
import json
import os
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import (
    RAD_PER_FRAME,
    PointerDriver,
    perform_chainsaw,
    pick_draft_card,
    start_run,
)
from .assertions import (
    assert_colors_distinct,
    assert_layout_clean,
    assert_rect_valid,
    rects_intersect,
    sample_canvas_pixels,
)
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
DRAW_P95_LIMIT_MS = 8.0
SHOT_QUERY = "?debug=1&hud=0"
UNLOCK_WAIT_MS = 1100

_started = time.monotonic()
_timed_out = False


class StepTimeout(Exception):
    pass


def _on_alarm(signum: int, frame: Any) -> None:
    global _timed_out
    _timed_out = True
    raise StepTimeout("step exceeded its time limit")


def _safe_close_session(session: TestSession) -> None:
    if _timed_out:
        return
    session.close()


@contextlib.contextmanager
def step(name: str) -> Iterator[None]:
    if time.monotonic() - _started > TOTAL_LIMIT_S:
        raise StepTimeout(f"total limit {TOTAL_LIMIT_S}s exceeded before step '{name}'")
    signal.signal(signal.SIGALRM, _on_alarm)
    signal.alarm(STEP_LIMIT_S)
    t0 = time.monotonic()
    try:
        yield
    except StepTimeout as exc:
        raise StepTimeout(f"step '{name}' exceeded {STEP_LIMIT_S}s") from exc
    finally:
        signal.alarm(0)
        print(f"step '{name}' {time.monotonic() - t0:.1f}s", flush=True)


def fast_advance(session: TestSession, ms: float) -> None:
    rem = int(round(ms))
    if rem <= 0:
        return
    if not session.use_clock:
        session.step(rem)
        return
    while rem > 0:
        chunk = min(48, rem)
        session.page.clock.fast_forward(chunk)
        rem -= chunk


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
        fast_advance(self.session, 16)
        self.x = self.drv.x
        self.y = self.drv.y
        self.is_down = True

    def move(self, x: float, y: float) -> None:
        self.drv.move(x, y)
        self.x = self.drv.x
        self.y = self.drv.y

    def up(self) -> None:
        if not self.is_down or _timed_out:
            self.is_down = False
            self.drv.is_down = False
            return
        self.drv.up()
        fast_advance(self.session, 16)
        self.is_down = False

    def drag_frames(
        self,
        d_frames: float,
        step_ms: int = 40,
        keep_grabbed: bool = True,
    ) -> None:
        dx = d_frames * RAD_PER_FRAME * 0.45 * self.r
        margin = 16.0
        target_y = self.cy
        rem = dx
        if not self.is_down:
            start_x = ((self.w - margin) if dx < 0 else margin) if abs(dx) > self.w * 0.3 else self.cx
            self.down(start_x, target_y)
        while abs(rem) > 0.25:
            lo = margin - self.x
            hi = (self.w - margin) - self.x
            if (rem < 0 and self.x + rem < margin) or (rem > 0 and self.x + rem > self.w - margin):
                if (rem < 0 and abs(lo) >= 24.0) or (rem > 0 and abs(hi) >= 24.0):
                    part = lo if rem < 0 else hi
                    self.move(self.x + part, target_y)
                    fast_advance(self.session, step_ms)
                    rem -= part
                self.up()
                regrab_x = (self.w - margin) if rem < 0 else margin
                self.down(regrab_x, target_y)
                continue
            self.move(self.x + rem, target_y)
            fast_advance(self.session, step_ms)
            rem = 0.0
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


def fast_clear_wave(session: TestSession, max_loops: int = 80) -> dict[str, Any]:
    for _ in range(max_loops):
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            return snap
        enemy = snap.get("enemy")
        if enemy is None:
            fast_advance(session, 32)
            continue
        if enemy["phase"] == "windup_melee":
            rem = enemy["phaseDurationMs"] - enemy["phaseElapsedMs"]
            drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, max(60, int(rem) + 40))
            drv.up()
            continue
        if enemy["phase"] == "windup_aoe" and enemy.get("aoeZone") is not None:
            aoe = enemy["aoeZone"]
            if abs(snap["zombie"]["x"] - aoe["centerX"]) <= aoe["halfWidth"] + 6.0:
                drv = fast_scrub_to_T(session, 4.8, direction="shortest", keep_grabbed=True, step_ms=32)
                drv.drag_frames(-4.6, step_ms=32, keep_grabbed=False)
                fast_advance(session, 200)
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
        if snap["heat"] >= 0.76 and snap["heat"] < snap["maxHeat"]:
            drv = fast_scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=32)
            drv.drag_frames(0.55, step_ms=40, keep_grabbed=False)
            continue
        drv = fast_scrub_to_T(session, 5.95, direction="shortest", keep_grabbed=True, step_ms=32)
        for _ in range(2):
            drv.drag_frames(2.25, step_ms=40, keep_grabbed=True)
            drv.drag_frames(-2.25, step_ms=40, keep_grabbed=True)
            cur = session.snapshot()
            if cur["runPhase"] != "playing" or cur["burnoutRemainingMs"] > 0:
                break
            if cur["heat"] >= 0.76 and cur["heat"] < cur["maxHeat"]:
                drv.drag_frames(3.3, step_ms=40, keep_grabbed=True)
                break
        drv.up()
    return session.snapshot()


def pick_safe_draft_card(session: TestSession) -> dict[str, Any]:
    snap = session.snapshot()
    choices = snap.get("draftChoices") or []
    for idx, ch in enumerate(choices):
        if ch.get("id") != "seam_arc_splice":
            return pick_draft_card(session, index=idx)
    return pick_draft_card(session, index=0)


def assert_wave_ui_clean(
    session: TestSession,
    snap: dict[str, Any],
    expected_wave: int,
    expected_backdrop: str,
    expected_wave_text: str,
    expected_enemy_name: str,
) -> None:
    assert_layout_clean(session, snap)
    vp = snap["viewport"]
    w = float(vp["w"])
    bf_h = float(vp["bfH"])

    bd = snap.get("backdrop")
    if not bd or bd["id"] != expected_backdrop or bd["wave"] != expected_wave:
        raise AssertionError(f"Expected backdrop {(expected_backdrop, expected_wave)}, got {bd}")
    assert_rect_valid("backdrop.rect", bd["rect"], w, bf_h)

    wb = snap.get("waveBanner")
    if not wb or not wb["visible"] or wb["rect"] is None:
        raise AssertionError(f"Expected visible waveBanner for wave {expected_wave}, got {wb}")
    if wb["waveText"] != expected_wave_text or wb["enemyName"] != expected_enemy_name:
        raise AssertionError(f"Unexpected waveBanner labels: {wb}")
    assert_rect_valid("waveBanner.rect", wb["rect"], w, bf_h)

    ui = snap["uiRects"]
    np_rect = ui.get("nameplate")
    if np_rect is None:
        raise AssertionError("Expected uiRects.nameplate to be non-null during playing")
    assert_rect_valid("nameplate", np_rect, w, bf_h)

    boxes: list[tuple[str, dict[str, Any]]] = [
        ("waveBanner", wb["rect"]),
        ("nameplate", np_rect),
        ("muteBtn", ui["muteBtn"]),
        ("hudWave", ui["hudWave"]),
        ("hudHp", ui["hudHp"]),
    ]
    for idx, br in enumerate(ui.get("hudSplices") or []):
        boxes.append((f"hudSplices[{idx}]", br))

    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            n1, r1 = boxes[i]
            n2, r2 = boxes[j]
            if rects_intersect(r1, r2):
                raise AssertionError(f"Wave {expected_wave} UI overlap: {n1}={r1} vs {n2}={r2}")


def sample_sector_colors(session: TestSession, snap: dict[str, Any]) -> list[tuple[int, int, int, int]]:
    import math

    cx = float(snap["disc"]["cx"])
    cy = float(snap["disc"]["cy"])
    r = float(snap["disc"]["R"])
    theta = float(snap["theta"])
    step_rad = (2.0 * math.pi) / 12.0
    pts = []
    for frame_pos in (2.25, 5.25, 7.25, 10.25):
        ang = theta - math.pi / 2.0 - frame_pos * step_rad
        pts.append((cx + math.cos(ang) * 0.71 * r, cy + math.sin(ang) * 0.71 * r))
    return sample_canvas_pixels(session.page, pts)


def sample_backdrop_fingerprint(session: TestSession, snap: dict[str, Any]) -> list[tuple[int, int, int, int]]:
    w = float(snap["viewport"]["w"])
    bf_h = float(snap["viewport"]["bfH"])
    pts = [
        (w * 0.14, bf_h * 0.34),
        (w * 0.22, bf_h * 0.25),
        (w * 0.38, bf_h * 0.42),
        (w * 0.46, bf_h * 0.48),
        (w * 0.56, bf_h * 0.38),
    ]
    return sample_canvas_pixels(session.page, pts)


def run_viewport(viewport: str, outdir: Path) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: open"):
        session = harness.open_session(viewport=viewport, use_clock=True, seed=7, url_query=SHOT_QUERY)

    shots: dict[str, str] = {}
    fingerprints: dict[str, list[tuple[int, int, int, int]]] = {}
    try:
        with step(f"{viewport}: wave 1 backdrop and banner"):
            fast_advance(session, 180)
            snap1 = session.snapshot()
            assert_wave_ui_clean(
                session,
                snap1,
                expected_wave=1,
                expected_backdrop="cathedral_cloister",
                expected_wave_text="Wave 1/3",
                expected_enemy_name="教廷苦修者",
            )
            sectors = sample_sector_colors(session, snap1)
            assert_colors_distinct(sectors, min_dist=25.0, label=f"{viewport} sectors")
            p1 = str(outdir / f"wave1-{viewport}.png")
            session.page.screenshot(path=p1)
            shots["wave1"] = p1
            start_run(session)
            fast_advance(session, 2700)
            hidden1 = session.snapshot()
            if hidden1["waveBanner"]["visible"] is not False or hidden1["waveBanner"]["rect"] is not None:
                raise AssertionError(f"{viewport}: wave 1 banner stayed visible: {hidden1['waveBanner']}")
            fingerprints["wave1"] = sample_backdrop_fingerprint(session, hidden1)

        with step(f"{viewport}: drafting overlay"):
            snap = fast_clear_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting after wave 1, got {snap['runPhase']}")
            fast_advance(session, 64)
            snap = session.snapshot()
            if snap["waveBanner"]["visible"] is not False:
                raise AssertionError(f"{viewport}: waveBanner visible during drafting")
            assert_layout_clean(session, snap)
            pd = str(outdir / f"draft-{viewport}.png")
            session.page.screenshot(path=pd)
            shots["draft"] = pd

        with step(f"{viewport}: wave 2 backdrop and banner"):
            pick_safe_draft_card(session)
            fast_advance(session, 220)
            snap2 = session.snapshot()
            assert_wave_ui_clean(
                session,
                snap2,
                expected_wave=2,
                expected_backdrop="silver_gate",
                expected_wave_text="Wave 2/3",
                expected_enemy_name="圣银重盾卫",
            )
            if len(snap2["uiRects"]["hudSplices"]) != 1:
                raise AssertionError(f"{viewport}: expected 1 splice badge, got {snap2['uiRects']['hudSplices']}")
            p2 = str(outdir / f"wave2-{viewport}.png")
            session.page.screenshot(path=p2)
            shots["wave2"] = p2
            fast_advance(session, 2700)
            hidden2 = session.snapshot()
            if hidden2["waveBanner"]["visible"] is not False:
                raise AssertionError(f"{viewport}: wave 2 banner stayed visible")
            fingerprints["wave2"] = sample_backdrop_fingerprint(session, hidden2)

        with step(f"{viewport}: clear wave 2"):
            snap = fast_clear_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting after wave 2, got {snap['runPhase']}")

        with step(f"{viewport}: wave 3 backdrop and banner"):
            pick_safe_draft_card(session)
            fast_advance(session, 220)
            snap3 = session.snapshot()
            assert_wave_ui_clean(
                session,
                snap3,
                expected_wave=3,
                expected_backdrop="gallows_square",
                expected_wave_text="BOSS",
                expected_enemy_name="断头台处刑官",
            )
            if len(snap3["uiRects"]["hudSplices"]) != 2:
                raise AssertionError(f"{viewport}: expected 2 splice badges, got {snap3['uiRects']['hudSplices']}")
            p3 = str(outdir / f"wave3-{viewport}.png")
            session.page.screenshot(path=p3)
            shots["wave3"] = p3
            fast_advance(session, 2700)
            hidden3 = session.snapshot()
            if hidden3["waveBanner"]["visible"] is not False:
                raise AssertionError(f"{viewport}: wave 3 banner stayed visible")
            fingerprints["wave3"] = sample_backdrop_fingerprint(session, hidden3)

        if (
            fingerprints["wave1"] == fingerprints["wave2"]
            or fingerprints["wave2"] == fingerprints["wave3"]
            or fingerprints["wave1"] == fingerprints["wave3"]
        ):
            raise AssertionError(f"{viewport}: wave backdrop fingerprints were not distinct: {fingerprints}")

        with step(f"{viewport}: clear wave 3 and capture end modal"):
            snap_end = fast_clear_wave(session, max_loops=140)
            if snap_end["runPhase"] not in ("victory", "defeat"):
                raise AssertionError(f"{viewport}: expected end runPhase, got {snap_end['runPhase']}")
            fast_advance(session, UNLOCK_WAIT_MS)
            snap_end = session.snapshot()
            assert_layout_clean(session, snap_end)
            if snap_end["waveBanner"]["visible"] is not False:
                raise AssertionError(f"{viewport}: waveBanner visible on end modal")
            pe = str(outdir / f"end-{viewport}.png")
            session.page.screenshot(path=pe)
            shots["end"] = pe

        session.verify_clean()
        return {
            "viewport": viewport,
            "shots": shots,
            "endRunPhase": snap_end["runPhase"],
            "equippedSplices": snap_end["equippedSplices"],
            "fingerprints": fingerprints,
        }
    finally:
        _safe_close_session(session)


def measure_draw_p95(viewport: str) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: drawP95 open"):
        session = harness.open_session(viewport=viewport, use_clock=False, seed=7, url_query=SHOT_QUERY)
    try:
        with step(f"{viewport}: drawP95 active frames"):
            start_run(session)
            samples: list[float] = [float(session.snapshot()["drawP95"])]
            fast_march_into_range(session, margin=10.0, max_turns=6)
            for _ in range(3):
                perform_chainsaw(session, cycles=5, step_ms=40)
                samples.append(float(session.snapshot()["drawP95"]))
            session.step(500)
            final = session.snapshot()
            samples.append(float(final["drawP95"]))
            session.verify_clean()
            return {
                "viewport": viewport,
                "drawP95Final": float(final["drawP95"]),
                "drawP95Max": max(samples),
            }
    finally:
        _safe_close_session(session)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("outdir", nargs="?", default=str(REPO_ROOT / "acceptance" / "m5-t5"))
    args = parser.parse_args()

    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    harness = get_harness()
    harness.ensure_ready(force_build=True)

    problems: list[str] = []
    report: dict[str, Any] = {"viewports": {}, "drawP95": {}}
    try:
        for viewport in ("desktop", "mobile"):
            report["viewports"][viewport] = run_viewport(viewport, outdir)
            perf = measure_draw_p95(viewport)
            report["drawP95"][viewport] = perf
            if perf["drawP95Final"] > DRAW_P95_LIMIT_MS or perf["drawP95Max"] > DRAW_P95_LIMIT_MS:
                problems.append(f"{viewport}: drawP95 exceeded {DRAW_P95_LIMIT_MS} ms ({perf})")
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        if harness.server is not None:
            harness.server.stop()
        os._exit(2)
    finally:
        signal.alarm(0)
        if not _timed_out:
            harness.shutdown()

    text = json.dumps(report, ensure_ascii=False, indent=2)
    (outdir / "report.json").write_text(text + "\n", encoding="utf-8")
    print(text)
    if problems:
        for p in problems:
            print(f"FAIL {p}", flush=True)
        return 1
    print("PASS all backdrop_m5_t5 checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
