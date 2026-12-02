from __future__ import annotations

import contextlib
import json
import signal
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import build_heat, clear_current_wave, perform_chainsaw, pick_draft_card, start_run
from .assertions import assert_layout_clean
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
POOL_MAX = 160
DRAW_P95_LIMIT_MS = 8.0
STRESS_SECONDS = 12.0
KINDS = ("sparks", "lightningBolts", "shatterParticles", "smokeParticles")

FREE_OVERLOAD = {
    "type": "hit",
    "actionType": "overload",
    "damage": 45,
    "hpDamage": 45,
    "isCrit": True,
    "isRanged": True,
}
SEAM_ARC = {**FREE_OVERLOAD, "actionType": "seam_arc", "damage": 15, "hpDamage": 15, "isCrit": False}
SHATTER = {"type": "shatter", "damage": 30, "hpDamage": 30}


def action(kind: str) -> dict[str, Any]:
    return {
        "type": kind,
        "time": 0,
        "baseDamage": 10,
        "isCrit": kind in ("rip", "overload"),
        "isRanged": kind in ("overload", "seam_arc"),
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


def vfx_counts(session: TestSession) -> dict[str, int]:
    return dict(session.snapshot()["vfxCounts"])


def total(counts: dict[str, int]) -> int:
    return sum(counts[k] for k in KINDS)


def ensure_playing(session: TestSession) -> str:
    phase = session.snapshot()["runPhase"]
    if phase == "drafting":
        pick_draft_card(session, index=0)
        session.step(32)
        phase = session.snapshot()["runPhase"]
    return phase


def run_stress(viewport: str) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: stress open"):
        session = harness.open_session(viewport=viewport, use_clock=False, seed=7)
    result: dict[str, Any] = {"viewport": viewport}
    try:
        with step(f"{viewport}: stress idle baseline"):
            start_run(session)
            session.step(1500)
            idle = session.snapshot()
            result["idleDrawP95"] = idle["drawP95"]
            result["idleVfx"] = idle["vfxCounts"]

        with step(f"{viewport}: pool cap burst"):
            inject(session, [], [action("slash")] * 30)
            burst = vfx_counts(session)
            result["burst"] = {"counts": burst, "total": total(burst)}
            session.step(800)

        with step(f"{viewport}: continuous red zone scratch plus overload"):
            max_total = 0
            max_kind = {k: 0 for k in KINDS}
            draw_p95_samples: list[float] = []
            iterations = 0
            deadline = time.monotonic() + STRESS_SECONDS
            phases: dict[str, int] = {}
            while time.monotonic() < deadline:
                phase = ensure_playing(session)
                phases[phase] = phases.get(phase, 0) + 1
                if phase != "playing":
                    break
                perform_chainsaw(session, cycles=6, step_ms=40)
                inject(
                    session,
                    [FREE_OVERLOAD, SEAM_ARC, SHATTER],
                    [action("slash"), action("saw"), action("rip")],
                )
                snap = session.snapshot()
                counts = snap["vfxCounts"]
                max_total = max(max_total, total(counts))
                for k in KINDS:
                    max_kind[k] = max(max_kind[k], counts[k])
                draw_p95_samples.append(snap["drawP95"])
                iterations += 1
            final = session.snapshot()
            result["stress"] = {
                "iterations": iterations,
                "maxTotal": max_total,
                "maxPerKind": max_kind,
                "drawP95Max": max(draw_p95_samples) if draw_p95_samples else None,
                "drawP95Final": final["drawP95"],
                "drawP95Samples": len(draw_p95_samples),
                "actionCounts": final["actionCounts"],
                "phases": phases,
            }

        with step(f"{viewport}: burnout smoke with bolts and shards at once"):
            peak: dict[str, Any] = {"burnoutStarted": False, "maxTotal": 0, "maxSmoke": 0, "drawP95Max": 0.0, "samples": 0}
            for _ in range(8):
                if ensure_playing(session) != "playing":
                    break
                snap = build_heat(session, target_heat=1.2, max_strokes=60)
                if snap["burnoutRemainingMs"] > 0:
                    peak["burnoutStarted"] = True
                    break
            deadline = time.monotonic() + 1.4
            while time.monotonic() < deadline:
                peak["phase"] = session.snapshot()["runPhase"]
                inject(
                    session,
                    [FREE_OVERLOAD, SEAM_ARC, SHATTER],
                    [action("slash"), action("saw"), action("rip")],
                )
                snap = session.snapshot()
                counts = snap["vfxCounts"]
                peak["maxTotal"] = max(peak["maxTotal"], total(counts))
                peak["maxSmoke"] = max(peak["maxSmoke"], counts["smokeParticles"])
                peak["drawP95Max"] = max(peak["drawP95Max"], snap["drawP95"])
                peak["samples"] += 1
                session.step(40)
            peak["burnoutActionCount"] = session.snapshot()["actionCounts"]["burnout"]
            result["burnoutPeak"] = peak

        session.verify_clean()
        return result
    finally:
        session.close()


def settle(session: TestSession) -> None:
    session.step(900)
    session.step(900)


def run_shots(viewport: str, outdir: Path) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: shots open"):
        session = harness.open_session(viewport=viewport, use_clock=True, seed=7)
    result: dict[str, Any] = {"viewport": viewport}
    try:
        with step(f"{viewport}: shots start"):
            start_run(session)
            session.step(300)

        with step(f"{viewport}: sparks"):
            inject(session, [], [action("slash")])
            session.step(48)
            inject(session, [], [action("saw")])
            session.step(48)
            inject(session, [], [action("rip")])
            session.step(32)
            snap = session.snapshot()
            assert_layout_clean(session, snap)
            result["sparks"] = snap["vfxCounts"]
            session.page.screenshot(path=str(outdir / f"sparks-{viewport}.png"))
            settle(session)

        with step(f"{viewport}: lightning"):
            inject(session, [FREE_OVERLOAD], [action("overload")])
            session.step(48)
            snap = session.snapshot()
            result["lightning"] = snap["vfxCounts"]
            session.page.screenshot(path=str(outdir / f"lightning-{viewport}.png"))
            settle(session)

        with step(f"{viewport}: shatter shards"):
            inject(session, [SHATTER], [])
            session.step(120)
            snap = session.snapshot()
            result["shards"] = snap["vfxCounts"]
            session.page.screenshot(path=str(outdir / f"shards-{viewport}.png"))
            settle(session)

        with step(f"{viewport}: smoke"):
            snap = build_heat(session, target_heat=1.2, max_strokes=80)
            if snap["burnoutRemainingMs"] <= 0:
                raise AssertionError(f"{viewport}: burnout did not start, heat={snap['heat']}")
            session.step(500)
            snap = session.snapshot()
            result["smoke"] = {
                "burnoutActive": snap["burnoutActive"],
                "burnoutRemainingMs": snap["burnoutRemainingMs"],
                "counts": snap["vfxCounts"],
            }
            session.page.screenshot(path=str(outdir / f"smoke-{viewport}.png"))
            settle(session)

        with step(f"{viewport}: no new particles while drafting"):
            snap = clear_current_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting, got {snap['runPhase']}")
            session.step(900)
            session.step(900)
            drafting_before = vfx_counts(session)
            inject(
                session,
                [FREE_OVERLOAD, SEAM_ARC, SHATTER],
                [action("slash"), action("saw"), action("rip")],
            )
            session.step(40)
            drafting_after = vfx_counts(session)
            session.step(1500)
            drafting_end = vfx_counts(session)
            result["drafting"] = {
                "before": drafting_before,
                "afterInject": drafting_after,
                "afterFade": drafting_end,
                "phase": session.snapshot()["runPhase"],
            }
            pick_draft_card(session, index=0)
            session.step(64)
            inject(session, [], [action("slash")])
            session.step(32)
            result["afterPick"] = {
                "phase": session.snapshot()["runPhase"],
                "counts": vfx_counts(session),
            }

        session.verify_clean()
        return result
    finally:
        session.close()


def verdict(stress: dict[str, Any], shots: dict[str, Any]) -> list[str]:
    vp = stress["viewport"]
    problems: list[str] = []
    if stress["burst"]["total"] > POOL_MAX or stress["burst"]["total"] < POOL_MAX:
        problems.append(f"{vp}: burst total {stress['burst']['total']} should be exactly {POOL_MAX}")
    s = stress["stress"]
    if s["maxTotal"] > POOL_MAX:
        problems.append(f"{vp}: maxTotal {s['maxTotal']} > {POOL_MAX}")
    if s["drawP95Max"] is None or s["drawP95Max"] > DRAW_P95_LIMIT_MS:
        problems.append(f"{vp}: drawP95Max {s['drawP95Max']} > {DRAW_P95_LIMIT_MS}")
    if s["drawP95Final"] > DRAW_P95_LIMIT_MS:
        problems.append(f"{vp}: drawP95Final {s['drawP95Final']} > {DRAW_P95_LIMIT_MS}")
    for kind in ("sparks", "lightningBolts", "shatterParticles"):
        if s["maxPerKind"][kind] < 1:
            problems.append(f"{vp}: stress never showed {kind}")
    if s["iterations"] < 5:
        problems.append(f"{vp}: only {s['iterations']} stress iterations, phases {s['phases']}")
    bp = stress["burnoutPeak"]
    if bp.get("phase") != "playing":
        problems.append(f"{vp}: burnout peak ran in phase {bp.get('phase')}")
    if not bp["burnoutStarted"] or bp["burnoutActionCount"] < 1 or bp["maxSmoke"] < 1:
        problems.append(f"{vp}: real burnout produced no smokeParticles {bp}")
    if bp["maxTotal"] > POOL_MAX:
        problems.append(f"{vp}: burnout peak total {bp['maxTotal']} > {POOL_MAX}")
    if bp["drawP95Max"] > DRAW_P95_LIMIT_MS:
        problems.append(f"{vp}: burnout peak drawP95 {bp['drawP95Max']} > {DRAW_P95_LIMIT_MS}")
    if shots["sparks"]["sparks"] < 1:
        problems.append(f"{vp}: sparks shot has no sparks")
    if shots["lightning"]["lightningBolts"] < 1:
        problems.append(f"{vp}: lightning shot has no bolt")
    if shots["shards"]["shatterParticles"] < 1:
        problems.append(f"{vp}: shards shot has no shards")
    if shots["smoke"]["counts"]["smokeParticles"] < 1 or not shots["smoke"]["burnoutActive"]:
        problems.append(f"{vp}: smoke shot has no smoke {shots['smoke']}")
    d = shots["drafting"]
    if d["phase"] != "drafting":
        problems.append(f"{vp}: not drafting during check")
    if total(d["afterInject"]) > total(d["before"]):
        problems.append(f"{vp}: particles spawned while drafting {d}")
    if total(d["afterFade"]) != 0:
        problems.append(f"{vp}: particles did not fade while drafting {d}")
    if shots["afterPick"]["phase"] != "playing" or shots["afterPick"]["counts"]["sparks"] < 1:
        problems.append(f"{vp}: emission did not resume after pick {shots['afterPick']}")
    return problems


def main() -> int:
    outdir = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO_ROOT / "acceptance" / "m4-t5"
    outdir.mkdir(parents=True, exist_ok=True)
    report: list[dict[str, Any]] = []
    problems: list[str] = []
    try:
        for viewport in ("desktop", "mobile"):
            stress = run_stress(viewport)
            shots = run_shots(viewport, outdir)
            report.append({"stress": stress, "shots": shots})
            problems.extend(verdict(stress, shots))
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        return 2
    finally:
        get_harness().shutdown()
    text = json.dumps(report, ensure_ascii=False, indent=2)
    (outdir / "stress.json").write_text(text + "\n", encoding="utf-8")
    print(text)
    if problems:
        for p in problems:
            print(f"FAIL {p}", flush=True)
        return 1
    print("PASS all vfx checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
