from __future__ import annotations

import argparse
import base64
import contextlib
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Iterator

from .actions import (
    RAD_PER_FRAME,
    PointerDriver,
    perform_chainsaw,
    pick_draft_card,
    start_run,
)
from .assertions import assert_layout_clean
from .harness import REPO_ROOT, TestSession, get_harness

STEP_LIMIT_S = 150
TOTAL_LIMIT_S = 900
DRAW_P95_LIMIT_MS = 8.0
SHOT_QUERY = "?debug=1&hud=0"
ENTITIES = ("zombie", "penitent", "shield_knight", "executioner")

RIP_FLASH_HIT = {
    "type": "hit",
    "actionType": "rip",
    "damage": 30,
    "hpDamage": 30,
    "isCrit": True,
    "isRanged": False,
}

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


def fast_advance(session: TestSession, ms: float) -> None:
    rem = int(round(ms))
    if rem <= 0:
        return
    if not session.use_clock:
        session.step(rem)
        return
    while rem > 0:
        chunk = min(48, rem)
        session.page.clock.fast_forward(chunk)
        rem -= chunk


class FastPointer:
    def __init__(self, session: TestSession, snap: dict[str, Any] | None = None) -> None:
        self.session = session
        self.drv = PointerDriver(session)
        s = snap or session.snapshot()
        self.cx = float(s["disc"]["cx"])
        self.cy = float(s["disc"]["cy"])
        self.r = float(s["disc"]["R"])
        self.w = float(s["viewport"]["w"])
        self.x = self.cx
        self.y = self.cy
        self.is_down = False

    def down(self, x: float, y: float) -> None:
        self.drv.down(x, y)
        fast_advance(self.session, 16)
        self.x = self.drv.x
        self.y = self.drv.y
        self.is_down = True

    def move(self, x: float, y: float) -> None:
        self.drv.move(x, y)
        self.x = self.drv.x
        self.y = self.drv.y

    def up(self) -> None:
        if not self.is_down or _timed_out:
            self.is_down = False
            self.drv.is_down = False
            return
        self.drv.up()
        fast_advance(self.session, 16)
        self.is_down = False

    def drag_frames(
        self,
        d_frames: float,
        step_ms: int = 40,
        y_offset: float = 0.0,
        keep_grabbed: bool = True,
    ) -> None:
        dx = d_frames * RAD_PER_FRAME * 0.45 * self.r
        margin = 16.0
        target_y = self.cy + y_offset * self.r
        rem = dx
        if not self.is_down:
            if abs(dx) > self.w * 0.3:
                start_x = (self.w - margin) if dx < 0 else margin
            else:
                start_x = self.cx
            self.down(start_x, target_y)
        while abs(rem) > 0.25:
            lo = margin - self.x
            hi = (self.w - margin) - self.x
            if (rem < 0 and self.x + rem < margin) or (rem > 0 and self.x + rem > self.w - margin):
                if (rem < 0 and abs(lo) >= 24.0) or (rem > 0 and abs(hi) >= 24.0):
                    part = lo if rem < 0 else hi
                    self.move(self.x + part, target_y)
                    fast_advance(self.session, step_ms)
                    rem -= part
                self.up()
                regrab_x = (self.w - margin) if rem < 0 else margin
                self.down(regrab_x, target_y)
                continue
            self.move(self.x + rem, target_y)
            fast_advance(self.session, step_ms)
            rem = 0.0
        if not keep_grabbed:
            self.up()


def fast_scrub_to_T(
    session: TestSession,
    target_t: float,
    direction: str = "shortest",
    keep_grabbed: bool = True,
    step_ms: int = 40,
    ptr: FastPointer | None = None,
) -> FastPointer:
    snap = session.snapshot()
    drv = ptr or FastPointer(session, snap)
    for idx in range(3):
        cur_t = (snap if idx == 0 else session.snapshot())["T"] % 12.0
        tgt_m = target_t % 12.0
        d = direction if idx == 0 else "shortest"
        if d == "cw":
            df = (tgt_m - cur_t) % 12.0
        elif d == "ccw":
            df = -((cur_t - tgt_m) % 12.0)
        else:
            df = ((tgt_m - cur_t + 6.0) % 12.0) - 6.0
        if abs(df) <= 0.05:
            if not drv.is_down:
                drv.down(drv.cx, drv.cy)
            break
        drv.drag_frames(df, step_ms=step_ms, keep_grabbed=True)
    if not keep_grabbed:
        drv.up()
    return drv


