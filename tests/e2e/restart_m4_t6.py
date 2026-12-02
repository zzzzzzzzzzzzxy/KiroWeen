from __future__ import annotations

import contextlib
import json
import os
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import PointerDriver, clear_current_wave, fast_advance, pick_draft_card, start_run, wheel_scratch
from .assertions import assert_layout_clean
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
UNLOCK_WAIT_MS = 1050
DEFEAT_SIM_LIMIT_MS = 90000
DEFEAT_STEP_MS = 200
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


def brief(snap: dict[str, Any]) -> dict[str, Any]:
    enemy = snap["enemy"]
    return {
        "runPhase": snap["runPhase"],
        "wave": snap["wave"],
        "zombieHp": snap["zombie"]["hp"],
        "enemy": enemy["id"] if enemy else None,
        "enemyPhase": enemy["phase"] if enemy else None,
        "equippedSplices": snap["equippedSplices"],
        "hudSplices": len(snap["uiRects"]["hudSplices"]),
        "stats": snap["stats"],
        "endModal": snap["uiRects"]["endModal"] is not None,
        "restartBtn": snap["uiRects"]["restartBtn"],
        "motorActive": snap["motorActive"],
        "theta": snap["theta"],
        "vfxTotal": sum(snap["vfxCounts"].values()),
        "audioState": snap["audioState"],
        "audioMuted": snap["audioMuted"],
    }


def play_until_end(session: TestSession) -> dict[str, Any]:
    waited = 0
    while waited < DEFEAT_SIM_LIMIT_MS:
        snap = session.snapshot()
        if snap["runPhase"] in ("victory", "defeat"):
            return snap
        if snap["runPhase"] == "drafting":
            pick_draft_card(session, index=0)
            continue
        fast_advance(session, DEFEAT_STEP_MS)
        waited += DEFEAT_STEP_MS
    raise AssertionError(f"no victory or defeat within {DEFEAT_SIM_LIMIT_MS} ms of idle play")


def press(session: TestSession, x: float, y: float) -> None:
    PointerDriver(session).tap_or_click(x, y)
    session.step(32)


def lower_half_point(snap: dict[str, Any]) -> tuple[float, float]:
    disc = snap["disc"]
    return float(disc["cx"]), float(disc["cy"])


def button_point(snap: dict[str, Any]) -> tuple[float, float]:
    btn = snap["uiRects"]["restartBtn"]
    return btn["x"] + btn["w"] / 2.0, btn["y"] + btn["h"] / 2.0


def expect(cond: bool, problems: list[str], label: str, detail: Any = None) -> None:
    if not cond:
        problems.append(f"{label}: {detail}" if detail is not None else label)


def check_fresh_run(snap: dict[str, Any], problems: list[str], label: str) -> None:
    expect(snap["runPhase"] == "playing", problems, f"{label}: runPhase", snap["runPhase"])
    expect(snap["wave"] == 1, problems, f"{label}: wave", snap["wave"])
    expect(snap["zombie"]["hp"] == 100, problems, f"{label}: zombie hp", snap["zombie"]["hp"])
    expect(snap["zombie"]["maxHp"] == 100, problems, f"{label}: zombie maxHp", snap["zombie"]["maxHp"])
    expect(snap["equippedSplices"] == [], problems, f"{label}: equipped", snap["equippedSplices"])
    expect(snap["uiRects"]["hudSplices"] == [], problems, f"{label}: hudSplices", snap["uiRects"]["hudSplices"])
    expect(snap["enemy"]["id"] == "penitent", problems, f"{label}: enemy", snap["enemy"]["id"])
    expect(snap["enemy"]["hp"] == snap["enemy"]["maxHp"], problems, f"{label}: enemy hp", snap["enemy"]["hp"])
    expect(snap["uiRects"]["endModal"] is None, problems, f"{label}: endModal", snap["uiRects"]["endModal"])
    expect(snap["uiRects"]["restartBtn"] is None, problems, f"{label}: restartBtn", snap["uiRects"]["restartBtn"])
    stats = snap["stats"]
    expect(stats["maxStreak"] == 0 and stats["parries"] == 0 and stats["rips"] == 0 and stats["overloads"] == 0, problems, f"{label}: stats", stats)
    expect(stats["creditShown"] is False and stats["restartUnlocked"] is False, problems, f"{label}: credit/unlock", stats)
    expect(snap["draftChoices"] == [], problems, f"{label}: draftChoices", snap["draftChoices"])


