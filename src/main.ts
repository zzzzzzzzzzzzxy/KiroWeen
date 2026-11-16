import { AudioEngine } from './audio/audio-engine';
import { loadSong } from './audio/song';
import {
  applyRotation,
  beginGrab,
  createGameState,
  hitsPerSecond,
  setBounds,
} from './core/game-state';
import {
  startAutoScratch,
  type AutoScratchMode,
} from './debug/autoscratch';
import { DebugHud } from './debug/hud';
import { LatencyMeter } from './debug/latency';
import { attachTurntableInput } from './input/turntable-input';
import { DamageNumbers } from './render/damage-numbers';
import { computeLayout, type Layout } from './render/layout';
import { draw, getMuteButtonRect } from './render/renderer';
import { SliceHud } from './render/slice-hud';
import { sectionAt, type SectionId } from './slice/chart';
import {
  AudioRoundClock,
  ClockJitterMeter,
  FakeRoundClock,
  type RoundClock,
} from './slice/clock';
import {
  canStartRound,
  createRound,
  onRoundHit,
  stakeHp,
  startRound,
  tickRound,
  type RoundPhase,
} from './slice/round';
import type { Judgement } from './slice/scoring';
import { START_LEAD_MS } from './slice/slice-config';

declare global {
  interface Window {
    __nj?: {
      snapshot(): {
        theta: number;
        T: number;
        frameIndex: number;
        x: number;
        xMin: number;
        xMax: number;
        hitsNormal: number;
        hitsCrit: number;
        hitsPerSec: number;
        latencyP50: number;
        latencyP95: number;
        latencyMax: number;
        drawP95: number;
        audioDriftFrames: number | null;
        grabbing: boolean;
        score: number;
        combo: number;
        maxCombo: number;
        section: SectionId | null;
        stakeHp: number;
        roundPhase: RoundPhase;
        outcome: 'win' | 'lose' | null;
        roundMs: number;
        judgeCounts: Record<Judgement, number>;
        clockKind: 'real' | 'fake';
        songClockErrP95: number | null;
        measuredDownbeatS: number | null;
        peakDbfs: number | null;
      };
    };
  }
}

const canvasEl = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvasEl) {
  throw new Error('Canvas #game not found');
}

const ctxEl = canvasEl.getContext('2d', { alpha: false, desynchronized: true });
if (!ctxEl) {
  throw new Error('2D context unavailable');
}

const canvas = canvasEl;
const ctx = ctxEl;

let layout: Layout = computeLayout(window.innerWidth, window.innerHeight);
const state = createGameState(layout);
const audio = new AudioEngine();
const damageNumbers = new DamageNumbers();
const sliceHud = new SliceHud();

const params = new URLSearchParams(window.location.search);
const isDebug = params.get('debug') === '1';
const autoParam = isDebug ? params.get('auto') : null;
const round = createRound();
let clock: RoundClock = new FakeRoundClock(0);
let clockKind: 'real' | 'fake' = 'fake';
let measuredDownbeatS: number | null = null;
const jitterMeter = new ClockJitterMeter();
void loadSong(isDebug).then((loaded) => {
  sliceHud.songLoading = false;
  if (loaded) {
    measuredDownbeatS = loaded.measuredDownbeatS;
    audio.setSong(loaded.buffer);
  }
});
const latency = isDebug ? new LatencyMeter() : null;
const hud = isDebug ? new DebugHud() : null;

if (isDebug && latency) {
  window.__nj = {
    snapshot() {
      const stats = latency.stats();
      const curRoundMs =
        round.phase === 'playing'
          ? clock.toRoundMs(performance.now())
          : round.phase === 'result'
            ? round.endRoundMs
            : 0;
      return {
        theta: state.theta,
        T: state.T,
        frameIndex: state.frameIndex,
        x: state.x,
        xMin: state.xMin,
        xMax: state.xMax,
        hitsNormal: state.hitsNormal,
        hitsCrit: state.hitsCrit,
        hitsPerSec: hitsPerSecond(state, performance.now()),
        latencyP50: stats.p50,
        latencyP95: stats.p95,
        latencyMax: stats.max,
        drawP95: stats.drawP95,
        audioDriftFrames: audio.driftFrames,
        grabbing: state.grabbing,
        score: Math.round(round.score.score),
        combo: round.score.combo,
        maxCombo: round.score.maxCombo,
        section: round.phase === 'ready' ? null : sectionAt(curRoundMs),
        stakeHp: Math.round(stakeHp(round)),
        roundPhase: round.phase,
        outcome: round.outcome,
        roundMs: curRoundMs,
        judgeCounts: { ...round.score.counts },
        clockKind,
        songClockErrP95: jitterMeter.p95(),
        measuredDownbeatS,
        peakDbfs: audio.peakDbfs,
      };
    },
  };
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  layout = computeLayout(w, h);
  setBounds(state, layout);
}