def fast_march_into_range(
    session: TestSession,
    margin: float = 10.0,
    max_turns: int = 6,
) -> dict[str, Any]:
    snap = session.snapshot()
    enemy = snap.get("enemy")
    if not enemy:
        return snap
    if enemy["x"] - snap["zombie"]["x"] <= enemy["attackRangePx"] - margin or snap["zombie"]["x"] >= snap["xMax"] - 1.5:
        return snap
    drv = FastPointer(session, snap)
    try:
        for _ in range(max_turns):
            cur = session.snapshot()
            en = cur.get("enemy")
            if not en:
                break
            if en["x"] - cur["zombie"]["x"] <= en["attackRangePx"] - margin or cur["zombie"]["x"] >= cur["xMax"] - 1.5:
                break
            cur_t = cur["T"] % 12.0
            if cur_t > 4.8:
                drv.drag_frames((0.2 - cur_t) % 12.0, step_ms=32, keep_grabbed=True)
                cur_t = 0.2
            elif cur_t < 0.2:
                drv.drag_frames(0.2 - cur_t, step_ms=32, keep_grabbed=True)
                cur_t = 0.2
            drv.drag_frames(4.8 - cur_t, step_ms=32, keep_grabbed=True)
            after_fwd = session.snapshot()
            en_after = after_fwd.get("enemy")
            if en_after and (
                en_after["x"] - after_fwd["zombie"]["x"] <= en_after["attackRangePx"] - margin
                or after_fwd["zombie"]["x"] >= after_fwd["xMax"] - 1.5
            ):
                break
            drv.drag_frames(-4.6, step_ms=32, keep_grabbed=True)
    finally:
        drv.up()
    return session.snapshot()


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


def fast_clear_wave(session: TestSession, max_loops: int = 28) -> dict[str, Any]:
    for _ in range(max_loops):
        snap = session.snapshot()
        if snap["runPhase"] in ("victory", "defeat"):
            raise AssertionError(f"Unexpected runPhase={snap['runPhase']} during wave clear")
        if snap["runPhase"] != "playing":
            return snap
        enemy = snap.get("enemy")
        if enemy is None:
            fast_advance(session, 32)
            continue
        if enemy["phase"] == "windup_melee":
            rem = enemy["phaseDurationMs"] - enemy["phaseElapsedMs"]
            drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, max(60, int(rem) + 40))
            drv.up()
            continue
        if enemy["phase"] == "windup_aoe" and enemy.get("aoeZone") is not None:
            aoe = enemy["aoeZone"]
            if abs(snap["zombie"]["x"] - aoe["centerX"]) <= aoe["halfWidth"] + 6.0:
                drv = fast_scrub_to_T(session, 4.8, direction="shortest", keep_grabbed=True, step_ms=32)
                drv.drag_frames(-4.6, step_ms=32, keep_grabbed=False)
                fast_advance(session, 200)
                continue
        if snap["burnoutRemainingMs"] > 0:
            drv = fast_scrub_to_T(session, 10.0, direction="shortest", keep_grabbed=True, step_ms=32)
            fast_advance(session, int(snap["burnoutRemainingMs"]) + 48)
            drv.up()
            continue
        dist = enemy["x"] - snap["zombie"]["x"]
        if dist > enemy["attackRangePx"] - 6.0:
            fast_march_into_range(session, margin=10.0, max_turns=4)
            snap = session.snapshot()
            if snap["runPhase"] != "playing":
                return snap
        if snap["heat"] >= 0.76 and snap["heat"] < snap["maxHeat"]:
            drv = fast_scrub_to_T(session, 8.75, direction="cw", keep_grabbed=True, step_ms=32)
            drv.drag_frames(0.55, step_ms=40, keep_grabbed=False)
            continue
        drv = fast_scrub_to_T(session, 5.95, direction="shortest", keep_grabbed=True, step_ms=32)
        for _ in range(2):
            drv.drag_frames(2.25, step_ms=40, keep_grabbed=True)
            drv.drag_frames(-2.25, step_ms=40, keep_grabbed=True)
            cur = session.snapshot()
            if cur["runPhase"] != "playing" or cur["burnoutRemainingMs"] > 0:
                break
            if cur["heat"] >= 0.76 and cur["heat"] < cur["maxHeat"]:
                drv.drag_frames(3.3, step_ms=40, keep_grabbed=True)
                break
        drv.up()
    return session.snapshot()


