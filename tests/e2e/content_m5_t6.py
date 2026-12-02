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
    perform_reverse_draw,
    pick_draft_card,
)
from .assertions import (
    assert_layout_clean,
    assert_rect_valid,
    rects_intersect,
)
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
UNLOCK_WAIT_MS = 1100
SHOT_QUERY = "?debug=1&hud=0"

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


def fast_clear_wave(session: TestSession, max_loops: int = 90) -> dict[str, Any]:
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
        if snap["heat"] >= 0.76 and snap["heat"] < snap["maxHeat"]:
            drv = fast_scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=32)
            drv.drag_frames(0.55, step_ms=40, keep_grabbed=False)
            continue
        drv = fast_scrub_to_T(session, 5.95, direction="shortest", keep_grabbed=True, step_ms=32)
        for _ in range(2):
            drv.drag_frames(2.25, step_ms=32, keep_grabbed=True)
            drv.drag_frames(-2.25, step_ms=32, keep_grabbed=True)
            cur = session.snapshot()
            en = cur.get("enemy")
            if (
                cur["runPhase"] != "playing"
                or cur["burnoutRemainingMs"] > 0
                or (en and en["phase"] in ("windup_melee", "windup_aoe"))
            ):
                break
            if cur["heat"] >= 0.76 and cur["heat"] < cur["maxHeat"]:
                drv.drag_frames(3.3, step_ms=32, keep_grabbed=True)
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


def press_point(session: TestSession, x: float, y: float) -> None:
    PointerDriver(session).tap_or_click(x, y)
    fast_advance(session, 32)


def assert_title_clean(session: TestSession, snap: dict[str, Any]) -> None:
    assert_layout_clean(session, snap)
    vp = snap["viewport"]
    w = float(vp["w"])
    bf_h = float(vp["bfH"])
    ui = snap["uiRects"]
    title_rect = ui.get("title")
    if title_rect is None:
        raise AssertionError("Expected uiRects.title to be non-null on title screen")
    assert_rect_valid("uiRects.title", title_rect, w, bf_h)
    for key in ("muteBtn", "hudWave", "hudHp"):
        if rects_intersect(title_rect, ui[key]):
            raise AssertionError(f"uiRects.title overlaps {key}: {title_rect} vs {ui[key]}")
    for idx, br in enumerate(ui.get("hudSplices") or []):
        if rects_intersect(title_rect, br):
            raise AssertionError(f"uiRects.title overlaps hudSplices[{idx}]: {title_rect} vs {br}")


def assert_tutorial_clean(session: TestSession, snap: dict[str, Any]) -> None:
    assert_layout_clean(session, snap)
    vp = snap["viewport"]
    w = float(vp["w"])
    bf_h = float(vp["bfH"])
    th = snap.get("tutorialHint")
    if not th or not th.get("visible") or th.get("rect") is None or th.get("skipRect") is None:
        raise AssertionError(f"Expected visible tutorialHint, got {th}")
    rect = th["rect"]
    skip_rect = th["skipRect"]
    assert_rect_valid("tutorialHint.rect", rect, w, bf_h)
    assert_rect_valid(
        "tutorialHint.skipRect",
        skip_rect,
        rect["x"] + rect["w"],
        rect["y"] + rect["h"],
        min_y=rect["y"],
    )
    ui = snap["uiRects"]
    for key in ("muteBtn", "hudWave", "hudHp"):
        if rects_intersect(rect, ui[key]):
            raise AssertionError(f"tutorialHint overlaps {key}: {rect} vs {ui[key]}")
    if ui.get("nameplate") and rects_intersect(rect, ui["nameplate"]):
        raise AssertionError(f"tutorialHint overlaps nameplate: {rect} vs {ui['nameplate']}")
    wb = snap.get("waveBanner")
    if wb and wb.get("visible") and wb.get("rect") and rects_intersect(rect, wb["rect"]):
        raise AssertionError(f"tutorialHint overlaps waveBanner: {rect} vs {wb['rect']}")


