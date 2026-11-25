"""M3-T3 screenshots: draft overlay and a battle with two equipped splices, desktop and mobile.

Run from the repo root: perl -e 'alarm 300; exec @ARGV' python3 -m tests.e2e.screenshots_m3_t3 [outdir]
Each step has a 60 s hard limit and the whole run has a 300 s hard limit; a timeout is a failure.
"""

from __future__ import annotations

import contextlib
import json
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import clear_current_wave, pick_draft_card, start_run
from .assertions import assert_layout_clean
from .harness import REPO_ROOT, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
PICK_PRIORITY = (
    "double_edge_saw",
    "seam_arc_splice",
    "superconduct_oil",
    "barbed_soul_hook",
    "recoil_spring_boots",
    "charged_iron_maiden",
)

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


def pick_by_priority(session: Any) -> str:
    snap = session.snapshot()
    offered = [c["id"] for c in snap["draftChoices"]]
    for sid in PICK_PRIORITY:
        if sid in offered:
            pick_draft_card(session, patch_id=sid)
            return sid
    pick_draft_card(session, index=0)
    return offered[0]


def run_viewport(viewport: str, outdir: Path) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: open"):
        session = harness.open_session(viewport=viewport, use_clock=True, seed=7)
    try:
        with step(f"{viewport}: start"):
            start_run(session)
        with step(f"{viewport}: clear wave 1"):
            snap = clear_current_wave(session)
        if snap["runPhase"] != "drafting":
            raise AssertionError(f"{viewport}: expected drafting, got {snap['runPhase']}")
        with step(f"{viewport}: draft screenshot"):
            session.step(64)
            snap = session.snapshot()
            assert_layout_clean(session, snap)
            session.page.screenshot(path=str(outdir / f"draft-{viewport}.png"))
        with step(f"{viewport}: pick 1"):
            first = pick_by_priority(session)
        with step(f"{viewport}: clear wave 2"):
            snap = clear_current_wave(session)
        if snap["runPhase"] != "drafting":
            raise AssertionError(f"{viewport}: expected second drafting, got {snap['runPhase']}")
        with step(f"{viewport}: pick 2"):
            second = pick_by_priority(session)
        with step(f"{viewport}: battle screenshot"):
            session.step(400)
            snap = session.snapshot()
            assert_layout_clean(session, snap)
            session.page.screenshot(path=str(outdir / f"battle-{viewport}.png"))
        session.verify_clean()
        return {
            "viewport": viewport,
            "equipped": snap["equippedSplices"],
            "picked": [first, second],
            "runPhase": snap["runPhase"],
            "wave": snap["wave"],
        }
    finally:
        session.close()


def main() -> int:
    outdir = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO_ROOT / "acceptance" / "m3-t3"
    outdir.mkdir(parents=True, exist_ok=True)
    results = []
    try:
        for viewport in ("desktop", "mobile"):
            results.append(run_viewport(viewport, outdir))
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        return 2
    finally:
        get_harness().shutdown()
    print(json.dumps(results, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