def pick_safe_draft_card(session: TestSession) -> dict[str, Any]:
    snap = session.snapshot()
    choices = snap.get("draftChoices") or []
    for idx, ch in enumerate(choices):
        if ch.get("id") != "seam_arc_splice":
            return pick_draft_card(session, index=idx)
    return pick_draft_card(session, index=0)


def pose_separated_scene(session: TestSession, min_dist: float) -> dict[str, Any]:
    snap = session.snapshot()
    dist = snap["enemy"]["x"] - snap["zombie"]["x"]
    if dist < min_dist:
        cur_t = snap["T"] % 12.0
        drv = FastPointer(session, snap)
        drv.down(drv.w - 16.0, drv.cy)
        if cur_t >= 7.5:
            drv.drag_frames((0.2 - cur_t) % 12.0, step_ms=32, keep_grabbed=True)
        else:
            drv.drag_frames(0.2 - cur_t, step_ms=32, keep_grabbed=True)
        for _ in range(8):
            cur = session.snapshot()
            if cur["enemy"]["x"] - cur["zombie"]["x"] >= min_dist + 40.0 or cur["zombie"]["x"] <= cur["xMin"] + 2.0:
                break
            drv.drag_frames(-7.3, step_ms=32, keep_grabbed=True)
            drv.drag_frames(-4.7, step_ms=32, keep_grabbed=True)
        fast_scrub_to_T(session, 0.2, direction="shortest", keep_grabbed=True, step_ms=32, ptr=drv)
        fast_advance(session, 300)
        for _ in range(4):
            cur = session.snapshot()
            d = cur["enemy"]["x"] - cur["zombie"]["x"]
            if cur["enemy"]["phase"] != "approaching" or d <= min_dist:
                break
            fast_advance(session, 100)
        drv.up()
        return session.snapshot()

    drv = FastPointer(session, snap)
    drv.down(drv.cx, drv.cy)
    for _ in range(8):
        cur = session.snapshot()
        d = cur["enemy"]["x"] - cur["zombie"]["x"]
        if cur["enemy"]["phase"] != "approaching" or d <= min_dist:
            break
        fast_advance(session, 120)
    drv.up()
    return session.snapshot()


def character_crop_box(snap: dict[str, Any], entity: str) -> dict[str, float]:
    vp = snap["viewport"]
    w = float(vp["w"])
    bf_h = float(vp["bfH"])
    ground_y = 0.85 * bf_h
    hz = 0.55 * bf_h
    u = min(hz, 0.55 * w)
    if entity == "zombie":
        cx = float(snap["zombie"]["x"]) + 0.08 * hz
        box_w = 0.85 * u
        box_h = 1.08 * u
    elif entity == "penitent":
        cx = float(snap["enemy"]["x"]) - 0.06 * u
        box_w = 0.65 * u
        box_h = 1.08 * u
    elif entity == "shield_knight":
        cx = float(snap["enemy"]["x"]) - 0.02 * u
        box_w = 0.72 * u
        box_h = 1.08 * u
    else:
        cx = float(snap["enemy"]["x"]) + 0.06 * u
        box_w = 0.82 * u
        box_h = 1.08 * u
    left = max(0.0, min(w - box_w, cx - box_w / 2.0))
    top = max(0.0, ground_y - box_h + 4.0)
    return {"x": left, "y": top, "w": box_w, "h": box_h}


