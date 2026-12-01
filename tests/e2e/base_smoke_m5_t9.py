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
from urllib.parse import urlparse

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tests.e2e.actions import clear_current_wave, start_run
    from tests.e2e.assertions import assert_layout_clean
    from tests.e2e.harness import BrowserHarness, REPO_ROOT, normalize_base
else:
    from .actions import clear_current_wave, start_run
    from .assertions import assert_layout_clean
    from .harness import BrowserHarness, REPO_ROOT, normalize_base

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
DEFAULT_BASE = "/KiroWeen/"
SHOT_QUERY = "?debug=1&hud=0"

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


def run_viewport(
    harness: BrowserHarness,
    viewport: str,
    outdir: Path,
    expected_base: str,
) -> dict[str, Any]:
    with step(f"{viewport}: open"):
        session = harness.open_session(
            viewport=viewport,
            use_clock=True,
            seed=7,
            url_query=SHOT_QUERY,
        )
    try:
        with step(f"{viewport}: start and verify 200 assets"):
            start_run(session)
            session.verify_audio_asset_loaded(expected_status=200)
            session.verify_worklet_asset_loaded(expected_status=200)

        with step(f"{viewport}: clear wave 1 into drafting"):
            snap = clear_current_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting, got {snap['runPhase']}")
            if snap["wave"] != 1:
                raise AssertionError(f"{viewport}: expected wave 1, got {snap['wave']}")
            if len(snap.get("draftChoices") or []) != 3:
                raise AssertionError(f"{viewport}: expected 3 draftChoices, got {snap.get('draftChoices')}")
            session.step(64)
            snap = session.snapshot()
            assert_layout_clean(session, snap)

        with step(f"{viewport}: verify urls and capture screenshot"):
            mp3_urls = [u for status, _, u in session.audio_response_records if status == 200]
            worklet_urls = [u for status, u in session.worklet_responses if status == 200]
            expected_mp3_path = f"{expected_base}audio/in-a-heartbeat.mp3"
            expected_worklet_path = f"{expected_base}scratch-processor.js"
            if not any(urlparse(u).path == expected_mp3_path for u in mp3_urls):
                raise AssertionError(f"{viewport}: expected mp3 path {expected_mp3_path}, got {mp3_urls}")
            if not any(urlparse(u).path == expected_worklet_path for u in worklet_urls):
                raise AssertionError(
                    f"{viewport}: expected worklet path {expected_worklet_path}, got {worklet_urls}"
                )
            if snap["workletSyncCount"] < 1:
                raise AssertionError(f"{viewport}: expected workletSyncCount >= 1, got {snap['workletSyncCount']}")
            session.verify_clean()
            shot_name = f"smoke-{viewport}.png"
            session.page.screenshot(path=str(outdir / shot_name))

        return {
            "viewport": viewport,
            "base": expected_base,
            "baseUrl": session.base_url,
            "runPhase": snap["runPhase"],
            "wave": snap["wave"],
            "draftChoices": [c["id"] for c in snap["draftChoices"]],
            "audioStatus200": [
                {"status": s, "bytes": cl, "path": urlparse(u).path}
                for s, cl, u in session.audio_response_records
            ],
            "workletStatus200": [
                {"status": s, "path": urlparse(u).path}
                for s, u in session.worklet_responses
            ],
            "notFoundUrls": list(session.not_found_urls),
            "workletSyncCount": snap["workletSyncCount"],
            "audioState": snap["audioState"],
            "screenshot": shot_name,
        }
    finally:
        session.close()


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("outdir", nargs="?", default=None)
    parser.add_argument("--url", default=None)
    parser.add_argument("--base", default=DEFAULT_BASE)
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    outdir = Path(args.outdir) if args.outdir else REPO_ROOT / "acceptance" / "m5-t9"
    outdir.mkdir(parents=True, exist_ok=True)
    target_url = args.url.strip() if args.url else None
    if target_url:
        expected_base = normalize_base(urlparse(target_url).path or "/")
        harness = BrowserHarness(target_url=target_url)
    else:
        expected_base = normalize_base(args.base)
        harness = BrowserHarness(base=expected_base)

    results: list[dict[str, Any]] = []
    try:
        if not target_url:
            with step("build and start preview"):
                harness.ensure_ready(force_build=True)
        for viewport in ("desktop", "mobile"):
            results.append(run_viewport(harness, viewport, outdir, expected_base))
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        if harness.server is not None:
            harness.server.stop()
        sys.stdout.flush()
        os._exit(2)
    finally:
        harness.shutdown()

    text = json.dumps(results, ensure_ascii=False, indent=2)
    (outdir / "smoke.json").write_text(text + "\n", encoding="utf-8")
    print(text)
    print("PASS all base smoke checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
