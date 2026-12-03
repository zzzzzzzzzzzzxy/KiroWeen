from __future__ import annotations

import contextlib
import http.server
import json
import math
import os
import shutil
import signal
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlparse

from playwright.sync_api import ConsoleMessage, Page, Response, Route, sync_playwright

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tests.e2e.actions import (
        build_heat_and_discharge,
        click_restart,
        hold_parry_in_blue,
        march_into_range,
        perform_chainsaw,
        perform_reverse_draw,
        pick_draft_card,
        scrub_to_T,
    )
    from tests.e2e.assertions import assert_layout_clean, assert_main_stats_complete
    from tests.e2e.harness import (
        REPO_ROOT,
        VIEWPORTS,
        PreviewServer,
        TestSession,
        _build_env,
        _seed_init_script,
    )
else:
    from .actions import (
        build_heat_and_discharge,
        click_restart,
        hold_parry_in_blue,
        march_into_range,
        perform_chainsaw,
        perform_reverse_draw,
        pick_draft_card,
        scrub_to_T,
    )
    from .assertions import assert_layout_clean, assert_main_stats_complete
    from .harness import (
        REPO_ROOT,
        VIEWPORTS,
        PreviewServer,
        TestSession,
        _build_env,
        _seed_init_script,
    )

STEP_LIMIT_S = 60
TOTAL_LIMIT_S = 300
MAX_TRACKED_BYTES = 20 * 1024 * 1024
SHOT_QUERY = "?debug=1&hud=0"
PICK_PRIORITY = (
    "double_edge_saw",
    "superconduct_oil",
    "seam_arc_splice",
    "barbed_soul_hook",
    "charged_iron_maiden",
    "recoil_spring_boots",
)

_started = time.monotonic()


class StepTimeout(Exception):
    pass


def _on_alarm(signum: int, frame: Any) -> None:
    raise StepTimeout("step exceeded time limit")


def _remaining_total_s() -> float:
    return TOTAL_LIMIT_S - (time.monotonic() - _started)


@contextlib.contextmanager
def step(name: str) -> Iterator[None]:
    rem = _remaining_total_s()
    if rem <= 0:
        raise StepTimeout(f"total limit {TOTAL_LIMIT_S}s exceeded before step '{name}'")
    budget = max(1, min(STEP_LIMIT_S, int(math.ceil(rem))))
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