def capture_entity_shots(
    viewport: str,
    outdir: Path,
    prefix: str,
    include_statuses: bool,
) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: {prefix} open"):
        session = harness.open_session(viewport=viewport, use_clock=True, seed=7, url_query=SHOT_QUERY)
    crops: dict[str, Any] = {}
    statuses: dict[str, Any] = {}
    min_gap = 195.0 if viewport == "desktop" else 135.0
    try:
        with step(f"{viewport}: {prefix} zombie"):
            start_run(session)
            session.step(96)
            snap = session.snapshot()
            assert_layout_clean(session, snap)
            crops["zombie"] = {
                "path": str(outdir / f"{prefix}-zombie-{viewport}.png"),
                "box": character_crop_box(snap, "zombie"),
            }
            session.page.screenshot(path=crops["zombie"]["path"])

        with step(f"{viewport}: {prefix} penitent"):
            snap = pose_separated_scene(session, min_gap)
            if snap["enemy"]["id"] != "penitent":
                raise AssertionError(f"{viewport}: expected penitent, got {snap['enemy']['id']}")
            assert_layout_clean(session, snap)
            crops["penitent"] = {
                "path": str(outdir / f"{prefix}-penitent-{viewport}.png"),
                "box": character_crop_box(snap, "penitent"),
            }
            session.page.screenshot(path=crops["penitent"]["path"])

        if include_statuses:
            with step(f"{viewport}: status stunned"):
                snap = session.snapshot()
                engage_margin = snap["enemy"]["attackRangePx"] * 0.25
                fast_march_into_range(session, margin=engage_margin, max_turns=6)
                drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
                for _ in range(25):
                    snap = session.snapshot()
                    en = snap["enemy"]
                    phase = en["phase"]
                    if phase == "stunned":
                        break
                    if not snap.get("isParrying"):
                        drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32, ptr=drv)
                    if phase == "windup_melee":
                        rem = en["phaseDurationMs"] - en["phaseElapsedMs"]
                        fast_advance(session, max(60, int(rem) + 40))
                    elif phase == "idle_ready":
                        rem = en["phaseDurationMs"] - en["phaseElapsedMs"]
                        fast_advance(session, max(120, int(rem) + 40))
                    else:
                        fast_advance(session, 400)
                drv.up()
                fast_advance(session, 80)
                snap = session.snapshot()
                if snap["enemy"]["phase"] != "stunned":
                    raise AssertionError(f"{viewport}: expected stunned, got {snap['enemy']['phase']}")
                assert_layout_clean(session, snap)
                stun_path = str(outdir / f"status-stunned-{viewport}.png")
                session.page.screenshot(path=stun_path)
                statuses["stunned"] = {"path": stun_path, "phase": snap["enemy"]["phase"]}

        with step(f"{viewport}: {prefix} shield_knight"):
            snap = fast_clear_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting after wave 1, got {snap['runPhase']}")
            pick_safe_draft_card(session)
            snap = pose_separated_scene(session, min_gap)
            if snap["enemy"]["id"] != "shield_knight" or snap["enemy"]["shield"] <= 0:
                raise AssertionError(f"{viewport}: expected shielded shield_knight, got {snap['enemy']}")
            assert_layout_clean(session, snap)
            crops["shield_knight"] = {
                "path": str(outdir / f"{prefix}-shield_knight-{viewport}.png"),
                "box": character_crop_box(snap, "shield_knight"),
            }
            session.page.screenshot(path=crops["shield_knight"]["path"])

        with step(f"{viewport}: {prefix} executioner"):
            snap = fast_clear_wave(session)
            if snap["runPhase"] != "drafting":
                raise AssertionError(f"{viewport}: expected drafting after wave 2, got {snap['runPhase']}")
            pick_safe_draft_card(session)
            snap = pose_separated_scene(session, min_gap)
            if snap["enemy"]["id"] != "executioner":
                raise AssertionError(f"{viewport}: expected executioner, got {snap['enemy']['id']}")
            assert_layout_clean(session, snap)
            crops["executioner"] = {
                "path": str(outdir / f"{prefix}-executioner-{viewport}.png"),
                "box": character_crop_box(snap, "executioner"),
            }
            session.page.screenshot(path=crops["executioner"]["path"])

        if include_statuses:
            with step(f"{viewport}: status flashing"):
                t_now = session.page.evaluate("() => Date.now()")
                session.page.clock.pause_at(t_now)
                try:
                    session.page.evaluate(
                        "(payload) => window.__nj.inject(payload)",
                        {"feedbacks": [RIP_FLASH_HIT], "actions": []},
                    )
                    session.step(16)
                    snap = session.snapshot()
                    assert_layout_clean(session, snap)
                    flash_info = session.page.evaluate(
                        """() => {
  const c = document.getElementById('game');
  const ctx = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const sn = window.__nj.snapshot();
  const u = Math.min(0.55 * sn.viewport.bfH, 0.55 * sn.viewport.w);
  const x0 = Math.max(0, Math.round((sn.enemy.x - 0.12 * u) * dpr));
  const y0 = Math.max(0, Math.round((0.85 * sn.viewport.bfH - 0.65 * u) * dpr));
  const rw = Math.max(4, Math.round(0.24 * u * dpr));
  const rh = Math.max(4, Math.round(0.30 * u * dpr));
  const data = ctx.getImageData(x0, y0, rw, rh).data;
  let boneCount = 0;
  const total = rw * rh;
  let sample = null;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 255 && data[i + 1] === 248 && data[i + 2] === 231) {
      boneCount += 1;
      if (!sample) sample = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    }
  }
  return { boneRatio: boneCount / total, boneCount, total, sample };
}"""
                    )
                    if flash_info["boneRatio"] < 0.35 or flash_info["sample"] is None:
                        raise AssertionError(f"{viewport}: expected bone flash fill >= 0.35, got {flash_info}")
                    flash_path = str(outdir / f"status-flashing-{viewport}.png")
                    session.page.screenshot(path=flash_path)
                    statuses["flashing"] = {
                        "path": flash_path,
                        "enemyId": snap["enemy"]["id"],
                        "pixel": flash_info["sample"],
                        "boneRatio": round(flash_info["boneRatio"], 3),
                    }
                finally:
                    session.page.clock.resume()
                fast_advance(session, 200)

            with step(f"{viewport}: status vulnerable"):
                snap = session.snapshot()
                engage_margin = snap["enemy"]["attackRangePx"] * 0.25
                fast_march_into_range(session, margin=engage_margin, max_turns=6)
                drv = fast_scrub_to_T(session, 5.5, direction="shortest", keep_grabbed=True, step_ms=32)
                for _ in range(30):
                    snap = session.snapshot()
                    en = snap["enemy"]
                    phase = en["phase"]
                    if phase in ("windup_aoe", "vulnerable"):
                        break
                    if phase in ("windup_melee", "stunned"):
                        rem = en["phaseDurationMs"] - en["phaseElapsedMs"]
                        fast_advance(session, max(60, int(rem) + 40))
                    elif phase == "idle_ready":
                        fast_advance(session, 80)
                    else:
                        fast_advance(session, 400)
                if session.snapshot()["enemy"]["phase"] == "windup_aoe":
                    drv.drag_frames(-5.3, step_ms=32, keep_grabbed=True)
                    en_aoe = session.snapshot()["enemy"]
                    if en_aoe["phase"] == "windup_aoe":
                        rem = en_aoe["phaseDurationMs"] - en_aoe["phaseElapsedMs"]
                        fast_advance(session, max(80, int(rem) + 60))
                drv.up()
                fast_advance(session, 64)
                snap = session.snapshot()
                if snap["enemy"]["phase"] != "vulnerable":
                    raise AssertionError(f"{viewport}: expected vulnerable, got {snap['enemy']['phase']}")
                assert_layout_clean(session, snap)
                vuln_path = str(outdir / f"status-vulnerable-{viewport}.png")
                session.page.screenshot(path=vuln_path)
                statuses["vulnerable"] = {"path": vuln_path, "phase": snap["enemy"]["phase"]}

        session.verify_clean()
        return {"viewport": viewport, "crops": crops, "statuses": statuses}
    finally:
        _safe_close_session(session)


