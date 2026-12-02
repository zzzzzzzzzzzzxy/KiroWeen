from __future__ import annotations

import argparse
import contextlib
import json
import math
import os
import signal
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tests.e2e.actions import (
        FastPointer,
        PointerDriver,
        fast_advance,
        fast_clear_wave,
        fast_march_into_range,
        fast_scrub_to_T,
        perform_cleave,
        pick_draft_card,
    )
    from tests.e2e.assertions import (
        assert_layout_clean,
        assert_main_stats_complete,
        assert_title_clean,
        assert_tutorial_clean,
    )
    from tests.e2e.harness import BrowserHarness, REPO_ROOT, TestSession, get_harness
else:
    from .actions import (
        FastPointer,
        PointerDriver,
        fast_advance,
        fast_clear_wave,
        fast_march_into_range,
        fast_scrub_to_T,
        perform_cleave,
        pick_draft_card,
    )
    from .assertions import (
        assert_layout_clean,
        assert_main_stats_complete,
        assert_title_clean,
        assert_tutorial_clean,
    )
    from .harness import BrowserHarness, REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
SCRIPT_LIMIT_S = 300
TOTAL_LIMIT_S = 900
SHOT_QUERY = "?debug=1&hud=0"
UNLOCK_WAIT_MS = 1100

TICKET_SCRIPTS: tuple[tuple[str, str], ...] = (
    ("screenshots_m3_t3", "tests.e2e.screenshots_m3_t3"),
    ("sfx_m4_t4", "tests.e2e.sfx_m4_t4"),
    ("vfx_m4_t5", "tests.e2e.vfx_m4_t5"),
    ("restart_m4_t6", "tests.e2e.restart_m4_t6"),
    ("clip_m5_t3", "tests.e2e.clip_m5_t3"),
    ("model_m5_t4", "tests.e2e.model_m5_t4"),
    ("backdrop_m5_t5", "tests.e2e.backdrop_m5_t5"),
    ("content_m5_t6", "tests.e2e.content_m5_t6"),
    ("feel_m5_t8", "tests.e2e.feel_m5_t8"),
)

_RUN_STARTED = time.monotonic()
_ACTIVE_TIMED_OUT = False


class StepTimeout(Exception):
    pass


def _on_alarm(signum: int, frame: Any) -> None:
    global _ACTIVE_TIMED_OUT
    _ACTIVE_TIMED_OUT = True
    raise StepTimeout("step exceeded 60s time limit")


def _remaining_total_s() -> float:
    return TOTAL_LIMIT_S - (time.monotonic() - _RUN_STARTED)


@contextlib.contextmanager
def step(name: str, limit_s: int = STEP_LIMIT_S) -> Iterator[None]:
    rem = _remaining_total_s()
    if rem <= 0:
        raise StepTimeout(f"overall 15m limit exceeded before step '{name}'")
    budget = max(1, min(limit_s, int(math.ceil(rem))))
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
    if session is None or _ACTIVE_TIMED_OUT:
        return
    session.close()


def _tap_or_click_rect(session: TestSession, rect: dict[str, Any], advance_ms: int = 32) -> None:
    x = float(rect["x"]) + float(rect["w"]) / 2.0
    y = float(rect["y"]) + float(rect["h"]) / 2.0
    PointerDriver(session).tap_or_click(x, y)
    fast_advance(session, advance_ms)


def _pick_preferred_splice(session: TestSession) -> tuple[str, dict[str, Any]]:
    snap = session.snapshot()
    choices = snap.get("draftChoices") or []
    preferred = (
        "double_edge_saw",
        "superconduct_oil",
        "barbed_soul_hook",
        "charged_iron_maiden",
        "recoil_spring_boots",
        "seam_arc_splice",
    )
    offered_ids = [c["id"] for c in choices]
    for sid in preferred:
        if sid in offered_ids:
            after = pick_draft_card(session, patch_id=sid)
            return sid, after
    after = pick_draft_card(session, index=0)
    return offered_ids[0], after