def wait_for_windup_and_parry(
    session: TestSession,
    viewport: str,
    enemy_id: str,
    outdir: Path,
    shots: dict[str, str],
) -> dict[str, Any]:
    windup_snap: dict[str, Any] | None = None
    for _ in range(180):
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            raise AssertionError(f"{viewport}: unexpected runPhase={snap['runPhase']} waiting for {enemy_id} windup")
        en = snap["enemy"]
        if en["id"] != enemy_id:
            raise AssertionError(f"{viewport}: expected enemy {enemy_id}, got {en['id']}")
        if en["phase"] in ("windup_melee", "windup_aoe"):
            dur = max(1.0, float(en["phaseDurationMs"]))
            if float(en["phaseElapsedMs"]) >= dur * 0.45:
                windup_snap = snap
                break
        if en["phase"] == "approaching" and en["x"] - snap["zombie"]["x"] > en["attackRangePx"] - 8.0:
            fast_march_into_range(session, margin=10.0, max_turns=2)
            continue
        fast_advance(session, 80)

    if windup_snap is None:
        raise AssertionError(f"{viewport}: {enemy_id} never entered windup_melee/windup_aoe")
    if windup_snap["enemyPose"]["id"] != "windup":
        raise AssertionError(f"{viewport}: {enemy_id} windup enemyPose={windup_snap['enemyPose']}")
    wp_path = str(outdir / f"pose-{enemy_id}-windup-{viewport}.png")
    session.page.screenshot(path=wp_path)
    shots[f"{enemy_id}_windup"] = wp_path

    if windup_snap["enemy"]["phase"] == "windup_aoe":
        drv = fast_scrub_to_T(session, 4.8, direction="shortest", keep_grabbed=True, step_ms=32)
        drv.drag_frames(-4.6, step_ms=32, keep_grabbed=False)
        fast_advance(session, 800)
        stunned_snap = session.snapshot()
    else:
        rem = max(0, int(round(windup_snap["enemy"]["phaseDurationMs"] - windup_snap["enemy"]["phaseElapsedMs"])))
        drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
        fast_advance(session, rem + 80)
        stunned_snap = session.snapshot()
        drv.up()

    if stunned_snap["enemyPose"]["id"] != "stunned":
        raise AssertionError(
            f"{viewport}: expected stunned pose for {enemy_id}, got phase={stunned_snap['enemy']['phase']} pose={stunned_snap['enemyPose']}"
        )
    st_path = str(outdir / f"pose-{enemy_id}-stunned-{viewport}.png")
    session.page.screenshot(path=st_path)
    shots[f"{enemy_id}_stunned"] = st_path
    return {
        "windup": {
            "enemyPhase": windup_snap["enemy"]["phase"],
            "enemyPose": windup_snap["enemyPose"],
        },
        "stunned": {
            "enemyPhase": stunned_snap["enemy"]["phase"],
            "enemyPose": stunned_snap["enemyPose"],
        },
    }


def brief_title_snap(snap: dict[str, Any]) -> dict[str, Any]:
    en = snap["enemy"]
    return {
        "runPhase": snap["runPhase"],
        "motorActive": snap["motorActive"],
        "theta": snap["theta"],
        "T": snap["T"],
        "elapsedActiveMs": snap["stats"]["elapsedActiveMs"],
        "zombieHp": snap["zombie"]["hp"],
        "zombieX": snap["zombie"]["x"],
        "enemyHp": en["hp"] if en else None,
        "enemyX": en["x"] if en else None,
        "enemyPhase": en["phase"] if en else None,
        "enemyPose": snap["enemyPose"],
        "zombiePose": snap["zombiePose"],
        "titleRect": snap["uiRects"]["title"],
        "tutorialVisible": snap["tutorialHint"]["visible"],
    }