def measure_draw_p95(viewport: str) -> dict[str, Any]:
    harness = get_harness()
    with step(f"{viewport}: drawP95 open"):
        session = harness.open_session(viewport=viewport, use_clock=False, seed=7, url_query=SHOT_QUERY)
    try:
        with step(f"{viewport}: drawP95 active frames"):
            start_run(session)
            fast_march_into_range(session, margin=10.0, max_turns=6)
            samples: list[float] = []
            for _ in range(3):
                perform_chainsaw(session, cycles=5, step_ms=40)
                samples.append(float(session.snapshot()["drawP95"]))
            session.step(600)
            final = session.snapshot()
            samples.append(float(final["drawP95"]))
            session.verify_clean()
            return {
                "viewport": viewport,
                "drawP95Final": float(final["drawP95"]),
                "drawP95Max": max(samples),
            }
    finally:
        _safe_close_session(session)


def _to_data_url(path: Path) -> str:
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def _write_data_url_png(data_url: str, dest: Path) -> None:
    _, payload = data_url.split(",", 1)
    dest.write_bytes(base64.b64decode(payload))


def build_pair_image(before_path: Path, after_path: Path, dest_path: Path) -> None:
    harness = get_harness()
    harness.ensure_ready()
    assert harness._browser is not None
    page = harness._browser.new_page()
    try:
        data_url = page.evaluate(
            """async ([srcA, srcB]) => {
  const load = (s) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = s;
  });
  const [a, b] = await Promise.all([load(srcA), load(srcB)]);
  const gap = 8;
  const cv = document.createElement('canvas');
  cv.width = a.width + b.width + gap;
  cv.height = Math.max(a.height, b.height);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#14100c';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(a, 0, 0);
  ctx.drawImage(b, a.width + gap, 0);
  return cv.toDataURL('image/png');
}""",
            [_to_data_url(before_path), _to_data_url(after_path)],
        )
        _write_data_url_png(data_url, dest_path)
    finally:
        page.close()