def _open_recorded_session(
    server: PreviewServer,
    browser: Any,
    video_dir: Path,
    seed: int = 7,
) -> tuple[TestSession, Any]:
    spec = VIEWPORTS["desktop"]
    base_url = server.base_url
    parsed_base = urlparse(base_url)

    context = browser.new_context(
        viewport={"width": spec["width"], "height": spec["height"]},
        device_scale_factor=spec["device_scale_factor"],
        has_touch=False,
        is_mobile=False,
        record_video_dir=str(video_dir),
        record_video_size={"width": spec["width"], "height": spec["height"]},
    )
    context.add_init_script(_seed_init_script(seed))
    page = context.new_page()
    fetch_cdp = context.new_cdp_session(page)
    fetch_cdp.send(
        "Fetch.enable",
        {"patterns": [{"urlPattern": "*scratch-processor.js*", "requestStage": "Response"}]},
    )

    session = TestSession(
        page=page,
        context=context,
        cdp=None,
        viewport_name="desktop",
        width=spec["width"],
        height=spec["height"],
        use_clock=False,
        base_url=base_url,
        base=server.base,
        has_touch=False,
        _fetch_cdp=fetch_cdp,
    )

    def is_same_origin(p: Any) -> bool:
        if p.scheme != parsed_base.scheme:
            return False
        if p.netloc == parsed_base.netloc:
            return True
        if p.hostname in ("127.0.0.1", "localhost") and parsed_base.hostname in ("127.0.0.1", "localhost"):
            return p.port == parsed_base.port
        return False

    def on_fetch_paused(ev: dict[str, Any]) -> None:
        req_url = str(ev.get("request", {}).get("url", ""))
        status = ev.get("responseStatusCode")
        err_reason = ev.get("responseErrorReason")
        if status is not None:
            status_int = int(status)
            session.response_records.append((status_int, req_url))
            if status_int == 404:
                session.not_found_urls.append(req_url)
            if "/scratch-processor.js" in req_url:
                session.worklet_responses.append((status_int, req_url))
        try:
            if err_reason:
                fetch_cdp.send(
                    "Fetch.failRequest",
                    {"requestId": ev["requestId"], "errorReason": err_reason},
                )
            else:
                fetch_cdp.send(
                    "Fetch.continueResponse",
                    {"requestId": ev["requestId"]},
                )
        except Exception:
            pass

    def on_console(msg: ConsoleMessage) -> None:
        if msg.type == "error":
            session.console_errors.append(msg.text)

    def on_pageerror(err: Any) -> None:
        session.page_errors.append(str(err))

    def on_response(resp: Response) -> None:
        u = resp.url
        session.response_records.append((resp.status, u))
        if resp.status == 404:
            session.not_found_urls.append(u)
        if "/audio/in-a-heartbeat.mp3" in u:
            try:
                cl = int(resp.headers.get("content-length") or "0")
            except ValueError:
                cl = 0
            if cl == 0 and resp.status in (200, 206):
                try:
                    cl = len(resp.body())
                except Exception:
                    cl = 1
            session.audio_responses.append((resp.status, cl))
            session.audio_response_records.append((resp.status, cl, u))
        if "/scratch-processor.js" in u:
            session.worklet_responses.append((resp.status, u))

    def on_route(route: Route) -> None:
        u = route.request.url
        p = urlparse(u)
        if p.scheme in ("data", "blob", "about"):
            route.continue_()
            return
        if is_same_origin(p):
            route.continue_()
            return
        session.external_requests.append(u)
        route.abort()

    fetch_cdp.on("Fetch.requestPaused", on_fetch_paused)
    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("response", on_response)
    page.route("**/*", on_route)

    page.goto(f"{base_url}{SHOT_QUERY}", wait_until="domcontentloaded")
    page.wait_for_selector("canvas#game", state="attached", timeout=15000)
    page.wait_for_function(
        "() => Boolean(window.__nj && typeof window.__nj.snapshot === 'function')",
        timeout=15000,
    )
    page.wait_for_timeout(120)
    return session, page.video


def _pick_preferred_splice(session: TestSession) -> tuple[str, dict[str, Any]]:
    snap = session.snapshot()
    choices = snap.get("draftChoices") or []
    offered = [c["id"] for c in choices]
    for sid in PICK_PRIORITY:
        if sid in offered:
            return sid, pick_draft_card(session, patch_id=sid)
    return offered[0], pick_draft_card(session, index=0)


def _perform_realtime_parry(session: TestSession, wait_ms: int = 8000) -> dict[str, Any]:
    start_parries = int(session.snapshot()["stats"]["parries"])
    march_into_range(session, margin=10.0, max_turns=4)
    deadline = time.monotonic() + wait_ms / 1000.0
    while time.monotonic() < deadline:
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            return snap
        if int(snap["stats"]["parries"]) > start_parries:
            return snap
        en = snap.get("enemy")
        if not en:
            session.step(40)
            continue
        if en["phase"] == "windup_melee":
            rem = max(0, int(round(en["phaseDurationMs"] - en["phaseElapsedMs"])))
            hold_parry_in_blue(session, duration_ms=max(140, rem + 90), target_t=5.5, release=True)
            after = session.snapshot()
            if int(after["stats"]["parries"]) > start_parries:
                return after
            continue
        if en["phase"] == "approaching":
            march_into_range(session, margin=10.0, max_turns=2)
            session.step(120)
            continue
        session.step(60)
    return session.snapshot()