def run_viewport(viewport: str, outdir: Path) -> dict[str, Any]:
    harness = get_harness()
    problems: list[str] = []
    sequence: list[dict[str, Any]] = []
    result: dict[str, Any] = {"viewport": viewport, "sequence": sequence, "problems": problems}

    with step(f"{viewport}: open"):
        session = harness.open_session(viewport=viewport, use_clock=True, seed=7, url_query=SHOT_QUERY)
    try:
        with step(f"{viewport}: start, clear wave 1, equip one splice"):
            start_run(session)
            session.step(200)
            snap = clear_current_wave(session)
            expect(snap["runPhase"] == "drafting", problems, f"{viewport}: expected drafting", snap["runPhase"])
            snap = pick_draft_card(session, index=0)
            session.step(300)
            snap = session.snapshot()
            sequence.append({"label": "equipped", **brief(snap)})
            expect(len(snap["equippedSplices"]) == 1, problems, f"{viewport}: equipped count", snap["equippedSplices"])
            expect(len(snap["uiRects"]["hudSplices"]) == 1, problems, f"{viewport}: hudSplices count", snap["uiRects"]["hudSplices"])
            expect(snap["wave"] == 2, problems, f"{viewport}: wave after pick", snap["wave"])
            assert_layout_clean(session, snap)
            session.page.screenshot(path=str(outdir / f"battle-badges-{viewport}.png"))

        before_audio = session.snapshot()["audioState"]

        with step(f"{viewport}: idle until the run ends"):
            ended = play_until_end(session)
            sequence.append({"label": "ended", **brief(ended)})
            expect(ended["wave"] >= 2, problems, f"{viewport}: reached wave", ended["wave"])
            expect(ended["stats"]["creditShown"] is True, problems, f"{viewport}: creditShown", ended["stats"])
            expect(ended["stats"]["restartUnlocked"] is False, problems, f"{viewport}: unlocked at once", ended["stats"])
            expect(ended["uiRects"]["endModal"] is not None, problems, f"{viewport}: endModal missing")
            expect(ended["uiRects"]["restartBtn"] is not None, problems, f"{viewport}: restartBtn missing")
            expect(ended["stats"]["elapsedActiveMs"] > 0, problems, f"{viewport}: elapsed", ended["stats"])
            assert_layout_clean(session, ended)

        with step(f"{viewport}: locked presses do nothing"):
            session.step(300)
            locked = session.snapshot()
            expect(locked["stats"]["restartUnlocked"] is False, problems, f"{viewport}: unlocked early", locked["stats"])
            press(session, *button_point(locked))
            press(session, *lower_half_point(locked))
            still = session.snapshot()
            sequence.append({"label": "locked presses", **brief(still)})
            expect(still["runPhase"] == ended["runPhase"], problems, f"{viewport}: restarted while locked", still["runPhase"])

        with step(f"{viewport}: wheel does not restart"):
            session.step(UNLOCK_WAIT_MS)
            unlocked = session.snapshot()
            expect(unlocked["stats"]["restartUnlocked"] is True, problems, f"{viewport}: not unlocked after wait", unlocked["stats"])
            wheel_scratch(session, dy=240.0)
            session.step(64)
            after_wheel = session.snapshot()
            sequence.append({"label": "wheel after unlock", **brief(after_wheel)})
            expect(after_wheel["runPhase"] == ended["runPhase"], problems, f"{viewport}: wheel restarted", after_wheel["runPhase"])
            expect(after_wheel["stats"] == unlocked["stats"], problems, f"{viewport}: wheel changed stats")
            assert_layout_clean(session, after_wheel)
            session.page.screenshot(path=str(outdir / f"end-modal-{viewport}.png"))

        paths = ("button", "lower half")
        for index, path in enumerate(paths):
            with step(f"{viewport}: restart by {path}"):
                snap = session.snapshot()
                if snap["runPhase"] not in ("victory", "defeat"):
                    raise AssertionError(f"{viewport}: not at the end screen before {path}: {snap['runPhase']}")
                if not snap["stats"]["restartUnlocked"]:
                    session.step(UNLOCK_WAIT_MS)
                    snap = session.snapshot()
                x, y = button_point(snap) if path == "button" else lower_half_point(snap)
                old_theta = snap["theta"]
                press(session, x, y)
                fresh = session.snapshot()
                sequence.append({"label": f"restarted by {path}", **brief(fresh)})
                check_fresh_run(fresh, problems, f"{viewport}: after {path}")
                expect(fresh["audioState"] == before_audio, problems, f"{viewport}: audio state changed", (before_audio, fresh["audioState"]))
                expect(fresh["motorActive"] is True, problems, f"{viewport}: motor idle after restart", fresh["motorActive"])
                session.step(1200)
                moving = session.snapshot()
                sequence.append({"label": f"wave 1 again after {path}", **brief(moving)})
                expect(moving["runPhase"] == "playing", problems, f"{viewport}: not playing 1.2 s after {path}", moving["runPhase"])
                expect(moving["stats"]["elapsedActiveMs"] > 900, problems, f"{viewport}: elapsed not running", moving["stats"])
                expect(moving["theta"] != fresh["theta"], problems, f"{viewport}: disc did not turn", (fresh["theta"], moving["theta"]))
                expect(moving["wave"] == 1 and moving["enemy"]["id"] == "penitent", problems, f"{viewport}: not wave 1 battle", moving["enemy"]["id"])
                expect(moving["enemy"]["x"] != fresh["enemy"]["x"] or moving["enemy"]["phase"] != fresh["enemy"]["phase"], problems, f"{viewport}: enemy frozen", moving["enemy"]["phase"])
                assert_layout_clean(session, moving)
                if index == 0:
                    expect(moving["theta"] != old_theta, problems, f"{viewport}: theta unchanged from old run", old_theta)
                if index < len(paths) - 1:
                    session.page.evaluate(
                        "(payload) => window.__nj.inject(payload)",
                        {"feedbacks": [{"type": "defeat"}], "actions": []},
                    )
                    session.step(64)
                    ended = session.snapshot()
                    sequence.append({"label": "second end (injected defeat)", **brief(ended)})
                    assert_layout_clean(session, ended)
                    session.step(UNLOCK_WAIT_MS)

        session.verify_clean()
        return result
    finally:
        _safe_close_session(session)


def main() -> int:
    outdir = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO_ROOT / "acceptance" / "m4-t6"
    outdir.mkdir(parents=True, exist_ok=True)
    report: list[dict[str, Any]] = []
    problems: list[str] = []
    harness = get_harness()
    try:
        for viewport in ("desktop", "mobile"):
            res = run_viewport(viewport, outdir)
            report.append(res)
            problems.extend(res["problems"])
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        harness.abandon()
        sys.stdout.flush()
        os._exit(2)
    finally:
        signal.alarm(0)
        if not _timed_out:
            harness.shutdown()
    text = json.dumps(report, ensure_ascii=False, indent=2)
    (outdir / "restart-sequence.json").write_text(text + "\n", encoding="utf-8")
    print(text)
    if problems:
        for p in problems:
            print(f"FAIL {p}", flush=True)
        return 1
    print("PASS all restart checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