def build_silhouette_collage(crops: dict[str, Any], dest_path: Path) -> dict[str, Any]:
    harness = get_harness()
    harness.ensure_ready()
    assert harness._browser is not None
    page = harness._browser.new_page()
    try:
        items = []
        for entity in ENTITIES:
            entry = crops[entity]
            items.append({
                "entity": entity,
                "src": _to_data_url(Path(entry["path"])),
                "box": entry["box"],
            })
        res = page.evaluate(
            """async (items) => {
  const load = (s) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = s;
  });
  const loaded = await Promise.all(items.map(async (it) => ({
    entity: it.entity,
    box: it.box,
    img: await load(it.src),
  })));
  const targetH = 64;
  const pad = 6;
  const widths = loaded.map((it) => Math.max(24, Math.round((it.box.w / it.box.h) * targetH)));
  const totalW = widths.reduce((a, b) => a + b, 0) + pad * (loaded.length - 1);
  const cv = document.createElement('canvas');
  cv.width = totalW;
  cv.height = targetH;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#e8dcc0';
  ctx.fillRect(0, 0, totalW, targetH);
  let curX = 0;
  for (let i = 0; i < loaded.length; i++) {
    const { box, img } = loaded[i];
    const dw = widths[i];
    ctx.drawImage(img, box.x, box.y, box.w, box.h, curX, 0, dw, targetH);
    curX += dw + pad;
  }
  const imgData = ctx.getImageData(0, 0, totalW, targetH);
  const d = imgData.data;
  let maxChromaDiff = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    d[i] = y;
    d[i + 1] = y;
    d[i + 2] = y;
    maxChromaDiff = Math.max(maxChromaDiff, Math.abs(d[i] - d[i + 1]), Math.abs(d[i + 1] - d[i + 2]));
  }
  ctx.putImageData(imgData, 0, 0);
  return {
    dataUrl: cv.toDataURL('image/png'),
    width: totalW,
    height: targetH,
    grayscale: maxChromaDiff === 0,
  };
}""",
            items,
        )
        _write_data_url_png(res["dataUrl"], dest_path)
        return {
            "path": str(dest_path),
            "width": res["width"],
            "height": res["height"],
            "grayscale": res["grayscale"],
        }
    finally:
        page.close()