def _perform_perfect_parry(session: TestSession) -> dict[str, Any]:
    snap = session.snapshot()
    before_parries = int(snap["stats"]["parries"])
    fast_march_into_range(session, margin=10.0, max_turns=4)
    for _ in range(90):
        cur = session.snapshot()
        if cur["runPhase"] != "playing":
            return cur
        if int(cur["stats"]["parries"]) > before_parries:
            return cur
        en = cur.get("enemy")
        if not en:
            fast_advance(session, 40)
            continue
        if en["phase"] == "windup_melee":
            rem = max(0, int(round(en["phaseDurationMs"] - en["phaseElapsedMs"])))
            drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, rem + 80)
            drv.up()
            after = session.snapshot()
            if int(after["stats"]["parries"]) > before_parries:
                return after
            continue
        if en["phase"] == "approaching":
            fast_march_into_range(session, margin=10.0, max_turns=2)
            fast_advance(session, 160)
            continue
        fast_advance(session, 120)
    raise AssertionError("Failed to trigger perfect_parry within expected window")


def _perform_rip_hit(session: TestSession) -> dict[str, Any]:
    snap = session.snapshot()
    before_rips = int(snap["stats"]["rips"])
    fast_march_into_range(session, margin=10.0, max_turns=4)
    if session.snapshot()["burnoutRemainingMs"] > 0:
        fast_advance(session, int(session.snapshot()["burnoutRemainingMs"]) + 80)
    drv = fast_scrub_to_T(session, 6.6, direction="shortest", keep_grabbed=True, step_ms=32)
    fast_scrub_to_T(session, 8.05, direction="cw", keep_grabbed=True, step_ms=32, ptr=drv)
    fast_scrub_to_T(session, 5.95, direction="ccw", keep_grabbed=False, step_ms=32, ptr=drv)
    after = session.snapshot()
    if int(after["stats"]["rips"]) <= before_rips:
        raise AssertionError(f"Expected stats.rips > {before_rips}, got {after['stats']}")
    return after


def _perform_overload_hit(session: TestSession) -> dict[str, Any]:
    snap = session.snapshot()
    before_overloads = int(snap["stats"]["overloads"])
    for _ in range(3):
        cur = session.snapshot()
        if cur["runPhase"] != "playing":
            return cur
        if cur["burnoutRemainingMs"] > 0:
            fast_advance(session, int(cur["burnoutRemainingMs"]) + 80)
        drv = fast_scrub_to_T(session, 8.20, direction="shortest", keep_grabbed=True, step_ms=32)
        for idx in range(30):
            s = session.snapshot()
            if s["burnoutRemainingMs"] > 0 or s["runPhase"] != "playing":
                break
            if s["heat"] >= 0.76 and s["heat"] < s["maxHeat"]:
                break
            sign = 1.0 if idx % 2 == 0 else -1.0
            drv.drag_frames(sign * 0.6, step_ms=16, keep_grabbed=True)
        cur = session.snapshot()
        if cur["burnoutRemainingMs"] > 0:
            drv.up()
            continue
        if cur["heat"] >= 0.755 and cur["heat"] < cur["maxHeat"]:
            fast_scrub_to_T(session, 9.25, direction="cw", keep_grabbed=False, step_ms=32, ptr=drv)
        else:
            drv.up()
        after = session.snapshot()
        if int(after["stats"]["overloads"]) > before_overloads:
            return after
    raise AssertionError("Failed to trigger overload within 3 attempts")