def run_viewport(viewport: str, outdir: Path) -> dict[str, Any]:
    harness = get_harness()
    shots: dict[str, str] = {}
    with step(f"{viewport}: open on title"):
        session = harness.open_session(
            viewport=viewport,
            use_clock=True,
            seed=7,
            url_query=SHOT_QUERY,
            skip_title=False,
        )

    try:
        with step(f"{viewport}: verify title freezes battle and captures shot"):
            title_seq: list[dict[str, Any]] = []
            s0 = session.snapshot()
            title_seq.append(brief_title_snap(s0))
            assert_title_clean(session, s0)
            for wait_ms in (300, 400, 500):
                fast_advance(session, wait_ms)
                title_seq.append(brief_title_snap(session.snapshot()))

            for entry in title_seq:
                if entry["runPhase"] != "title" or entry["motorActive"] is not False:
                    raise AssertionError(f"{viewport}: title state drifted: {entry}")
                if entry["theta"] != s0["theta"] or entry["T"] != s0["T"]:
                    raise AssertionError(f"{viewport}: disc moved during title: {entry}")
                if entry["zombieX"] != s0["zombie"]["x"] or entry["enemyX"] != s0["enemy"]["x"]:
                    raise AssertionError(f"{viewport}: positions changed during title: {entry}")
                if entry["elapsedActiveMs"] != 0:
                    raise AssertionError(f"{viewport}: elapsedActiveMs advanced during title: {entry}")
                if entry["tutorialVisible"] is not False:
                    raise AssertionError(f"{viewport}: tutorial visible during title: {entry}")

            session.page.keyboard.press("m")
            fast_advance(session, 32)
            muted_title = session.snapshot()
            if muted_title["runPhase"] != "title" or muted_title["audioMuted"] is not True:
                raise AssertionError(f"{viewport}: M key on title failed: {muted_title['runPhase']} {muted_title['audioMuted']}")
            mute_btn = muted_title["uiRects"]["muteBtn"]
            press_point(session, mute_btn["x"] + mute_btn["w"] / 2.0, mute_btn["y"] + mute_btn["h"] / 2.0)
            unmuted_title = session.snapshot()
            if unmuted_title["runPhase"] != "title" or unmuted_title["audioMuted"] is not False:
                raise AssertionError(f"{viewport}: muteBtn click left title or did not unmute")

            t_path = str(outdir / f"title-{viewport}.png")
            session.page.screenshot(path=t_path)
            shots["title"] = t_path

        with step(f"{viewport}: start from title and capture tutorial 3 steps + skip"):
            session.dismiss_title()
            fast_advance(session, 220)
            step1 = session.snapshot()
            if step1["runPhase"] != "playing":
                raise AssertionError(f"{viewport}: expected playing after title, got {step1['runPhase']}")
            if step1["uiRects"]["title"] is not None:
                raise AssertionError(f"{viewport}: uiRects.title still non-null in playing")
            assert_tutorial_clean(session, step1)
            if step1["tutorialHint"]["step"] != "scratch":
                raise AssertionError(f"{viewport}: expected tutorial step 'scratch', got {step1['tutorialHint']}")
            p_s1 = str(outdir / f"tutorial-step1-scratch-{viewport}.png")
            session.page.screenshot(path=p_s1)
            shots["tutorial_step1"] = p_s1

            drv = fast_scrub_to_T(session, 0.4, direction="shortest", keep_grabbed=True, step_ms=32)
            drv.drag_frames(3.8, step_ms=32, keep_grabbed=False)
            fast_advance(session, 64)
            step2 = session.snapshot()
            assert_tutorial_clean(session, step2)
            if step2["tutorialHint"]["step"] != "parry":
                raise AssertionError(f"{viewport}: expected tutorial step 'parry', got {step2['tutorialHint']}")
            p_s2 = str(outdir / f"tutorial-step2-parry-{viewport}.png")
            session.page.screenshot(path=p_s2)
            shots["tutorial_step2"] = p_s2

            pen_poses = wait_for_windup_and_parry(session, viewport, "penitent", outdir, shots)
            step3 = session.snapshot()
            assert_tutorial_clean(session, step3)
            if step3["tutorialHint"]["step"] != "rip":
                raise AssertionError(f"{viewport}: expected tutorial step 'rip', got {step3['tutorialHint']}")
            p_s3 = str(outdir / f"tutorial-step3-rip-{viewport}.png")
            session.page.screenshot(path=p_s3)
            shots["tutorial_step3"] = p_s3

            skip_r = step3["tutorialHint"]["skipRect"]
            elapsed_before_skip = step3["stats"]["elapsedActiveMs"]
            press_point(session, skip_r["x"] + skip_r["w"] / 2.0, skip_r["y"] + skip_r["h"] / 2.0)
            fast_advance(session, 160)
            after_skip = session.snapshot()
            if after_skip["runPhase"] != "playing":
                raise AssertionError(f"{viewport}: skip altered runPhase={after_skip['runPhase']}")
            if after_skip["tutorialHint"]["visible"] is not False or after_skip["tutorialHint"]["skipped"] is not True:
                raise AssertionError(f"{viewport}: tutorial did not hide/mark skipped: {after_skip['tutorialHint']}")
            if after_skip["stats"]["elapsedActiveMs"] <= elapsed_before_skip:
                raise AssertionError(f"{viewport}: elapsedActiveMs paused after skip")
            assert_layout_clean(session, after_skip)
            p_skip = str(outdir / f"tutorial-skipped-{viewport}.png")
            session.page.screenshot(path=p_skip)
            shots["tutorial_skipped"] = p_skip

        with step(f"{viewport}: clear wave 1 -> wave 2 shield_knight poses"):
            snap = fast_clear_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting after wave 1, got {snap['runPhase']}")
            pick_safe_draft_card(session)
            fast_advance(session, 200)
            sk_poses = wait_for_windup_and_parry(session, viewport, "shield_knight", outdir, shots)

        with step(f"{viewport}: clear wave 2 -> wave 3 executioner poses"):
            snap = fast_clear_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting after wave 2, got {snap['runPhase']}")
            pick_safe_draft_card(session)
            fast_advance(session, 200)
            ex_poses = wait_for_windup_and_parry(session, viewport, "executioner", outdir, shots)

        with step(f"{viewport}: victory pose and restart sequence (no return to title)"):
            snap_end = fast_clear_wave(session, max_loops=140)
            if snap_end["runPhase"] != "victory":
                raise AssertionError(f"{viewport}: expected victory, got {snap_end['runPhase']}")
            fast_advance(session, 220)
            vic = session.snapshot()
            if vic["zombiePose"]["id"] != "victory":
                raise AssertionError(f"{viewport}: expected zombiePose='victory', got {vic['zombiePose']}")
            assert_layout_clean(session, vic)
            p_vic = str(outdir / f"zombie-victory-{viewport}.png")
            session.page.screenshot(path=p_vic)
            shots["zombie_victory"] = p_vic

            fast_advance(session, UNLOCK_WAIT_MS)
            unlocked = session.snapshot()
            btn = unlocked["uiRects"]["restartBtn"]
            if not btn:
                raise AssertionError(f"{viewport}: restartBtn missing after victory")
            press_point(session, btn["x"] + btn["w"] / 2.0, btn["y"] + btn["h"] / 2.0)

            restart_seq: list[dict[str, Any]] = []
            for ms in (0, 250, 250):
                if ms > 0:
                    fast_advance(session, ms)
                rs = session.snapshot()
                restart_seq.append(
                    {
                        "runPhase": rs["runPhase"],
                        "wave": rs["wave"],
                        "titleRect": rs["uiRects"]["title"],
                        "tutorialVisible": rs["tutorialHint"]["visible"],
                        "motorActive": rs["motorActive"],
                        "theta": rs["theta"],
                        "elapsedActiveMs": rs["stats"]["elapsedActiveMs"],
                    }
                )
                if rs["runPhase"] != "playing":
                    raise AssertionError(f"{viewport}: restart returned to {rs['runPhase']} instead of playing")
                if rs["uiRects"]["title"] is not None:
                    raise AssertionError(f"{viewport}: uiRects.title appeared after restart")
                if rs["tutorialHint"]["visible"] is not False:
                    raise AssertionError(f"{viewport}: tutorial reappeared on 2nd run")

        with step(f"{viewport}: defeat pose and restart check"):
            fast_march_into_range(session, margin=10.0, max_turns=4)
            hold_drv = fast_scrub_to_T(session, 1.0, direction="shortest", keep_grabbed=True, step_ms=32)
            for _ in range(85):
                cur = session.snapshot()
                if cur["runPhase"] == "defeat":
                    break
                if cur["runPhase"] != "playing":
                    raise AssertionError(f"{viewport}: unexpected runPhase={cur['runPhase']} while awaiting defeat")
                fast_advance(session, 500)
            else:
                raise AssertionError(f"{viewport}: zombie did not reach defeat within 42.5s")
            hold_drv.up()
            fast_advance(session, 520)
            def_snap = session.snapshot()
            if def_snap["zombiePose"]["id"] != "defeat":
                raise AssertionError(f"{viewport}: expected zombiePose='defeat', got {def_snap['zombiePose']}")
            assert_layout_clean(session, def_snap)
            p_def = str(outdir / f"zombie-defeat-{viewport}.png")
            session.page.screenshot(path=p_def)
            shots["zombie_defeat"] = p_def

            fast_advance(session, UNLOCK_WAIT_MS)
            btn_def = session.snapshot()["uiRects"]["restartBtn"]
            if not btn_def:
                raise AssertionError(f"{viewport}: restartBtn missing after defeat")
            press_point(session, btn_def["x"] + btn_def["w"] / 2.0, btn_def["y"] + btn_def["h"] / 2.0)
            after_def_restart = session.snapshot()
            if after_def_restart["runPhase"] != "playing" or after_def_restart["uiRects"]["title"] is not None:
                raise AssertionError(f"{viewport}: defeat restart went to {after_def_restart['runPhase']}")

        session.verify_clean()
    finally:
        _safe_close_session(session)

    with step(f"{viewport}: verify Enter/Space title start, audio, and full 3-step tutorial completion"):
        rt = harness.open_session(
            viewport=viewport,
            use_clock=False,
            seed=7,
            url_query=SHOT_QUERY,
            skip_title=False,
        )
        try:
            rt_title = rt.snapshot()
            if rt_title["runPhase"] != "title" or rt_title["motorActive"] is not False:
                raise AssertionError(f"{viewport}: realtime session did not open on title")
            rt.page.keyboard.press("Enter" if viewport == "desktop" else " ")
            rt.step(180)
            rt_play = rt.snapshot()
            if rt_play["runPhase"] != "playing" or rt_play["motorActive"] is not True:
                raise AssertionError(f"{viewport}: key start failed: {rt_play['runPhase']} motor={rt_play['motorActive']}")
            if rt_play["audioState"] != "running":
                raise AssertionError(f"{viewport}: audio did not start on title exit: {rt_play['audioState']}")
            if rt_play["theta"] <= rt_title["theta"]:
                raise AssertionError(f"{viewport}: motor did not rotate disc after title exit")

            rt.page.evaluate(
                "(p) => window.__nj.inject(p)",
                {
                    "actions": [
                        {
                            "type": "slash",
                            "time": 0,
                            "baseDamage": 12,
                            "isCrit": False,
                            "isRanged": False,
                            "shattersShield": False,
                        }
                    ],
                    "feedbacks": [],
                },
            )
            if rt.snapshot()["tutorialHint"]["step"] != "parry":
                raise AssertionError(f"{viewport}: tutorial step 1 did not advance on slash")
            rt.page.evaluate(
                "(p) => window.__nj.inject(p)",
                {"actions": [], "feedbacks": [{"type": "perfect_parry", "heatDelta": -0.3}]},
            )
            if rt.snapshot()["tutorialHint"]["step"] != "rip":
                raise AssertionError(f"{viewport}: tutorial step 2 did not advance on parry")
            perform_reverse_draw(rt)
            done_tut = rt.snapshot()["tutorialHint"]
            if done_tut["visible"] is not False or done_tut["completed"] is not True or done_tut["skipped"] is not False:
                raise AssertionError(f"{viewport}: tutorial step 3 did not complete via reverse draw: {done_tut}")
            rt.verify_clean()
        finally:
            _safe_close_session(rt)

    return {
        "viewport": viewport,
        "shots": shots,
        "titleSequence": title_seq,
        "restartSequence": restart_seq,
        "poses": {
            "penitent": pen_poses,
            "shield_knight": sk_poses,
            "executioner": ex_poses,
            "zombieVictory": vic["zombiePose"],
            "zombieDefeat": def_snap["zombiePose"],
        },
        "realtimeAudioState": rt_play["audioState"],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("outdir", nargs="?", default=str(REPO_ROOT / "acceptance" / "m5-t6"))
    args = parser.parse_args()

    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    harness = get_harness()
    harness.ensure_ready(force_build=True)

    report: dict[str, Any] = {"viewports": {}}
    try:
        for viewport in ("desktop", "mobile"):
            report["viewports"][viewport] = run_viewport(viewport, outdir)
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
    print("PASS all content_m5_t6 checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
