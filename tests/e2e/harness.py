"""Singleton Vite preview server, Playwright Chromium lifecycle, and session guards."""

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
    # Deterministic Mulberry32 PRNG injected on the browser window for reproducible draft draws.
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
    """Manages a singleton `vite preview` instance serving `dist/` on localhost."""

    def __init__(self) -> None:
        self._proc: subprocess.Popen[bytes] | None = None
        self._port: int | None = None
        self._built_checked = False

    @property
    def base_url(self) -> str:
        self.ensure_started()
        assert self._port is not None
        return f"http://127.0.0.1:{self._port}"

    def ensure_built(self, force: bool = False) -> None:
        if self._built_checked and not force:
            return
        dist_index = REPO_ROOT / "dist" / "index.html"
        if force or not dist_index.is_file():
            res = subprocess.run(
                ["npm", "run", "build"],
                cwd=str(REPO_ROOT),
                env=_build_env(),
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
            return f"http://127.0.0.1:{self._port}"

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
        ]
        self._proc = subprocess.Popen(
            cmd,
            cwd=str(REPO_ROOT),
            env=_build_env(),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        self._port = port
        url = f"http://127.0.0.1:{port}/"
        deadline = time.monotonic() + 15.0
        while time.monotonic() < deadline:
            if self._proc.poll() is not None:
                out = (self._proc.stdout.read() if self._proc.stdout else b"").decode("utf-8", "replace")
                err = (self._proc.stderr.read() if self._proc.stderr else b"").decode("utf-8", "replace")
                raise RuntimeError(f"vite preview exited early:\n{out}\n{err}")
            try:
                with urllib.request.urlopen(url, timeout=0.5) as resp:
                    if resp.status == 200:
                        return f"http://127.0.0.1:{port}"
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


@dataclass
class TestSession:
    """Isolated Playwright page + context with clock, network, and error collectors."""

    page: Page
    context: BrowserContext
    cdp: CDPSession | None
    viewport_name: str
    width: int
    height: int
    use_clock: bool
    base_url: str
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    external_requests: list[str] = field(default_factory=list)
    audio_responses: list[tuple[int, int]] = field(default_factory=list)
    _closed: bool = False

    def snapshot(self) -> dict[str, Any]:
        snap = self.page.evaluate(
            "() => window.__nj && typeof window.__nj.snapshot === 'function' ? window.__nj.snapshot() : null"
        )
        if snap is None:
            raise AssertionError("window.__nj.snapshot() is not available on ?debug=1")
        return snap

    def step(self, ms: float) -> None:
        """Advance deterministic clock (in 16ms-friendly slices) or real wall clock."""
        if ms <= 0:
            return
        if self.use_clock:
            self.page.clock.run_for(int(round(ms)))
        else:
            self.page.wait_for_timeout(ms)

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

    def verify_audio_asset_loaded(self) -> None:
        deadline = time.monotonic() + 3.0
        while not self.audio_responses and time.monotonic() < deadline:
            self.step(32)
        if not self.audio_responses:
            raise AssertionError("Expected request for /audio/in-a-heartbeat.mp3 was not observed")
        ok = any(status in (200, 206) and length > 0 for status, length in self.audio_responses)
        if not ok:
            raise AssertionError(f"/audio/in-a-heartbeat.mp3 bad responses: {self.audio_responses}")

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            self.context.close()
        except Exception:
            pass


class BrowserHarness:
    """Singleton Playwright Chromium browser + preview server coordinator."""

    def __init__(self) -> None:
        self.server = PreviewServer()
        self._pw: Playwright | None = None
        self._browser: Browser | None = None

    def ensure_ready(self, force_build: bool = False) -> None:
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
    ) -> TestSession:
        self.ensure_ready()
        assert self._browser is not None
        spec = VIEWPORTS[viewport]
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

        session = TestSession(
            page=page,
            context=context,
            cdp=cdp,
            viewport_name=viewport,
            width=spec["width"],
            height=spec["height"],
            use_clock=use_clock,
            base_url=base_url,
        )

        def on_console(msg: ConsoleMessage) -> None:
            if msg.type == "error":
                session.console_errors.append(msg.text)

        def on_pageerror(err: Any) -> None:
            session.page_errors.append(str(err))

        def on_response(resp: Response) -> None:
            u = resp.url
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

        def on_route(route: Route) -> None:
            u = route.request.url
            p = urlparse(u)
            if p.scheme in ("data", "blob", "about"):
                route.continue_()
                return
            if p.scheme in ("http", "https") and p.hostname in ("127.0.0.1", "localhost") and p.port == parsed_base.port:
                route.continue_()
                return
            session.external_requests.append(u)
            route.abort()

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("response", on_response)
        page.route("**/*", on_route)

        if use_clock:
            page.clock.install()

        page.goto(f"{base_url}/{url_query}", wait_until="domcontentloaded")
        page.wait_for_selector("canvas#game", state="attached", timeout=5000)
        if use_clock:
            for _ in range(10):
                has_nj = page.evaluate("() => Boolean(window.__nj && typeof window.__nj.snapshot === 'function')")
                if has_nj:
                    break
                page.clock.run_for(16)
        else:
            page.wait_for_function("() => Boolean(window.__nj && typeof window.__nj.snapshot === 'function')", timeout=5000)
            page.wait_for_timeout(32)

        return session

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
        self.server.stop()


_GLOBAL_HARNESS: BrowserHarness | None = None


def get_harness() -> BrowserHarness:
    global _GLOBAL_HARNESS
    if _GLOBAL_HARNESS is None:
        _GLOBAL_HARNESS = BrowserHarness()
        atexit.register(_GLOBAL_HARNESS.shutdown)
    return _GLOBAL_HARNESS