window.addEventListener('resize', resize);
resize();

attachTurntableInput(canvas, () => layout, {
  onGrab(e: PointerEvent): void {
    state.grabbing = true;
    beginGrab(state, e.timeStamp);
    audio.start();
    audio.duck(true);
    const nowPerf = performance.now();
    if (canStartRound(round, nowPerf)) {
      startRound(round, e.timeStamp);
      sliceHud.reset();
      jitterMeter.reset();
      if (
        !autoParam &&
        audio.ctx &&
        audio.ctx.state === 'running' &&
        audio.hasSong
      ) {
        const when = audio.ctx.currentTime + START_LEAD_MS / 1000;
        audio.playExcerpt(when);
        clock = new AudioRoundClock(audio.ctx, when);
        clockKind = 'real';
      } else {
        clock = new FakeRoundClock(e.timeStamp + START_LEAD_MS);
        clockKind = 'fake';
      }
    }
  },
  onSample(dTheta: number, time: number): void {
    const hits = applyRotation(state, dTheta, time);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      damageNumbers.spawn(hit.crit, hit.damage, performance.now());
      audio.playHit(hit.crit);
      if (round.phase === 'playing') {
        const res = onRoundHit(
          round,
          clock.toRoundMs(hit.time),
          hit.crit,
          hit.damage,
        );
        damageNumbers.styleLast(res?.judgement ?? null);
        sliceHud.onHit(res, hit.crit, performance.now());
      }
    }
  },
  onSampleBatchEnd(time: number): void {
    audio.setTarget(state.T);
    latency?.markInput(time);
  },
  onRelease(): void {
    state.grabbing = false;
    audio.release();
    audio.duck(false);
  },
  onPointerDownElsewhere(x: number, y: number): void {
    const btn = getMuteButtonRect(layout);
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      audio.toggleMusicMute();
    }
  },
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'm' || e.key === 'M') {
    audio.toggleMusicMute();
  } else if (isDebug && (e.key === 'p' || e.key === 'P')) {
    audio.start();
    if (audio.ctx) {
      audio.playExcerpt(audio.ctx.currentTime + 0.1);
    }
  }
});

if (isDebug) {
  if (
    autoParam === 'forward' ||
    autoParam === 'reverse' ||
    autoParam === 'baby' ||
    autoParam === 'round-good' ||
    autoParam === 'round-idle'
  ) {
    startAutoScratch(canvas, () => layout, autoParam as AutoScratchMode);
  }
}

function frame(now: number): void {
  audio.samplePeak(now);
  let roundMs = 0;
  if (round.phase === 'playing') {
    const perf = performance.now();
    roundMs = clock.toRoundMs(perf);
    jitterMeter.record(perf, roundMs);
    const missed = tickRound(round, roundMs, perf);
    if (missed.length > 0) {
      sliceHud.onMiss(now);
    }
    if (round.phase === 'playing') {
      sliceHud.updateSection(sectionAt(roundMs), now);
    }
  }
  if (round.phase === 'result') {
    roundMs = round.endRoundMs;
  }
  if (latency && hud) {
    const t0 = performance.now();
    draw(ctx, layout, state, damageNumbers, audio, now, sliceHud, round, roundMs);
    hud.draw(ctx, state, audio, latency, now, {
      round,
      roundMs,
      clockKind,
      jitterP95: jitterMeter.p95(),
      measuredDownbeatS,
    });
    const drawMs = performance.now() - t0;
    latency.markFrameDrawn(drawMs);
  } else {
    draw(ctx, layout, state, damageNumbers, audio, now, sliceHud, round, roundMs);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
