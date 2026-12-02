from __future__ import annotations

import atexit
import os
import socket
import subprocess
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from playwright.sync_api import (
    Browser,
    BrowserContext,
    CDPSession,
    ConsoleMessage,
    Page,
    Playwright,
    Response,
    Route,
    sync_playwright,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
NODE_BIN_DIR = "/Users/zhouzuxuan/.nvm/versions/node/v24.16.0/bin"
CACHE_PLAYWRIGHT_DIR = "/Users/zhouzuxuan/Library/Caches/ms-playwright"

VIEWPORTS: dict[str, dict[str, Any]] = {
    "desktop": {
        "width": 1280,
        "height": 720,
        "device_scale_factor": 1,
        "has_touch": False,
        "is_mobile": False,
    },
    "mobile": {
        "width": 390,
        "height": 844,
        "device_scale_factor": 2,
        "has_touch": True,
        "is_mobile": True,
    },
}


def normalize_base(base: str) -> str:
    b = base.strip()
    if not b or b == "/":
        return "/"
    if not b.startswith("/"):
        b = "/" + b
    if not b.endswith("/"):
        b = b + "/"
    return b


def _build_env() -> dict[str, str]:
    env = os.environ.copy()
    current_path = env.get("PATH", "")
    if NODE_BIN_DIR not in current_path.split(":"):
        env["PATH"] = f"{NODE_BIN_DIR}:{current_path}" if current_path else NODE_BIN_DIR
    if os.path.isdir(CACHE_PLAYWRIGHT_DIR) and "PLAYWRIGHT_BROWSERS_PATH" not in env:
        env["PLAYWRIGHT_BROWSERS_PATH"] = CACHE_PLAYWRIGHT_DIR
    return env


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _seed_init_script(seed: int) -> str:
    return f"""
(() => {{
  let a = {int(seed) & 0xffffffff} >>> 0;
  Math.random = function() {{
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }};
}})();
"""


class PreviewServer:
    def __init__(self, base: str = "/") -> None:
        self.base = normalize_base(base)
        self._proc: subprocess.Popen[bytes] | None = None
        self._port: int | None = None
        self._built_checked = False

    def _server_env(self) -> dict[str, str]:
        env = _build_env()
        env["NJ_BASE"] = self.base
        return env

    @property
    def base_url(self) -> str:
        self.ensure_started()
        assert self._port is not None
        return f"http://127.0.0.1:{self._port}{self.base}"

    def ensure_built(self, force: bool = False) -> None:
        if self._built_checked and not force:
            return
        dist_index = REPO_ROOT / "dist" / "index.html"
        expected_src = f'src="{self.base}assets/'
        dist_matches = (
            dist_index.is_file()
            and expected_src in dist_index.read_text(encoding="utf-8")
        )
        if force or not dist_matches:
            res = subprocess.run(
                ["npm", "run", "build"],
                cwd=str(REPO_ROOT),
                env=self._server_env(),
                capture_output=True,
                text=True,
                check=False,
            )
            if res.returncode != 0:
                raise RuntimeError(
                    f"`npm run build` failed (exit {res.returncode}):\n{res.stdout}\n{res.stderr}"
                )
        self._built_checked = True

    def ensure_started(self, force_build: bool = False) -> str:
        if self._proc is not None and self._proc.poll() is None and self._port is not None:
            return f"http://127.0.0.1:{self._port}{self.base}"

        self.ensure_built(force=force_build)
        port = _find_free_port()
        cmd = [
            "npx",
            "vite",
            "preview",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--strictPort",
            "--base",
            self.base,
        ]
        self._proc = subprocess.Popen(
            cmd,
            cwd=str(REPO_ROOT),
            env=self._server_env(),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        self._port = port
        url = f"http://127.0.0.1:{port}{self.base}"
        deadline = time.monotonic() + 15.0
        while time.monotonic() < deadline:
            if self._proc.poll() is not None:
                out = (self._proc.stdout.read() if self._proc.stdout else b"").decode("utf-8", "replace")
                err = (self._proc.stderr.read() if self._proc.stderr else b"").decode("utf-8", "replace")
                raise RuntimeError(f"vite preview exited early:\n{out}\n{err}")
            try:
                with urllib.request.urlopen(url, timeout=0.5) as resp:
                    if resp.status == 200:
                        return url
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                time.sleep(0.05)

        self.stop()
        raise RuntimeError(f"Timed out waiting for vite preview at {url}")

    def stop(self) -> None:
        if self._proc is not None:
            if self._proc.poll() is None:
                self._proc.terminate()
                try:
                    self._proc.wait(timeout=3.0)
                except subprocess.TimeoutExpired:
                    self._proc.kill()
                    self._proc.wait(timeout=2.0)
            if self._proc.stdout:
                self._proc.stdout.close()
            if self._proc.stderr:
                self._proc.stderr.close()
            self._proc = None
            self._port = None
        self._built_checked = False


@dataclass
class TestSession:
    page: Page
    context: BrowserContext
    cdp: CDPSession | None
    viewport_name: str
    width: int
    height: int
    use_clock: bool
    base_url: str
    base: str = "/"
    has_touch: bool = False
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    external_requests: list[str] = field(default_factory=list)
    audio_responses: list[tuple[int, int]] = field(default_factory=list)
    audio_response_records: list[tuple[int, int, str]] = field(default_factory=list)
    worklet_responses: list[tuple[int, str]] = field(default_factory=list)
    not_found_urls: list[str] = field(default_factory=list)
    response_records: list[tuple[int, str]] = field(default_factory=list)
    _fetch_cdp: CDPSession | None = None
    _closed: bool = False
    sim_ms: float = 0.0

    def snapshot(self) -> dict[str, Any]:
        snap = self.page.evaluate(
            "() => window.__nj && typeof window.__nj.snapshot === 'function' ? window.__nj.snapshot() : null"
        )
        if snap is None:
            raise AssertionError("window.__nj.snapshot() is not available on ?debug=1")
        return snap

    def wait_real(self, ms: float) -> None:
        if ms <= 0:
            return
        if self.use_clock:
            time.sleep(ms / 1000.0)
            self.page.evaluate("() => 0")
        else:
            self.page.wait_for_timeout(ms)

    def step(self, ms: float) -> None:
        if ms <= 0:
            return
        if self.use_clock:
            step_ms = int(round(ms))
            self.page.clock.run_for(step_ms)
            self.sim_ms += float(step_ms)
        else:
            self.page.wait_for_timeout(ms)
            self.sim_ms += float(ms)

    def fast_advance(self, ms: float) -> None:
        rem = int(round(ms))
        if rem <= 0:
            return
        if not self.use_clock:
            self.step(rem)
            return
        total = rem
        while rem > 0:
            chunk = min(48, rem)
            self.page.clock.fast_forward(chunk)
            rem -= chunk
        self.sim_ms += float(total)

    def tick_frames(self, frames: int = 1, frame_ms: int = 16) -> None:
        total = frames * frame_ms
        self.step(total)

    def resize(self, viewport_name: str) -> None:
        spec = VIEWPORTS[viewport_name]
        self.viewport_name = viewport_name
        self.width = spec["width"]
        self.height = spec["height"]
        self.page.set_viewport_size({"width": self.width, "height": self.height})
        self.step(32)

    def verify_clean(self) -> None:
        if self.console_errors:
            raise AssertionError(f"Console errors detected: {self.console_errors}")
        if self.page_errors:
            raise AssertionError(f"Uncaught page errors detected: {self.page_errors}")
        if self.external_requests:
            raise AssertionError(f"External network requests forbidden: {self.external_requests}")
        if self.not_found_urls:
            raise AssertionError(f"HTTP 404 responses detected: {self.not_found_urls}")

    def verify_audio_asset_loaded(self, expected_status: int | None = None, timeout_s: float = 15.0) -> None:
        deadline = time.monotonic() + timeout_s
        while not self.audio_responses and time.monotonic() < deadline:
            self.wait_real(25)
        if not self.audio_responses:
            raise AssertionError("Expected request for audio/in-a-heartbeat.mp3 was not observed")
        allowed = (expected_status,) if expected_status is not None else (200, 206)
        ok = any(status in allowed and length > 0 for status, length in self.audio_responses)
        if not ok:
            raise AssertionError(f"audio/in-a-heartbeat.mp3 bad responses: {self.audio_responses}")

    def verify_worklet_asset_loaded(self, expected_status: int = 200, timeout_s: float = 15.0) -> None:
        deadline = time.monotonic() + timeout_s
        while not self.worklet_responses and time.monotonic() < deadline:
            self.wait_real(25)
        if not self.worklet_responses:
            raise AssertionError("Expected request for scratch-processor.js was not observed")
        ok = all(status == expected_status for status, _ in self.worklet_responses)
        if not ok:
            raise AssertionError(f"scratch-processor.js bad responses: {self.worklet_responses}")

    def dismiss_title(self, x: float | None = None, y: float | None = None) -> dict[str, Any]:
        snap = self.snapshot()
        if snap.get("runPhase") != "title":
            return snap
        if x is None or y is None:
            title_rect = (snap.get("uiRects") or {}).get("title")
            if title_rect:
                x = float(title_rect["x"]) + float(title_rect["w"]) / 2.0
                y = float(title_rect["y"]) + float(title_rect["h"]) * 0.75
            else:
                vp = snap["viewport"]
                x = float(vp["w"]) / 2.0
                y = float(vp["h"]) * 0.75
        if self.has_touch:
            self.page.touchscreen.tap(float(x), float(y))
        else:
            self.page.mouse.click(float(x), float(y))
        self.step(32)
        return self.snapshot()

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        self._fetch_cdp = None
        try:
            self.context.close()
        except Exception:
            pass


class BrowserHarness:
    def __init__(self, base: str = "/", target_url: str | None = None) -> None:
        self.target_url = target_url.strip() if target_url else None
        if self.target_url:
            parsed = urlparse(self.target_url)
            if not parsed.scheme or not parsed.netloc:
                raise ValueError(f"Invalid target_url: {target_url}")
            self.base = normalize_base(parsed.path or "/")
            self._normalized_target_url = f"{parsed.scheme}://{parsed.netloc}{self.base}"
            self.server: PreviewServer | None = None
        else:
            self.base = normalize_base(base)
            self._normalized_target_url = None
            self.server = PreviewServer(base=self.base)
        self._pw: Playwright | None = None
        self._browser: Browser | None = None

    def ensure_ready(self, force_build: bool = False) -> None:
        if self.server is not None:
            self.server.ensure_started(force_build=force_build)
        if self._browser is None:
            env = _build_env()
            if "PLAYWRIGHT_BROWSERS_PATH" in env:
                os.environ["PLAYWRIGHT_BROWSERS_PATH"] = env["PLAYWRIGHT_BROWSERS_PATH"]
            self._pw = sync_playwright().start()
            self._browser = self._pw.chromium.launch(
                headless=True,
                args=[
                    "--autoplay-policy=no-user-gesture-required",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                ],
            )

    def open_session(
        self,
        viewport: str = "desktop",
        use_clock: bool = True,
        seed: int | None = None,
        url_query: str = "?debug=1",
        base: str | None = None,
        skip_title: bool = True,
    ) -> TestSession:
        if base is not None and self.server is not None:
            norm = normalize_base(base)
            if norm != self.server.base:
                self.server.stop()
                self.server = PreviewServer(base=norm)
                self.base = norm

        self.ensure_ready()
        assert self._browser is not None
        spec = VIEWPORTS[viewport]
        if self._normalized_target_url is not None:
            base_url = self._normalized_target_url
        else:
            assert self.server is not None
            base_url = self.server.base_url
        parsed_base = urlparse(base_url)

        context = self._browser.new_context(
            viewport={"width": spec["width"], "height": spec["height"]},
            device_scale_factor=spec["device_scale_factor"],
            has_touch=spec["has_touch"],
            is_mobile=spec["is_mobile"],
        )
        if seed is not None:
            context.add_init_script(_seed_init_script(seed))

        page = context.new_page()
        cdp = context.new_cdp_session(page) if spec["has_touch"] else None
        fetch_cdp = context.new_cdp_session(page)
        fetch_cdp.send(
            "Fetch.enable",
            {"patterns": [{"urlPattern": "*scratch-processor.js*", "requestStage": "Response"}]},
        )

        session = TestSession(
            page=page,
            context=context,
            cdp=cdp,
            viewport_name=viewport,
            width=spec["width"],
            height=spec["height"],
            use_clock=use_clock,
            base_url=base_url,
            base=self.base,
            has_touch=bool(spec["has_touch"]),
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

        if use_clock:
            page.clock.install()

        query = (
            url_query
            if (not url_query or url_query.startswith("?") or url_query.startswith("#"))
            else f"?{url_query}"
        )
        page.goto(f"{base_url}{query}", wait_until="domcontentloaded")
        page.wait_for_selector("canvas#game", state="attached", timeout=15000)
        if use_clock:
            for _ in range(20):
                has_nj = page.evaluate("() => Boolean(window.__nj && typeof window.__nj.snapshot === 'function')")
                if has_nj:
                    break
                page.clock.run_for(16)
        else:
            page.wait_for_function("() => Boolean(window.__nj && typeof window.__nj.snapshot === 'function')", timeout=15000)
            page.wait_for_timeout(32)

        if skip_title:
            snap = session.snapshot()
            if snap.get("runPhase") == "title":
                after = session.dismiss_title()
                if after.get("runPhase") != "playing":
                    raise AssertionError(
                        f"Expected runPhase='playing' after dismissing title, got {after.get('runPhase')}"
                    )

        return session

    def abandon(self) -> None:
        self._browser = None
        self._pw = None
        if self.server is not None:
            self.server.stop()

    def shutdown(self) -> None:
        if self._browser is not None:
            try:
                self._browser.close()
            except Exception:
                pass
            self._browser = None
        if self._pw is not None:
            try:
                self._pw.stop()
            except Exception:
                pass
            self._pw = None
        if self.server is not None:
            self.server.stop()


_GLOBAL_HARNESS: BrowserHarness | None = None


def get_harness(base: str = "/", target_url: str | None = None) -> BrowserHarness:
    global _GLOBAL_HARNESS
    norm = normalize_base(base)
    if _GLOBAL_HARNESS is not None and (
        _GLOBAL_HARNESS.base != norm or _GLOBAL_HARNESS.target_url != target_url
    ):
        _GLOBAL_HARNESS.shutdown()
        _GLOBAL_HARNESS = None
    if _GLOBAL_HARNESS is None:
        _GLOBAL_HARNESS = BrowserHarness(base=base, target_url=target_url)
        atexit.register(_GLOBAL_HARNESS.shutdown)
    return _GLOBAL_HARNESS
