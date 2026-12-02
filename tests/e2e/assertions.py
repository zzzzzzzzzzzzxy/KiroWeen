from __future__ import annotations

import math
from typing import Any, Iterable

from playwright.sync_api import Page

from .harness import TestSession

LEGACY_RHYTHM_TOKENS = ("抢拍", "EARLY", "PERFECT", "GOOD", "MISS BEAT")


def rects_intersect(a: dict[str, Any], b: dict[str, Any], eps: float = 0.5) -> bool:
    return (
        a["x"] < b["x"] + b["w"] - eps
        and a["x"] + a["w"] > b["x"] + eps
        and a["y"] < b["y"] + b["h"] - eps
        and a["y"] + a["h"] > b["y"] + eps
    )


def rect_inside_bounds(r: dict[str, Any], max_x: float, max_y: float, min_x: float = 0.0, min_y: float = 0.0) -> bool:
    return (
        r["w"] > 0
        and r["h"] > 0
        and r["x"] >= min_x - 0.5
        and r["y"] >= min_y - 0.5
        and r["x"] + r["w"] <= max_x + 0.5
        and r["y"] + r["h"] <= max_y + 0.5
    )


def assert_rect_valid(name: str, r: dict[str, Any], w: float, h: float, min_y: float = 0.0, max_y: float | None = None) -> None:
    top_limit = h if max_y is None else max_y
    if not rect_inside_bounds(r, w, top_limit, 0.0, min_y):
        raise AssertionError(
            f"Rect {name}={r} out of bounds [0, {min_y}, {w}, {top_limit}]"
        )


def assert_layout_clean(session: TestSession, snap: dict[str, Any] | None = None) -> None:
    page = session.page
    dom = page.evaluate(
        """() => {
  const c = document.getElementById('game');
  const rect = c ? c.getBoundingClientRect() : null;
  return {
    rect: rect ? { x: rect.left, y: rect.top, w: rect.width, h: rect.height } : null,
    innerW: window.innerWidth,
    innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth,
    scrollH: document.documentElement.scrollHeight,
  };
}"""
    )
    if dom["rect"] is None:
        raise AssertionError("canvas#game missing")
    r = dom["rect"]
    w = dom["innerW"]
    h = dom["innerH"]
    if (
        abs(r["x"]) > 1.0
        or abs(r["y"]) > 1.0
        or abs(r["w"] - w) > 1.0
        or abs(r["h"] - h) > 1.0
    ):
        raise AssertionError(f"canvas#game rect {r} does not match viewport ({w}x{h})")
    if dom["scrollW"] > w or dom["scrollH"] > h:
        raise AssertionError(
            f"Document overflow detected: scroll=({dom['scrollW']}x{dom['scrollH']}) vs viewport=({w}x{h})"
        )

    if snap is None:
        snap = session.snapshot()

    vp = snap.get("viewport") or {"w": w, "h": h, "bfH": round(0.58 * h)}
    bf_h = vp["bfH"]
    ui = snap.get("uiRects")
    if ui is None:
        raise AssertionError("snapshot.uiRects missing")

    mute_btn = ui.get("muteBtn")
    hud_wave = ui.get("hudWave")
    hud_hp = ui.get("hudHp")
    hud_splices = ui.get("hudSplices") or []

    if mute_btn is not None:
        assert_rect_valid("muteBtn", mute_btn, w, h)
    if hud_wave is not None:
        assert_rect_valid("hudWave", hud_wave, w, h, max_y=bf_h)
    if hud_hp is not None:
        assert_rect_valid("hudHp", hud_hp, w, h, max_y=bf_h)

    for idx, pr in enumerate(hud_splices):
        assert_rect_valid(f"hudSplices[{idx}]", pr, w, h, max_y=bf_h)

    hud_items: list[tuple[str, dict[str, Any]]] = []
    if mute_btn is not None:
        hud_items.append(("muteBtn", mute_btn))
    if hud_wave is not None:
        hud_items.append(("hudWave", hud_wave))
    if hud_hp is not None:
        hud_items.append(("hudHp", hud_hp))
    for idx, pr in enumerate(hud_splices):
        hud_items.append((f"hudSplices[{idx}]", pr))

    for i in range(len(hud_items)):
        for j in range(i + 1, len(hud_items)):
            n1, r1 = hud_items[i]
            n2, r2 = hud_items[j]
            if rects_intersect(r1, r2):
                raise AssertionError(f"HUD overlap between {n1}={r1} and {n2}={r2}")

    run_phase = snap.get("runPhase")
    draft_cards = ui.get("draftCards") or []
    if run_phase == "drafting":
        if len(draft_cards) != 3:
            raise AssertionError(f"Expected 3 draftCards in drafting phase, got {len(draft_cards)}")
        for idx, cr in enumerate(draft_cards):
            assert_rect_valid(f"draftCards[{idx}]", cr, w, h)
            if cr["w"] < 90 or cr["h"] < 120:
                raise AssertionError(f"draftCards[{idx}]={cr} below minimum tappable area 90x120")
        for i in range(3):
            for j in range(i + 1, 3):
                if rects_intersect(draft_cards[i], draft_cards[j]):
                    raise AssertionError(
                        f"Draft cards {i} and {j} overlap: {draft_cards[i]} vs {draft_cards[j]}"
                    )

    end_modal = ui.get("endModal")
    restart_btn = ui.get("restartBtn")
    if run_phase in ("victory", "defeat"):
        if end_modal is None:
            raise AssertionError(f"endModal is null during runPhase={run_phase}")
        assert_rect_valid("endModal", end_modal, w, h)
        if restart_btn is None:
            raise AssertionError(f"restartBtn is null during runPhase={run_phase}")
        assert_rect_valid("restartBtn", restart_btn, w, h)
        if not rect_inside_bounds(
            restart_btn,
            end_modal["x"] + end_modal["w"],
            end_modal["y"] + end_modal["h"],
            end_modal["x"],
            end_modal["y"],
        ):
            raise AssertionError(f"restartBtn={restart_btn} is not inside endModal={end_modal}")
        if restart_btn["w"] < 100 or restart_btn["h"] < 36:
            raise AssertionError(f"restartBtn={restart_btn} smaller than 100x36")