def capture_baseline_from_ref(ref: str, outdir: Path) -> None:
    tmp_dir = Path(tempfile.mkdtemp(prefix="nj-m5t4-base-"))
    try:
        subprocess.run(
            ["git", "worktree", "add", "--detach", str(tmp_dir), ref],
            cwd=str(REPO_ROOT),
            check=True,
        )
        nm_src = REPO_ROOT / "node_modules"
        nm_dst = tmp_dir / "node_modules"
        if nm_src.exists() and not nm_dst.exists():
            os.symlink(str(nm_src.resolve()), str(nm_dst))
        script_dst = tmp_dir / "tests" / "e2e" / "model_m5_t4.py"
        shutil.copy2(Path(__file__), script_dst)
        env = os.environ.copy()
        node_bin = "/Users/zhouzuxuan/.nvm/versions/node/v24.16.0/bin"
        if node_bin not in env.get("PATH", "").split(":"):
            env["PATH"] = f"{node_bin}:{env.get('PATH', '')}"
        subprocess.run(["npm", "run", "build"], cwd=str(tmp_dir), env=env, check=True)
        subprocess.run(
            [sys.executable, "-m", "tests.e2e.model_m5_t4", "--baseline-only", str(outdir.resolve())],
            cwd=str(tmp_dir),
            env=env,
            check=True,
        )
    finally:
        subprocess.run(
            ["git", "worktree", "remove", "--force", str(tmp_dir)],
            cwd=str(REPO_ROOT),
            check=False,
        )
        shutil.rmtree(tmp_dir, ignore_errors=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("outdir", nargs="?", default=str(REPO_ROOT / "acceptance" / "m5-t4"))
    parser.add_argument("--baseline-only", action="store_true")
    parser.add_argument("--baseline-ref", default=None)
    args = parser.parse_args()

    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    baseline_dir = REPO_ROOT / "acceptance" / "m5-t4"

    problems: list[str] = []
    report: dict[str, Any] = {"viewports": {}, "drawP95": {}}

    try:
        if args.baseline_ref:
            capture_baseline_from_ref(args.baseline_ref, outdir)

        if args.baseline_only:
            for viewport in ("desktop", "mobile"):
                report["viewports"][viewport] = capture_entity_shots(
                    viewport, outdir, prefix="before", include_statuses=False
                )
            return 0

        for viewport in ("desktop", "mobile"):
            shots = capture_entity_shots(viewport, outdir, prefix="after", include_statuses=True)
            report["viewports"][viewport] = shots
            for entity in ENTITIES:
                after_path = Path(shots["crops"][entity]["path"])
                before_path = outdir / f"before-{entity}-{viewport}.png"
                if not before_path.is_file():
                    fallback = baseline_dir / f"before-{entity}-{viewport}.png"
                    if fallback.is_file():
                        before_path = fallback
                if before_path.is_file():
                    pair_path = outdir / f"pair-{entity}-{viewport}.png"
                    build_pair_image(before_path, after_path, pair_path)

            perf = measure_draw_p95(viewport)
            report["drawP95"][viewport] = perf
            if perf["drawP95Final"] > DRAW_P95_LIMIT_MS or perf["drawP95Max"] > DRAW_P95_LIMIT_MS:
                problems.append(
                    f"{viewport}: drawP95 exceeded {DRAW_P95_LIMIT_MS} ms ({perf})"
                )

        collage = build_silhouette_collage(
            report["viewports"]["desktop"]["crops"],
            outdir / "silhouette-64px.png",
        )
        report["silhouette64px"] = collage
        if collage["height"] != 64 or not collage["grayscale"]:
            problems.append(f"silhouette-64px invalid: {collage}")
    except StepTimeout as exc:
        print(f"FAIL timeout: {exc}", flush=True)
        get_harness().server.stop()
        os._exit(2)
    finally:
        signal.alarm(0)
        if not _timed_out:
            get_harness().shutdown()

    text = json.dumps(report, ensure_ascii=False, indent=2)
    (outdir / "report.json").write_text(text + "\n", encoding="utf-8")
    print(text)
    if problems:
        for p in problems:
            print(f"FAIL {p}", flush=True)
        return 1
    print("PASS all model_m5_t4 checks", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
