from __future__ import annotations

import contextlib
import json
import math
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import PointerDriver, start_run
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
SAMPLE_EVERY_MS = 25
SAMPLE_WINDOW_MS = 2200
SFX_IDS = ("parry", "deflect", "shatter", "overload", "burnout")

PARRY = {"type": "perfect_parry", "heatDelta": 0, "setHeat": 0.85}
PARRY_PLAIN = {"type": "perfect_parry", "heatDelta": -0.3}
FREE_OVERLOAD = {
    "type": "hit",
    "actionType": "overload",
    "damage": 45,
    "hpDamage": 45,
    "isCrit": True,
    "isRanged": True,
}
RIP = {
    "type": "hit",
    "actionType": "rip",
    "damage": 30,
    "hpDamage": 30,
    "isCrit": True,
    "isRanged": False,
}
SEAM_ARC = {**FREE_OVERLOAD, "actionType": "seam_arc", "damage": 15, "hpDamage": 15, "isCrit": False}
DEFLECT = {"type": "deflect", "actionType": "slash", "damage": 1}
SHATTER = {"type": "shatter", "damage": 30, "hpDamage": 30}
BURNOUT_EVENT = {
    "type": "burnout",
    "time": 0,
    "baseDamage": 0,
    "isCrit": False,
    "isRanged": False,
    "shattersShield": False,
}

_started = time.monotonic()


class StepTimeout(Exception):
    pass


def _on_alarm(signum: int, frame: Any) -> None:
    raise StepTimeout("step exceeded its time limit")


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


def inject(session: TestSession, feedbacks: list[dict[str, Any]], actions: list[dict[str, Any]] | None = None) -> None:
    session.page.evaluate(
        "(payload) => window.__nj.inject(payload)",
        {"feedbacks": feedbacks, "actions": actions or []},
    )


def peak_window(session: TestSession, window_ms: int = SAMPLE_WINDOW_MS) -> dict[str, Any]:
    peaks: list[float] = []
    deadline = time.monotonic() + window_ms / 1000.0
    while time.monotonic() < deadline:
        value = session.snapshot()["peakDbfs"]
        if value is None:
            peaks.append(float("-inf"))
        else:
            peaks.append(float(value))
        session.step(SAMPLE_EVERY_MS)
    return {
        "samples": len(peaks),
        "maxPeakDbfs": max(peaks) if peaks else None,
        "silent": all(math.isinf(p) and p < 0 for p in peaks),
    }


def click_rect(session: TestSession, rect: dict[str, float]) -> None:
    PointerDriver(session).tap_or_click(rect["x"] + rect["w"] / 2, rect["y"] + rect["h"] / 2)
    session.step(64)


def counts(session: TestSession) -> dict[str, int]:
    return dict(session.snapshot()["sfxCounts"])


def jsonable(value: Any) -> Any:
    if isinstance(value, float) and math.isinf(value):
        return "-Infinity" if value < 0 else "Infinity"
    if isinstance(value, dict):
        return {k: jsonable(v) for k, v in value.items()}
    return value