def assert_audio_safe(snap: dict[str, Any]) -> None:
    peak = snap.get("peakDbfs")
    if peak is not None and not (peak < 0.0):
        raise AssertionError(f"Audio peakDbfs={peak} is >= 0 dBFS (clipping risk)")


def assert_no_legacy_rhythm(snap: dict[str, Any]) -> None:
    texts = snap.get("recentTexts") or []
    for t in texts:
        upper = str(t).upper()
        for tok in LEGACY_RHYTHM_TOKENS:
            if tok in str(t) or tok in upper:
                raise AssertionError(f"Legacy rhythm token '{tok}' found in recentTexts: {texts}")


def assert_approx(actual: float, expected: float, tol: float, label: str = "value") -> None:
    if math.isnan(actual) or abs(actual - expected) > tol:
        raise AssertionError(f"{label}: expected {expected} ± {tol}, got {actual}")


def sample_canvas_pixels(page: Page, points: Iterable[tuple[float, float]]) -> list[tuple[int, int, int, int]]:
    pts = [[float(x), float(y)] for x, y in points]
    raw = page.evaluate(
        """(pts) => {
  const c = document.getElementById('game');
  const ctx = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  return pts.map(([x, y]) => {
    const px = Math.max(0, Math.min(c.width - 1, Math.round(x * dpr)));
    const py = Math.max(0, Math.min(c.height - 1, Math.round(y * dpr)));
    const d = ctx.getImageData(px, py, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  });
}""",
        pts,
    )
    return [(int(p[0]), int(p[1]), int(p[2]), int(p[3])) for p in raw]