def _escape_aoe_realtime(session: TestSession, aoe: dict[str, Any]) -> None:
    snap = session.snapshot()
    cx_aoe = float(aoe["centerX"])
    half_w = float(aoe["halfWidth"])
    zx = float(snap["zombie"]["x"])
    if abs(zx - cx_aoe) > half_w + 12.0:
        return
    move_right = zx <= float(snap["xMin"]) + half_w + 24.0
    drv = scrub_to_T(
        session,
        0.3 if move_right else 4.7,
        direction="shortest",
        keep_grabbed=True,
        step_ms=16,
    )
    try:
        for _ in range(3):
            cur = session.snapshot()
            en = cur.get("enemy")
            if cur["runPhase"] != "playing" or not en or en["phase"] != "windup_aoe":
                break
            cur_aoe = en.get("aoeZone")
            if not cur_aoe:
                break
            cur_zx = float(cur["zombie"]["x"])
            if abs(cur_zx - float(cur_aoe["centerX"])) > float(cur_aoe["halfWidth"]) + 12.0:
                break
            if move_right:
                scrub_to_T(session, 4.7, direction="cw", keep_grabbed=True, step_ms=16, driver=drv)
                cur = session.snapshot()
                en = cur.get("enemy")
                if not en or en["phase"] != "windup_aoe":
                    break
                cur_aoe = en.get("aoeZone")
                if cur_aoe and abs(float(cur["zombie"]["x"]) - float(cur_aoe["centerX"])) > float(cur_aoe["halfWidth"]) + 12.0:
                    break
                scrub_to_T(session, 0.3, direction="shortest", keep_grabbed=True, step_ms=16, driver=drv)
            else:
                scrub_to_T(session, 0.3, direction="ccw", keep_grabbed=True, step_ms=16, driver=drv)
                cur = session.snapshot()
                en = cur.get("enemy")
                if not en or en["phase"] != "windup_aoe":
                    break
                cur_aoe = en.get("aoeZone")
                if cur_aoe and abs(float(cur["zombie"]["x"]) - float(cur_aoe["centerX"])) > float(cur_aoe["halfWidth"]) + 12.0:
                    break
                scrub_to_T(session, 4.7, direction="shortest", keep_grabbed=True, step_ms=16, driver=drv)
    finally:
        drv.up()
    session.step(120)


def _hold_parry_until_resolved(session: TestSession, max_wait_ms: int = 1200) -> None:
    drv = scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=16)
    waited = 0
    try:
        while waited < max_wait_ms:
            cur = session.snapshot()
            en = cur.get("enemy")
            if cur["runPhase"] != "playing" or not en:
                break
            if en["phase"] not in ("idle_ready", "windup_melee"):
                break
            session.step(32)
            waited += 32
    finally:
        drv.up()
        session.step(16)


def _play_realtime_wave(session: TestSession, max_cycles: int = 240) -> dict[str, Any]:
    for _ in range(max_cycles):
        snap = session.snapshot()
        if snap["runPhase"] != "playing":
            return snap
        enemy = snap.get("enemy")
        if enemy is None:
            session.step(32)
            continue

        aoe = enemy.get("aoeZone")
        if enemy["phase"] == "windup_aoe" and aoe is not None:
            _escape_aoe_realtime(session, aoe)
            continue

        if enemy["phase"] == "windup_melee":
            _hold_parry_until_resolved(session)
            continue

        if enemy["id"] == "executioner" and enemy["phase"] == "idle_ready":
            _hold_parry_until_resolved(session, max_wait_ms=1000)
            continue

        if snap["burnoutRemainingMs"] > 0:
            drv = scrub_to_T(session, 9.6, direction="shortest", keep_grabbed=True, step_ms=16)
            session.step(min(400, int(snap["burnoutRemainingMs"]) + 32))
            drv.up()
            continue

        dist = float(enemy["x"]) - float(snap["zombie"]["x"])
        if dist > float(enemy["attackRangePx"]) - 8.0:
            march_into_range(session, margin=10.0, max_turns=3)
            snap = session.snapshot()
            if snap["runPhase"] != "playing":
                return snap

        if enemy["shield"] > 0:
            perform_reverse_draw(session)
            continue

        if snap["heat"] >= 0.76 and snap["heat"] < snap["maxHeat"]:
            drv = scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=16)
            scrub_to_T(session, 9.25, direction="cw", keep_grabbed=False, step_ms=16, driver=drv)
            continue

        if enemy["phase"] in ("stunned", "vulnerable"):
            perform_chainsaw(session, cycles=4, step_ms=44)
        else:
            perform_chainsaw(session, cycles=2, step_ms=44)

    return session.snapshot()