def run_viewport(viewport: str, outdir: Path) -> dict[str, Any]:
    harness = get_harness()
    result: dict[str, Any] = {"viewport": viewport}
    with step(f"{viewport}: open"):
        session = harness.open_session(viewport=viewport, use_clock=False, seed=7)
    try:
        with step(f"{viewport}: start and let music run"):
            start_run(session)
            session.step(1500)
            snap = session.snapshot()
            if snap["audioState"] != "running":
                raise AssertionError(f"{viewport}: audioState {snap['audioState']}")
            if snap["audioMuted"] is not False:
                raise AssertionError(f"{viewport}: audioMuted should start false")
            result["musicOnly"] = peak_window(session, 600)
            session.page.screenshot(path=str(outdir / f"sound-on-{viewport}.png"))

        with step(f"{viewport}: stack parry + free overload + rip in one frame"):
            before = counts(session)
            inject(session, [PARRY, FREE_OVERLOAD, RIP])
            result["stackSpec"] = peak_window(session)
            after = counts(session)
            result["stackSpec"]["sfxDelta"] = {k: after[k] - before[k] for k in SFX_IDS}

        with step(f"{viewport}: same stack while holding the record"):
            snap = session.snapshot()
            disc = snap["disc"]
            driver = PointerDriver(session)
            driver.down(disc["cx"], disc["cy"] + 0.1 * disc["R"])
            session.step(400)
            result["grabbing"] = session.snapshot()["grabbing"]
            inject(session, [PARRY, FREE_OVERLOAD, RIP])
            result["stackHeld"] = peak_window(session)
            driver.up()
            session.step(64)

        with step(f"{viewport}: all five sounds plus rip and seam arc in one frame"):
            before = counts(session)
            inject(session, [PARRY, FREE_OVERLOAD, RIP, SEAM_ARC, DEFLECT, SHATTER], [BURNOUT_EVENT])
            result["pileUp"] = peak_window(session)
            after = counts(session)
            result["pileUp"]["sfxDelta"] = {k: after[k] - before[k] for k in SFX_IDS}

        with step(f"{viewport}: one trigger per sound"):
            single: dict[str, Any] = {}
            cases = {
                "parry": ([PARRY_PLAIN], []),
                "deflect": ([DEFLECT], []),
                "shatter": ([SHATTER], []),
                "overload": ([FREE_OVERLOAD], []),
                "burnout": ([], [BURNOUT_EVENT]),
                "seam_arc_light_x5": ([SEAM_ARC] * 5, []),
            }
            for name, (fbs, evs) in cases.items():
                before = counts(session)
                inject(session, fbs, evs)
                session.step(80)
                after = counts(session)
                single[name] = {k: after[k] - before[k] for k in SFX_IDS}
            result["single"] = single
            result["sfxCountsTotal"] = counts(session)

        with step(f"{viewport}: mute button silences everything"):
            snap = session.snapshot()
            click_rect(session, snap["uiRects"]["muteBtn"])
            muted = session.snapshot()
            result["audioMutedAfterClick"] = muted["audioMuted"]
            session.step(1300)
            before = counts(session)
            inject(session, [PARRY_PLAIN, FREE_OVERLOAD, RIP, SHATTER, DEFLECT], [BURNOUT_EVENT])
            result["mutedStack"] = peak_window(session, 1500)
            after = counts(session)
            result["mutedStack"]["sfxDelta"] = {k: after[k] - before[k] for k in SFX_IDS}
            session.page.screenshot(path=str(outdir / f"sound-off-{viewport}.png"))

        with step(f"{viewport}: M key unmutes"):
            session.page.keyboard.press("m")
            session.step(300)
            result["audioMutedAfterM"] = session.snapshot()["audioMuted"]
            inject(session, [PARRY, FREE_OVERLOAD, RIP])
            result["unmutedAgain"] = peak_window(session, 800)

        session.verify_clean()
        return result
    finally:
        session.close()


def verdict(result: dict[str, Any]) -> list[str]:
    problems: list[str] = []
    for key in ("stackSpec", "stackHeld", "pileUp", "unmutedAgain"):
        peak = result[key]["maxPeakDbfs"]
        if peak is None or not peak < 0:
            problems.append(f"{result['viewport']}: {key} peakDbfs {peak} is not < 0")
    if result["grabbing"] is not True:
        problems.append(f"{result['viewport']}: record was not held during stackHeld")
    for sfx_id in SFX_IDS:
        if result["single"][sfx_id][sfx_id] < 1:
            problems.append(f"{result['viewport']}: {sfx_id} count did not rise")
    if result["single"]["seam_arc_light_x5"]["overload"] >= 5:
        problems.append(f"{result['viewport']}: seam_arc counted as overload")
    if result["stackSpec"]["sfxDelta"]["parry"] < 1 or result["stackSpec"]["sfxDelta"]["overload"] < 1:
        problems.append(f"{result['viewport']}: stack did not count parry and overload")
    if result["audioMutedAfterClick"] is not True:
        problems.append(f"{result['viewport']}: button did not mute")
    if not result["mutedStack"]["silent"]:
        problems.append(f"{result['viewport']}: peakDbfs not silent while muted")
    if not (result["mutedStack"]["sfxDelta"]["parry"] >= 1 and result["mutedStack"]["sfxDelta"]["burnout"] >= 1):
        problems.append(f"{result['viewport']}: sfxCounts stopped while muted")
    if result["audioMutedAfterM"] is not False:
        problems.append(f"{result['viewport']}: M key did not unmute")
    return problems


def main() -> int:
    outdir = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO_ROOT / "acceptance" / "m4-t4"
    outdir.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []
    problems: list[str] = []
    try:
        for viewport in ("desktop", "mobile"):
            res = run_viewport(viewport, outdir)
            results.append(res)
            problems.extend(verdict(res))
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        return 2
    finally:
        get_harness().shutdown()
    report = json.dumps([jsonable(r) for r in results], ensure_ascii=False, indent=2)
    (outdir / "stress.json").write_text(report + "\n", encoding="utf-8")
    print(report)
    if problems:
        for p in problems:
            print(f"FAIL {p}", flush=True)
        return 1
    print("PASS all stress checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