def flow_main(harness: BrowserHarness, viewport: str, outdir: Path) -> tuple[dict[str, Any], list[str]]:
    shots: list[str] = []
    session: TestSession | None = None
    try:
        with step(f"{viewport}:main_flow: open"):
            session = harness.open_session(
                viewport=viewport,
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            fast_advance(session, 160)
            snap = session.snapshot()
            if snap["runPhase"] != "playing" or snap["wave"] != 1:
                raise AssertionError(f"Expected playing wave 1, got {snap['runPhase']} wave={snap['wave']}")

        with step(f"{viewport}:main_flow: wave 1 parry, rip, overload, and clear"):
            _perform_perfect_parry(session)
            _perform_rip_hit(session)
            _perform_overload_hit(session)
            snap = fast_clear_wave(session, max_loops=140)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"Expected drafting after wave 1, got {snap['runPhase']}")
            fast_advance(session, 64)
            snap = session.snapshot()
            assert_layout_clean(session, snap)
            p_draft = outdir / f"main-draft1-{viewport}.png"
            session.page.screenshot(path=str(p_draft))
            shots.append(p_draft.name)
            pick1, snap = _pick_preferred_splice(session)
            if snap["runPhase"] != "playing" or snap["wave"] != 2:
                raise AssertionError(f"Expected playing wave 2 after pick 1, got {snap['runPhase']} wave={snap['wave']}")

        with step(f"{viewport}:main_flow: wave 2 clear and pick 2"):
            snap = fast_clear_wave(session, max_loops=140)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"Expected drafting after wave 2, got {snap['runPhase']}")
            fast_advance(session, 64)
            assert_layout_clean(session)
            pick2, snap = _pick_preferred_splice(session)
            if snap["runPhase"] != "playing" or snap["wave"] != 3:
                raise AssertionError(f"Expected playing wave 3 after pick 2, got {snap['runPhase']} wave={snap['wave']}")

        with step(f"{viewport}:main_flow: wave 3 boss battle and victory"):
            fast_advance(session, 240)
            boss_snap = session.snapshot()
            if boss_snap["enemy"]["id"] != "executioner":
                raise AssertionError(f"Expected executioner in wave 3, got {boss_snap['enemy']['id']}")
            assert_layout_clean(session, boss_snap)
            p_boss = outdir / f"main-boss-{viewport}.png"
            session.page.screenshot(path=str(p_boss))
            shots.append(p_boss.name)

            snap_end = fast_clear_wave(session, max_loops=180)
            if snap_end["runPhase"] != "victory":
                raise AssertionError(f"Expected victory after wave 3, got {snap_end['runPhase']}")
            fast_advance(session, UNLOCK_WAIT_MS)
            victory_snap = session.snapshot()
            assert_layout_clean(session, victory_snap)
            stats = assert_main_stats_complete(victory_snap, f"{viewport}:main_flow")
            if victory_snap["stats"]["restartUnlocked"] is not True:
                raise AssertionError(f"Expected restartUnlocked=true, got {victory_snap['stats']}")
            p_victory = outdir / f"main-victory-{viewport}.png"
            session.page.screenshot(path=str(p_victory))
            shots.append(p_victory.name)

        with step(f"{viewport}:main_flow: restart and play second run"):
            btn = victory_snap["uiRects"]["restartBtn"]
            if btn is None:
                raise AssertionError("restartBtn missing on victory modal")
            _tap_or_click_rect(session, btn)
            fresh = session.snapshot()
            if fresh["runPhase"] != "playing" or fresh["wave"] != 1:
                raise AssertionError(f"Expected fresh playing wave 1 after restart, got {fresh['runPhase']} wave={fresh['wave']}")
            if fresh["uiRects"]["title"] is not None:
                raise AssertionError("Title screen reappeared on restart")
            if fresh["equippedSplices"] != [] or fresh["zombie"]["hp"] != 100:
                raise AssertionError(f"Restart did not reset run state: {fresh['equippedSplices']} hp={fresh['zombie']['hp']}")
            if fresh["stats"]["creditShown"] is not False or fresh["stats"]["maxStreak"] != 0:
                raise AssertionError(f"Restart did not reset stats: {fresh['stats']}")
            fast_advance(session, 1000)
            fast_march_into_range(session, margin=10.0, max_turns=3)
            drv = fast_scrub_to_T(session, 6.75, direction="shortest", keep_grabbed=True, step_ms=32)
            drv.drag_frames(0.55, step_ms=32, keep_grabbed=False)
            playing2 = session.snapshot()
            if playing2["runPhase"] != "playing" or playing2["stats"]["elapsedActiveMs"] <= 900:
                raise AssertionError(f"Second run did not advance cleanly: {playing2['stats']}")
            if playing2["theta"] == fresh["theta"]:
                raise AssertionError("Disc theta stayed unchanged in second run")
            assert_layout_clean(session, playing2)
            p_restarted = outdir / f"main-restarted-{viewport}.png"
            session.page.screenshot(path=str(p_restarted))
            shots.append(p_restarted.name)

        session.verify_clean()
        return {
            "pickedSplices": [pick1, pick2],
            "stats": stats,
            "creditShown": True,
            "secondRunElapsedMs": playing2["stats"]["elapsedActiveMs"],
        }, shots
    finally:
        _safe_close_session(session)