def _probe_webm_metadata(browser: Any, video_path: Path) -> dict[str, Any]:
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(video_path.parent), **kwargs)

        def log_message(self, format: str, *args: Any) -> None:
            return

    class QuietHttpServer(http.server.ThreadingHTTPServer):
        def handle_error(self, request: Any, client_address: Any) -> None:
            return

    httpd = QuietHttpServer(("127.0.0.1", 0), QuietHandler)
    port = int(httpd.server_address[1])
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        ctx = browser.new_context(viewport={"width": 640, "height": 360})
        page = ctx.new_page()
        url = f"http://127.0.0.1:{port}/{video_path.name}"
        page.set_content(
            f'<html><body><video id="v" src="{url}" preload="metadata" muted></video></body></html>'
        )
        page.wait_for_function(
            "() => { const v = document.getElementById('v'); return v && Number.isFinite(v.duration) && v.duration > 0; }",
            timeout=15000,
        )
        meta = page.evaluate(
            "() => { const v = document.getElementById('v'); return { durationSec: v.duration, width: v.videoWidth, height: v.videoHeight }; }"
        )
        ctx.close()
        return {
            "durationSec": round(float(meta["durationSec"]), 2),
            "width": int(meta["width"]),
            "height": int(meta["height"]),
        }
    finally:
        httpd.shutdown()
        httpd.server_close()


