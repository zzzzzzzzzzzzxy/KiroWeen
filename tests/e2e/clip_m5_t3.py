from __future__ import annotations

import contextlib
import json
import math
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import start_run
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
SAMPLE_EVERY_MS = 25
SAMPLE_WINDOW_MS = 2200
EXTREME_BURST_WAVES = 1
EXTREME_WAVE_INTERVAL_MS = 0
EXTREME_WINDOW_LIMIT_MS = 150.0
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
SEAM_ARC = {
    **FREE_OVERLOAD,
    "actionType": "seam_arc",
    "damage": 15,
    "hpDamage": 15,
    "isCrit": False,
}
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


def inject(
    session: TestSession,
    feedbacks: list[dict[str, Any]],
    actions: list[dict[str, Any]] | None = None,
) -> None:
    session.page.evaluate(
        "(payload) => window.__nj.inject(payload)",
        {"feedbacks": feedbacks, "actions": actions or []},
    )


def inject_burst(
    session: TestSession,
    feedbacks: list[dict[str, Any]],
    actions: list[dict[str, Any]],
    waves: int,
    interval_ms: int,
) -> dict[str, Any]:
    return session.page.evaluate(
        """async ({ feedbacks, actions, waves, intervalMs }) => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const t0 = performance.now();
  const peaks = [];
  for (let i = 0; i < waves; i++) {
    window.__nj.inject({ feedbacks, actions });
    const p = window.__nj.snapshot().peakDbfs;
    if (typeof p === 'number' && Number.isFinite(p)) {
      peaks.push(p);
    }
    if (i + 1 < waves) {
      await sleep(intervalMs);
    }
  }
  const elapsedMs = performance.now() - t0;
  return {
    waves,
    soundsPerWave: feedbacks.length + actions.length,
    totalSounds: waves * (feedbacks.length + actions.length),
    elapsedMs,
    duringPeaks: peaks,
  };
}""",
        {
            "feedbacks": feedbacks,
            "actions": actions,
            "waves": waves,
            "intervalMs": interval_ms,
        },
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


def counts(session: TestSession) -> dict[str, int]:
    return dict(session.snapshot()["sfxCounts"])


def jsonable(value: Any) -> Any:
    if isinstance(value, float) and math.isinf(value):
        return "-Infinity" if value < 0 else "Infinity"
    if isinstance(value, dict):
        return {k: jsonable(v) for k, v in value.items()}
    return value


def run_viewport(viewport: str) -> dict[str, Any]:
    harness = get_harness()
    result: dict[str, Any] = {"viewport": viewport}
    with step(f"{viewport}: open"):
        session = harness.open_session(viewport=viewport, use_clock=False, seed=7)
    try:
        with step(f"{viewport}: start and verify audio"):
            start_run(session)
            session.step(1500)
            session.verify_audio_asset_loaded()
            snap = session.snapshot()
            if snap["audioState"] != "running":
                raise AssertionError(f"{viewport}: audioState {snap['audioState']}")
            if snap["audioMuted"] is not False:
                raise AssertionError(f"{viewport}: audioMuted should start false")

        with step(f"{viewport}: G-31 parry + free overload + rip"):
            before = counts(session)
            inject(session, [PARRY, FREE_OVERLOAD, RIP])
            g31 = peak_window(session)
            after = counts(session)
            g31["sfxDelta"] = {k: after[k] - before[k] for k in SFX_IDS}
            result["g31Spec"] = g31

        with step(f"{viewport}: cool down before extreme burst"):
            session.step(1100)

        with step(f"{viewport}: 45 concurrent sfx within 150ms"):
            before = counts(session)
            burst_meta = inject_burst(
                session,
                [PARRY_PLAIN, FREE_OVERLOAD, RIP, SHATTER, DEFLECT, SEAM_ARC] * 6
                + [PARRY_PLAIN, FREE_OVERLOAD, RIP],
                [BURNOUT_EVENT] * 6,
                EXTREME_BURST_WAVES,
                EXTREME_WAVE_INTERVAL_MS,
            )
            tail = peak_window(session)
            after = counts(session)
            all_peaks = list(burst_meta["duringPeaks"])
            if tail["maxPeakDbfs"] is not None:
                all_peaks.append(float(tail["maxPeakDbfs"]))
            max_peak = max(all_peaks) if all_peaks else None
            result["extremeBurst"] = {
                "waves": burst_meta["waves"],
                "soundsPerWave": burst_meta["soundsPerWave"],
                "totalSounds": burst_meta["totalSounds"],
                "triggerElapsedMs": round(float(burst_meta["elapsedMs"]), 2),
                "samples": tail["samples"],
                "maxPeakDbfs": max_peak,
                "silent": tail["silent"] and len(burst_meta["duringPeaks"]) == 0,
                "sfxDelta": {k: after[k] - before[k] for k in SFX_IDS},
            }

        session.verify_clean()
        return result
    finally:
        session.close()


def verdict(result: dict[str, Any]) -> list[str]:
    problems: list[str] = []
    vp = result["viewport"]
    for key in ("g31Spec", "extremeBurst"):
        entry = result[key]
        peak = entry["maxPeakDbfs"]
        if peak is None or entry["silent"]:
            problems.append(f"{vp}: {key} was silent (peak={peak})")
        elif not (peak < 0.0):
            problems.append(f"{vp}: {key} peakDbfs {peak} is not < 0")
    if result["g31Spec"]["sfxDelta"]["parry"] < 1 or result["g31Spec"]["sfxDelta"]["overload"] < 1:
        problems.append(f"{vp}: g31Spec did not trigger parry and overload")
    burst = result["extremeBurst"]
    if burst["totalSounds"] < 40:
        problems.append(f"{vp}: extremeBurst totalSounds {burst['totalSounds']} < 40")
    if burst["triggerElapsedMs"] > EXTREME_WINDOW_LIMIT_MS:
        problems.append(
            f"{vp}: extremeBurst elapsed {burst['triggerElapsedMs']}ms > {EXTREME_WINDOW_LIMIT_MS}ms"
        )
    return problems


def main() -> int:
    outdir = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO_ROOT / "acceptance" / "m5-t3"
    outdir.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []
    problems: list[str] = []
    try:
        for viewport in ("desktop", "mobile"):
            res = run_viewport(viewport)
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
    print("PASS all clip stress checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