def color_distance(c1: tuple[int, ...], c2: tuple[int, ...]) -> float:
    return math.sqrt((c1[0] - c2[0]) ** 2 + (c1[1] - c2[1]) ** 2 + (c1[2] - c2[2]) ** 2)


def assert_colors_distinct(colors: list[tuple[int, int, int, int]], min_dist: float = 35.0, label: str = "colors") -> None:
    for i in range(len(colors)):
        for j in range(i + 1, len(colors)):
            d = color_distance(colors[i], colors[j])
            if d < min_dist:
                raise AssertionError(
                    f"{label}[{i}]={colors[i]} and {label}[{j}]={colors[j]} not distinct (dist={d:.1f} < {min_dist})"
                )


def assert_title_clean(session: TestSession, snap: dict[str, Any] | None = None) -> None:
    if snap is None:
        snap = session.snapshot()
    assert_layout_clean(session, snap)
    vp = snap["viewport"]
    w = float(vp["w"])
    bf_h = float(vp["bfH"])
    ui = snap["uiRects"]
    title_rect = ui.get("title")
    if title_rect is None:
        raise AssertionError("Expected uiRects.title to be non-null on title screen")
    assert_rect_valid("uiRects.title", title_rect, w, bf_h)
    for key in ("muteBtn", "hudWave", "hudHp"):
        if ui.get(key) and rects_intersect(title_rect, ui[key]):
            raise AssertionError(f"uiRects.title overlaps {key}: {title_rect} vs {ui[key]}")
    for idx, br in enumerate(ui.get("hudSplices") or []):
        if rects_intersect(title_rect, br):
            raise AssertionError(f"uiRects.title overlaps hudSplices[{idx}]: {title_rect} vs {br}")


def assert_tutorial_clean(session: TestSession, snap: dict[str, Any] | None = None) -> None:
    if snap is None:
        snap = session.snapshot()
    assert_layout_clean(session, snap)
    vp = snap["viewport"]
    w = float(vp["w"])
    bf_h = float(vp["bfH"])
    th = snap.get("tutorialHint")
    if not th or not th.get("visible") or th.get("rect") is None or th.get("skipRect") is None:
        raise AssertionError(f"Expected visible tutorialHint, got {th}")
    rect = th["rect"]
    skip_rect = th["skipRect"]
    assert_rect_valid("tutorialHint.rect", rect, w, bf_h)
    assert_rect_valid(
        "tutorialHint.skipRect",
        skip_rect,
        rect["x"] + rect["w"],
        rect["y"] + rect["h"],
        min_y=rect["y"],
    )
    ui = snap["uiRects"]
    for key in ("muteBtn", "hudWave", "hudHp"):
        if ui.get(key) and rects_intersect(rect, ui[key]):
            raise AssertionError(f"tutorialHint overlaps {key}: {rect} vs {ui[key]}")
    if ui.get("nameplate") and rects_intersect(rect, ui["nameplate"]):
        raise AssertionError(f"tutorialHint overlaps nameplate: {rect} vs {ui['nameplate']}")
    wb = snap.get("waveBanner")
    if wb and wb.get("visible") and wb.get("rect") and rects_intersect(rect, wb["rect"]):
        raise AssertionError(f"tutorialHint overlaps waveBanner: {rect} vs {wb['rect']}")


def assert_main_stats_complete(snap: dict[str, Any], label: str = "main_flow") -> dict[str, Any]:
    stats = snap.get("stats") or {}
    required_gt_zero = ("elapsedActiveMs", "maxStreak", "parries", "rips", "overloads")
    missing = [k for k in required_gt_zero if not (float(stats.get(k) or 0) > 0)]
    if missing:
        raise AssertionError(f"{label}: expected stats {required_gt_zero} > 0, failed {missing} in {stats}")
    if stats.get("creditShown") is not True:
        raise AssertionError(f"{label}: expected creditShown=true, got {stats}")
    return dict(stats)