def _write_summary_readme(outdir: Path, manifest: dict[str, Any]) -> None:
    rel_video = manifest["videoPath"]
    size_mb = manifest["sizeMB"]
    duration = manifest["durationSec"]
    res = manifest["resolution"]
    stats = manifest["stats"]
    ignored = manifest["ignoredOver20MB"]
    lines = [
        "# M5-T11 无头整局兜底录屏说明",
        "",
        f"- **本地路径**：`{rel_video}`",
        f"- **时长**：`{duration} s`（`{manifest['durationFormatted']}` ≤ `3:00`）",
        f"- **分辨率**：`{res}`",
        f"- **文件大小**：`{manifest['sizeBytes']} bytes`（`{size_mb:.2f} MB`，阈值 `20 MB`，超限忽略：`{ignored}`）",
        f"- **选取贴片**：`{', '.join(manifest['pickedSplices'])}`",
        f"- **通关战绩**：`elapsedActiveMs={stats['elapsedActiveMs']}`、`maxStreak={stats['maxStreak']}`、`parries={stats['parries']}`、`rips={stats['rips']}`、`overloads={stats['overloads']}`、`creditShown={stats['creditShown']}`",
        "- **录制方式**：`python3 tests/e2e/record_demo_m5_t11.py`（基于 Playwright 无头 Chromium `1280×720` 实时自动搓盘，经由 `?debug=1&hud=0` 全流程跑完标题屏 → 三波战斗与两次选牌 → 胜利结算 → 一键重开）。",
        "",
    ]
    (outdir / "README.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    outdir = (
        Path(sys.argv[1]).resolve()
        if len(sys.argv) > 1
        else (REPO_ROOT / "acceptance" / "m5-t11").resolve()
    )
    outdir.mkdir(parents=True, exist_ok=True)
    video_name = "demo-full-run.webm"
    final_video_path = (outdir / video_name).resolve()
    repo_root = REPO_ROOT.resolve()
    rel_video_path = (
        str(final_video_path.relative_to(repo_root))
        if final_video_path.is_relative_to(repo_root)
        else str(final_video_path)
    )

    env = _build_env()
    if "PLAYWRIGHT_BROWSERS_PATH" in env:
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = env["PLAYWRIGHT_BROWSERS_PATH"]

    server = PreviewServer(base="/")
    tmp_dir = Path(tempfile.mkdtemp(prefix="nj-m5t11-video-"))
    pw = None
    browser = None
    session: TestSession | None = None
    raw_video = None

    try:
        with step("build and start preview"):
            server.ensure_started(force_build=False)
            pw = sync_playwright().start()
            browser = pw.chromium.launch(
                headless=True,
                args=[
                    "--autoplay-policy=no-user-gesture-required",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                ],
            )

        with step("open title screen with video recording"):
            session, raw_video = _open_recorded_session(server, browser, tmp_dir, seed=7)
            session.step(900)
            title_snap = session.snapshot()
            assert_layout_clean(session, title_snap)
            if title_snap["runPhase"] != "title":
                raise AssertionError(f"Expected title phase, got {title_snap['runPhase']}")
            session.dismiss_title()
            session.verify_audio_asset_loaded()
            session.verify_worklet_asset_loaded()
            session.step(900)

        with step("wave 1 tutorial showcase and clear"):
            march_into_range(session, margin=10.0, max_turns=4)
            _perform_realtime_parry(session)
            perform_reverse_draw(session)
            mid_snap = session.snapshot()
            if mid_snap["runPhase"] == "playing" and int(mid_snap["stats"]["overloads"]) == 0:
                build_heat_and_discharge(session, target_heat=0.79)
            snap = _play_realtime_wave(session, max_cycles=90)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"Expected drafting after wave 1, got {snap['runPhase']}")
            session.step(900)
            assert_layout_clean(session)
            pick1, snap = _pick_preferred_splice(session)
            if snap["runPhase"] != "playing" or snap["wave"] != 2:
                raise AssertionError(f"Expected playing wave 2, got {snap['runPhase']} wave={snap['wave']}")
            session.step(700)

        with step("wave 2 shield knight and second draft"):
            snap = _play_realtime_wave(session, max_cycles=120)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"Expected drafting after wave 2, got {snap['runPhase']}")
            session.step(900)
            assert_layout_clean(session)
            pick2, snap = _pick_preferred_splice(session)
            if snap["runPhase"] != "playing" or snap["wave"] != 3:
                raise AssertionError(f"Expected playing wave 3, got {snap['runPhase']} wave={snap['wave']}")
            session.step(700)

        with step("wave 3 boss executioner and victory"):
            snap = _play_realtime_wave(session, max_cycles=240)
            if snap["runPhase"] != "victory":
                raise AssertionError(f"Expected victory after wave 3, got {snap['runPhase']}")
            session.step(1400)
            victory_snap = session.snapshot()
            assert_layout_clean(session, victory_snap)
            stats = assert_main_stats_complete(victory_snap, "desktop:m5_t11_demo")
            if victory_snap["stats"]["restartUnlocked"] is not True:
                raise AssertionError("Expected restartUnlocked=true")

        with step("restart into wave 1 and finalize video"):
            fresh = click_restart(session)
            if fresh["runPhase"] != "playing" or fresh["wave"] != 1:
                raise AssertionError(f"Expected playing wave 1 after restart, got {fresh['runPhase']}")
            session.step(800)
            march_into_range(session, margin=10.0, max_turns=2)
            perform_chainsaw(session, cycles=4, step_ms=48)
            session.step(500)
            session.verify_clean()

            raw_video_path = Path(raw_video.path())
            session.close()
            session = None
            shutil.move(str(raw_video_path), str(final_video_path))

        with step("probe recorded video metadata and write manifest"):
            meta = _probe_webm_metadata(browser, final_video_path)
            size_bytes = final_video_path.stat().st_size
            size_mb = size_bytes / (1024.0 * 1024.0)
            dur_s = float(meta["durationSec"])
            mins = int(dur_s // 60)
            rem_s = dur_s - mins * 60
            manifest = {
                "videoPath": rel_video_path,
                "sizeBytes": size_bytes,
                "sizeMB": round(size_mb, 3),
                "ignoredOver20MB": size_bytes > MAX_TRACKED_BYTES,
                "durationSec": round(dur_s, 2),
                "durationFormatted": f"{mins}:{rem_s:05.2f}",
                "resolution": f"{meta['width']}x{meta['height']}",
                "pickedSplices": [pick1, pick2],
                "stats": stats,
                "creditShown": True,
                "restartedCleanly": True,
            }
            (outdir / "manifest.json").write_text(
                json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            _write_summary_readme(outdir, manifest)
            print(json.dumps(manifest, ensure_ascii=False), flush=True)
        return 0
    finally:
        if session is not None:
            session.close()
        if browser is not None:
            try:
                browser.close()
            except Exception:
                pass
        if pw is not None:
            try:
                pw.stop()
            except Exception:
                pass
        server.stop()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