def flow_defeat(harness: BrowserHarness, viewport: str, outdir: Path) -> tuple[dict[str, Any], list[str]]:
    shots: list[str] = []
    session: TestSession | None = None
    try:
        with step(f"{viewport}:defeat: open and engage"):
            session = harness.open_session(
                viewport=viewport,
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            fast_march_into_range(session, margin=10.0, max_turns=4)

        with step(f"{viewport}:defeat: hold non-parry until hp reaches zero"):
            drv = fast_scrub_to_T(session, 1.0, direction="shortest", keep_grabbed=True, step_ms=32)
            waited_ms = 0
            while waited_ms < 60000:
                cur = session.snapshot()
                if cur["runPhase"] == "defeat":
                    break
                if cur["runPhase"] != "playing":
                    raise AssertionError(f"Unexpected runPhase={cur['runPhase']} during defeat flow")
                fast_advance(session, 200)
                waited_ms += 200
            else:
                raise AssertionError("Zombie did not reach defeat within 60000 ms")
            drv.up()
            fast_advance(session, UNLOCK_WAIT_MS)
            snap = session.snapshot()
            if snap["runPhase"] != "defeat" or snap["zombie"]["hp"] != 0:
                raise AssertionError(f"Expected defeat hp=0, got {snap['runPhase']} hp={snap['zombie']['hp']}")
            if snap["stats"]["creditShown"] is not True or snap["stats"]["restartUnlocked"] is not True:
                raise AssertionError(f"Expected creditShown & restartUnlocked true, got {snap['stats']}")
            assert_layout_clean(session, snap)
            p_defeat = outdir / f"defeat-{viewport}.png"
            session.page.screenshot(path=str(p_defeat))
            shots.append(p_defeat.name)

        session.verify_clean()
        return {
            "wave": snap["wave"],
            "zombieHp": snap["zombie"]["hp"],
            "elapsedActiveMs": snap["stats"]["elapsedActiveMs"],
            "creditShown": snap["stats"]["creditShown"],
        }, shots
    finally:
        _safe_close_session(session)


def _sample_real_peaks(session: TestSession, duration_ms: int, interval_ms: int = 50) -> list[float]:
    peaks: list[float] = []
    elapsed = 0
    while elapsed < duration_ms:
        val = session.snapshot()["peakDbfs"]
        peaks.append(float("-inf") if val is None else float(val))
        step_ms = min(interval_ms, duration_ms - elapsed)
        session.step(step_ms)
        elapsed += step_ms
    return peaks


def flow_mute_all(harness: BrowserHarness, viewport: str, outdir: Path) -> tuple[dict[str, Any], list[str]]:
    shots: list[str] = []
    session: TestSession | None = None
    try:
        with step(f"{viewport}:mute_all: start real audio"):
            session = harness.open_session(
                viewport=viewport,
                use_clock=False,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            session.verify_audio_asset_loaded()
            session.verify_worklet_asset_loaded()
            unmuted_peaks: list[float] = []
            for _ in range(18):
                session.step(150)
                snap = session.snapshot()
                val = snap["peakDbfs"]
                if val is not None and not math.isinf(float(val)):
                    unmuted_peaks.append(float(val))
                    if snap["audioState"] == "running" and len(unmuted_peaks) >= 3:
                        break
            snap = session.snapshot()
            if snap["audioState"] != "running" or snap["audioMuted"] is not False:
                raise AssertionError(f"Expected running unmuted audio, got {snap['audioState']} muted={snap['audioMuted']}")
            if not unmuted_peaks or max(unmuted_peaks) >= 0.0:
                raise AssertionError(f"Expected finite unmuted peakDbfs < 0, got {unmuted_peaks}")

        with step(f"{viewport}:mute_all: mute silences music and sfx"):
            _tap_or_click_rect(session, snap["uiRects"]["muteBtn"], advance_ms=64)
            muted_snap = session.snapshot()
            if muted_snap["audioMuted"] is not True:
                raise AssertionError("Mute button did not set audioMuted=true")
            session.step(1250)
            perform_cleave(session)
            muted_peaks = _sample_real_peaks(session, 700, interval_ms=50)
            if not all(math.isinf(p) and p < 0 for p in muted_peaks):
                raise AssertionError(f"Expected silent peakDbfs while muted, got {muted_peaks}")
            assert_layout_clean(session)
            p_muted = outdir / f"mute-muted-{viewport}.png"
            session.page.screenshot(path=str(p_muted))
            shots.append(p_muted.name)

        with step(f"{viewport}:mute_all: unmute restores audio"):
            session.page.keyboard.press("m")
            session.step(300)
            resumed_snap = session.snapshot()
            if resumed_snap["audioMuted"] is not False:
                raise AssertionError("M key did not restore audioMuted=false")
            perform_cleave(session)
            resumed_peaks = _sample_real_peaks(session, 900, interval_ms=50)
            finite_resumed = [p for p in resumed_peaks if not math.isinf(p)]
            if not finite_resumed or max(finite_resumed) >= 0.0:
                raise AssertionError(f"Expected non-silent peakDbfs < 0 after unmute, got {resumed_peaks}")
            assert_layout_clean(session)
            p_unmuted = outdir / f"mute-unmuted-{viewport}.png"
            session.page.screenshot(path=str(p_unmuted))
            shots.append(p_unmuted.name)

        session.verify_clean()
        return {
            "unmutedPeakMaxDbfs": round(max(unmuted_peaks), 3),
            "mutedAllSilent": True,
            "resumedPeakMaxDbfs": round(max(finite_resumed), 3),
        }, shots
    finally:
        _safe_close_session(session)


def flow_burnout_recovery(harness: BrowserHarness, viewport: str, outdir: Path) -> tuple[dict[str, Any], list[str]]:
    shots: list[str] = []
    session: TestSession | None = None
    try:
        with step(f"{viewport}:burnout_recovery: overheat into burnout"):
            session = harness.open_session(
                viewport=viewport,
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            session.dismiss_title()
            fast_march_into_range(session, margin=10.0, max_turns=4)
            drv = fast_scrub_to_T(session, 7.35, direction="shortest", keep_grabbed=True, step_ms=32)
            for idx in range(30):
                cur = session.snapshot()
                if cur["burnoutActive"] and cur["burnoutRemainingMs"] > 0:
                    break
                sign = 1.0 if idx % 2 == 0 else -1.0
                drv.drag_frames(sign * 1.1, step_ms=16, keep_grabbed=True)
            fast_advance(session, 48)
            burned = session.snapshot()
            if not burned["burnoutActive"] or burned["burnoutRemainingMs"] <= 0:
                raise AssertionError(f"Failed to enter burnout: {burned['heat']} rem={burned['burnoutRemainingMs']}")
            if int(burned["actionCounts"]["burnout"]) < 1:
                raise AssertionError(f"Expected burnout action count >= 1, got {burned['actionCounts']}")
            if int(burned["vfxCounts"]["smokeParticles"]) < 1:
                raise AssertionError(f"Expected smokeParticles > 0 during burnout, got {burned['vfxCounts']}")
            assert_layout_clean(session, burned)

        with step(f"{viewport}:burnout_recovery: verify attack lockout and move freedom"):
            pre_slash = int(burned["actionCounts"]["slash"])
            pre_saw = int(burned["actionCounts"]["saw"])
            pre_rip = int(burned["actionCounts"]["rip"])
            pre_hp = int(burned["enemy"]["hp"])
            pre_x = float(burned["zombie"]["x"])

            fast_scrub_to_T(session, 6.6, direction="shortest", keep_grabbed=True, step_ms=24, ptr=drv)
            drv.drag_frames(1.4, step_ms=32, keep_grabbed=True)
            drv.drag_frames(-1.9, step_ms=32, keep_grabbed=True)
            during = session.snapshot()
            if not during["burnoutActive"]:
                raise AssertionError("Burnout ended before lockout check completed")
            if (
                int(during["actionCounts"]["slash"]) != pre_slash
                or int(during["actionCounts"]["saw"]) != pre_saw
                or int(during["actionCounts"]["rip"]) != pre_rip
                or int(during["enemy"]["hp"]) != pre_hp
            ):
                raise AssertionError(f"Attack leaked during burnout: {during['actionCounts']} hp={during['enemy']['hp']}")
            p_burn = outdir / f"burnout-active-{viewport}.png"
            session.page.screenshot(path=str(p_burn))
            shots.append(p_burn.name)

            fast_scrub_to_T(session, 4.5, direction="shortest", keep_grabbed=True, step_ms=24, ptr=drv)
            drv.drag_frames(-3.0, step_ms=24, keep_grabbed=True)
            moved = session.snapshot()
            if moved["zombie"]["x"] >= pre_x - 1.0:
                raise AssertionError(f"Zombie could not retreat during burnout: {pre_x} -> {moved['zombie']['x']}")

        with step(f"{viewport}:burnout_recovery: recover and strike"):
            rem_ms = int(math.ceil(float(session.snapshot()["burnoutRemainingMs"])))
            fast_advance(session, max(100, rem_ms + 160))
            drv.up()
            recovered = session.snapshot()
            if recovered["burnoutActive"] is not False or recovered["burnoutRemainingMs"] != 0:
                raise AssertionError(f"Burnout did not clear: {recovered['burnoutRemainingMs']}")
            if recovered["heat"] >= 0.1:
                raise AssertionError(f"Expected heat reset near 0 after burnout, got {recovered['heat']}")

            fast_march_into_range(session, margin=10.0, max_turns=4)
            drv2 = fast_scrub_to_T(session, 6.75, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, 280)
            before_rec = session.snapshot()
            before_rec_slash = int(before_rec["actionCounts"]["slash"])
            before_rec_hp = int(before_rec["enemy"]["hp"])
            drv2.drag_frames(0.55, step_ms=32, keep_grabbed=False)
            struck = session.snapshot()
            if int(struck["actionCounts"]["slash"]) <= before_rec_slash or int(struck["enemy"]["hp"]) >= before_rec_hp:
                raise AssertionError(
                    f"Recovered slash did not deal damage: {before_rec_slash}->{struck['actionCounts']['slash']} hp {before_rec_hp}->{struck['enemy']['hp']}"
                )
            assert_layout_clean(session, struck)
            p_rec = outdir / f"burnout-recovered-{viewport}.png"
            session.page.screenshot(path=str(p_rec))
            shots.append(p_rec.name)

        session.verify_clean()
        return {
            "smokeParticlesDuringBurnout": burned["vfxCounts"]["smokeParticles"],
            "movedDuringBurnoutPx": round(pre_x - moved["zombie"]["x"], 2),
            "recoveredSlashDamage": before_rec_hp - int(struck["enemy"]["hp"]),
        }, shots
    finally:
        _safe_close_session(session)


def flow_title_tutorial_skip(harness: BrowserHarness, viewport: str, outdir: Path) -> tuple[dict[str, Any], list[str]]:
    shots: list[str] = []
    session: TestSession | None = None
    try:
        with step(f"{viewport}:title_and_tutorial_skip: title freeze and mute"):
            session = harness.open_session(
                viewport=viewport,
                use_clock=True,
                seed=7,
                url_query=SHOT_QUERY,
                skip_title=False,
            )
            s0 = session.snapshot()
            if s0["runPhase"] != "title" or s0["motorActive"] is not False:
                raise AssertionError(f"Expected title phase with idle motor, got {s0['runPhase']} motor={s0['motorActive']}")
            if s0["tutorialHint"]["visible"] is not False or s0["stats"]["elapsedActiveMs"] != 0:
                raise AssertionError("Tutorial or active timer ran on title")
            assert_title_clean(session, s0)

            fast_advance(session, 600)
            s1 = session.snapshot()
            if (
                s1["theta"] != s0["theta"]
                or s1["T"] != s0["T"]
                or s1["zombie"]["x"] != s0["zombie"]["x"]
                or s1["enemy"]["x"] != s0["enemy"]["x"]
                or s1["stats"]["elapsedActiveMs"] != 0
            ):
                raise AssertionError("Battle or turntable moved during title")

            session.page.keyboard.press("m")
            fast_advance(session, 32)
            if session.snapshot()["runPhase"] != "title" or session.snapshot()["audioMuted"] is not True:
                raise AssertionError("M key left title or failed to mute")
            _tap_or_click_rect(session, s1["uiRects"]["muteBtn"])
            if session.snapshot()["runPhase"] != "title" or session.snapshot()["audioMuted"] is not False:
                raise AssertionError("Mute button left title or failed to unmute")

            p_title = outdir / f"title-{viewport}.png"
            session.page.screenshot(path=str(p_title))
            shots.append(p_title.name)

        with step(f"{viewport}:title_and_tutorial_skip: start run and skip tutorial"):
            if viewport == "desktop":
                session.page.keyboard.press("Enter")
                fast_advance(session, 160)
            else:
                session.dismiss_title()
                fast_advance(session, 160)

            active = session.snapshot()
            if active["runPhase"] != "playing" or active["uiRects"]["title"] is not None:
                raise AssertionError(f"Failed to start from title: {active['runPhase']}")
            if active["motorActive"] is not True:
                raise AssertionError("Motor did not start after leaving title")
            assert_tutorial_clean(session, active)
            if active["tutorialHint"]["step"] != "scratch":
                raise AssertionError(f"Expected tutorial step 'scratch', got {active['tutorialHint']}")
            p_tut = outdir / f"tutorial-active-{viewport}.png"
            session.page.screenshot(path=str(p_tut))
            shots.append(p_tut.name)

            elapsed_before = active["stats"]["elapsedActiveMs"]
            _tap_or_click_rect(session, active["tutorialHint"]["skipRect"], advance_ms=320)
            skipped = session.snapshot()
            if skipped["runPhase"] != "playing":
                raise AssertionError(f"Skip changed runPhase to {skipped['runPhase']}")
            th = skipped["tutorialHint"]
            if th["visible"] is not False or th["skipped"] is not True or th["completed"] is not True:
                raise AssertionError(f"Tutorial skip flags wrong: {th}")
            if skipped["stats"]["elapsedActiveMs"] <= elapsed_before:
                raise AssertionError("Battle timer did not continue after tutorial skip")
            assert_layout_clean(session, skipped)
            p_skip = outdir / f"tutorial-skipped-{viewport}.png"
            session.page.screenshot(path=str(p_skip))
            shots.append(p_skip.name)

        session.verify_clean()
        return {
            "titleFrozen": True,
            "initialTutorialStep": active["tutorialHint"]["step"],
            "tutorialSkipped": th["skipped"],
            "elapsedAfterSkipMs": skipped["stats"]["elapsedActiveMs"],
        }, shots
    finally:
        _safe_close_session(session)


FLOW_SPECS: tuple[tuple[str, Callable[[BrowserHarness, str, Path], tuple[dict[str, Any], list[str]]]], ...] = (
    ("main_flow", flow_main),
    ("defeat", flow_defeat),
    ("mute_all", flow_mute_all),
    ("burnout_recovery", flow_burnout_recovery),
    ("title_and_tutorial_skip", flow_title_tutorial_skip),
)


def run_ticket_script(name: str, module: str, script_outdir: Path) -> dict[str, Any]:
    rem = _remaining_total_s()
    t0 = time.monotonic()
    if rem <= 0:
        return {
            "name": name,
            "module": module,
            "status": "failed",
            "durationSec": 0.0,
            "returncode": 2,
            "error": "overall 15m limit exceeded before script started",
        }
    timeout_s = min(float(SCRIPT_LIMIT_S), rem)
    script_outdir.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, "-m", module, str(script_outdir)]
    print(f"=== script {name} ({module}) ===", flush=True)
    proc = subprocess.Popen(
        cmd,
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,
    )
    try:
        out, _ = proc.communicate(timeout=timeout_s)
        dur = round(time.monotonic() - t0, 2)
        if out:
            for line in out.strip().splitlines()[-12:]:
                print(f"  [{name}] {line}", flush=True)
        if proc.returncode == 0:
            return {
                "name": name,
                "module": module,
                "status": "passed",
                "durationSec": dur,
                "returncode": 0,
                "error": None,
            }
        tail = "\n".join((out or "").splitlines()[-20:])
        return {
            "name": name,
            "module": module,
            "status": "failed",
            "durationSec": dur,
            "returncode": proc.returncode,
            "error": f"exit code {proc.returncode}: {tail}",
        }
    except subprocess.TimeoutExpired as exc:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except OSError:
            proc.kill()
        try:
            proc.communicate(timeout=5)
        except Exception:
            pass
        dur = round(time.monotonic() - t0, 2)
        return {
            "name": name,
            "module": module,
            "status": "failed",
            "durationSec": dur,
            "returncode": 2,
            "error": f"script timeout after {timeout_s:.1f}s ({exc})",
        }


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("outdir", nargs="?", default=str(REPO_ROOT / "acceptance" / "m5-e2e"))
    parser.add_argument("--viewport", choices=("all", "desktop", "mobile"), default="all")
    parser.add_argument("--flows-only", action="store_true")
    parser.add_argument("--scripts-only", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    global _ACTIVE_TIMED_OUT
    args = parse_args(sys.argv[1:] if argv is None else argv)
    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)

    viewports = ("desktop", "mobile") if args.viewport == "all" else (args.viewport,)
    run_flows = not args.scripts_only
    run_scripts = not args.flows_only

    flow_results: list[dict[str, Any]] = []
    script_results: list[dict[str, Any]] = []
    timed_out_any = False

    harness = get_harness()
    if run_flows:
        try:
            with step("build and start preview"):
                harness.ensure_ready(force_build=True)
        except Exception as exc:
            flow_results.append(
                {
                    "name": "build_preview",
                    "viewport": "all",
                    "status": "failed",
                    "durationSec": round(time.monotonic() - _RUN_STARTED, 2),
                    "error": f"{type(exc).__name__}: {exc}",
                    "screenshots": [],
                    "details": {},
                }
            )
            run_flows = False

    if run_flows:
        for viewport in viewports:
            for flow_name, flow_fn in FLOW_SPECS:
                if _remaining_total_s() <= 0:
                    timed_out_any = True
                    flow_results.append(
                        {
                            "name": flow_name,
                            "viewport": viewport,
                            "status": "failed",
                            "durationSec": 0.0,
                            "error": "overall 15m limit exceeded",
                            "screenshots": [],
                            "details": {},
                        }
                    )
                    continue
                _ACTIVE_TIMED_OUT = False
                t0 = time.monotonic()
                print(f"=== flow {flow_name} [{viewport}] ===", flush=True)
                try:
                    details, shots = flow_fn(harness, viewport, outdir)
                    flow_results.append(
                        {
                            "name": flow_name,
                            "viewport": viewport,
                            "status": "passed",
                            "durationSec": round(time.monotonic() - t0, 2),
                            "error": None,
                            "screenshots": shots,
                            "details": details,
                        }
                    )
                except StepTimeout as exc:
                    timed_out_any = True
                    harness.abandon()
                    flow_results.append(
                        {
                            "name": flow_name,
                            "viewport": viewport,
                            "status": "failed",
                            "durationSec": round(time.monotonic() - t0, 2),
                            "error": str(exc),
                            "screenshots": [],
                            "details": {},
                        }
                    )
                except Exception as exc:
                    flow_results.append(
                        {
                            "name": flow_name,
                            "viewport": viewport,
                            "status": "failed",
                            "durationSec": round(time.monotonic() - t0, 2),
                            "error": f"{type(exc).__name__}: {exc}",
                            "screenshots": [],
                            "details": {},
                        }
                    )

    if not _ACTIVE_TIMED_OUT:
        harness.shutdown()

    if run_scripts:
        with tempfile.TemporaryDirectory(prefix="nj-m5-e2e-scripts-") as tmp_root:
            tmp_path = Path(tmp_root)
            for name, module in TICKET_SCRIPTS:
                res = run_ticket_script(name, module, tmp_path / name)
                if res["returncode"] == 2:
                    timed_out_any = True
                script_results.append(res)

    flows_passed = sum(1 for r in flow_results if r["status"] == "passed")
    flows_failed = len(flow_results) - flows_passed
    scripts_passed = sum(1 for r in script_results if r["status"] == "passed")
    scripts_failed = len(script_results) - scripts_passed
    all_passed = flows_failed == 0 and scripts_failed == 0 and not timed_out_any

    summary = {
        "status": "passed" if all_passed else "failed",
        "startedAt": datetime.now(timezone.utc).isoformat(),
        "durationSec": round(time.monotonic() - _RUN_STARTED, 2),
        "timeouts": {
            "stepSec": STEP_LIMIT_S,
            "scriptSec": SCRIPT_LIMIT_S,
            "totalSec": TOTAL_LIMIT_S,
        },
        "viewports": list(viewports),
        "flows": flow_results,
        "scripts": script_results,
        "counts": {
            "flowsTotal": len(flow_results),
            "flowsPassed": flows_passed,
            "flowsFailed": flows_failed,
            "scriptsTotal": len(script_results),
            "scriptsPassed": scripts_passed,
            "scriptsFailed": scripts_failed,
        },
    }

    summary_path = outdir / "summary.json"
    summary_text = json.dumps(summary, ensure_ascii=False, indent=2)
    summary_path.write_text(summary_text + "\n", encoding="utf-8")
    print(summary_text, flush=True)

    if timed_out_any:
        return 2
    if not all_passed:
        return 1
    print("PASS all E2E flows and ticket scripts", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
