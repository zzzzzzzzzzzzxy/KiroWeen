import { AudioEngine } from './audio/audio-engine';
import { loadSong } from './audio/song';
import { SHAKE_PX, START_LEAD_MS } from './config';
import {
  applyDemoRotation,
  beginGrab,
  createGameState,
  endGrab,
  hitsPerSecond,
  setBounds,
  tickMotor,
  type ActionEvent,
} from './core/game-state';
import {
  startAutoScratch,
  type AutoScratchMode,
} from './debug/autoscratch';
import { DebugHud } from './debug/hud';
import { LatencyMeter } from './debug/latency';
import { attachTurntableInput } from './input/turntable-input';
import { sectorIdOfFrame } from './record/sector';
import { DamageNumbers } from './render/damage-numbers';
import { computeLayout, type Layout } from './render/layout';
import {
  draw,
  getMuteButtonRect,
  getTopHudRects,
  type Rect,
} from './render/renderer';

type RunPhase = 'ready' | 'playing' | 'drafting' | 'victory' | 'defeat';
type GrabSource = 'none' | 'pointer' | 'wheel';

interface ActionCounts {
  slash: number;
  saw: number;
  rip: number;
  discharge: number;
  seamArc: number;
  burnout: number;
  whiff: number;
  deflect: number;
  shatter: number;
  parry: number;
  evadeBuff: number;
}

interface NjDebugSnapshot {
  theta: number;
  T: number;
  frameIndex: number;
  x: number;
  xMin: number;
  xMax: number;
  hitsNormal: number;
  hitsCrit: number;
  hitsPerSec: number;
  grabbing: boolean;
  peakDbfs: number | null;
  audioDriftFrames: number | null;
  latencyP50: number;
  latencyP95: number;
  latencyMax: number;
  drawP95: number;

  runPhase: RunPhase;
  omega: number;
  motorActive: boolean;
  sector: 'move' | 'parry' | 'attack' | 'discharge';
  grabSource: GrabSource;
  isParrying: boolean;
  sawEmbedded: boolean;
  heat: number;
  maxHeat: number;
  burnoutActive: boolean;
  burnoutRemainingMs: number;
  stridePx: number;
  musicMuted: boolean;
  audioState: string | null;
  workletSyncCount: number;
  actionCounts: ActionCounts;
  recentTexts: string[];

  wave: 1 | 2 | 3;
  zombie: {
    hp: number;
    maxHp: number;
    x: number;
    dodgeCritReady: boolean;
  };
  enemy: null;
  draftChoices: null;
  equippedPatches: string[];
  sfxCounts: {
    parry: number;
    deflect: number;
    shatter: number;
    overload: number;
    burnout: number;
  };
  vfxCounts: {
    sparks: number;
    lightningBolts: number;
    shatterParticles: number;
    smokeParticles: number;
  };
  stats: {
    elapsedActiveMs: number;
    maxStreak: number;
    parries: number;
    rips: number;
    overloads: number;
    creditShown: boolean;
    restartUnlocked: boolean;
  };
  viewport: {
    w: number;
    h: number;
    bfH: number;
    attackRangePx: number;
  };
  disc: {
    cx: number;
    cy: number;
    R: number;
  };
  uiRects: {
    muteBtn: Rect;
    hudWave: Rect;
    hudHp: Rect;
    hudPatches: Rect[];
    draftCards: Rect[];
    endModal: Rect | null;
    restartBtn: Rect | null;
  };
}

declare global {
  interface Window {
    __nj?: {
      snapshot(): NjDebugSnapshot;
    };
  }
}

function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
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

const params = new URLSearchParams(window.location.search);
const isDebug = params.get('debug') === '1';
const autoParam = isDebug ? params.get('auto') : null;

let songLoading = true;
let measuredDownbeatS: number | null = null;
let runPhase: RunPhase = 'playing';
let grabSource: GrabSource = 'none';
let lastFrameMs = 0;
let elapsedActiveMs = 0;
let stumpFlashUntilMs = 0;
let shakeUntilMs = 0;

const actionCounts: ActionCounts = {
  slash: 0,
  saw: 0,
  rip: 0,
  discharge: 0,
  seamArc: 0,
  burnout: 0,
  whiff: 0,
  deflect: 0,
  shatter: 0,
  parry: 0,
  evadeBuff: 0,
};

const recentTexts: string[] = [];
function pushRecentText(text: string): void {
  recentTexts.push(text);
  if (recentTexts.length > 16) {
    recentTexts.shift();
  }
}

function ensureMusicPlaying(): void {
  if (
    !autoParam &&
    audio.hasSong &&
    audio.ctx &&
    audio.ctx.state === 'running' &&
    !audio.isMusicPlaying
  ) {
    audio.playMusic(audio.ctx.currentTime + START_LEAD_MS / 1000);
  }
}

void loadSong(isDebug).then((loaded) => {
  songLoading = false;
  if (loaded) {
    measuredDownbeatS = loaded.measuredDownbeatS;
    audio.setSong(loaded.buffer);
    ensureMusicPlaying();
  }
});

const latency = isDebug ? new LatencyMeter() : null;
const hud = isDebug ? new DebugHud() : null;

function handleActions(events: ActionEvent[], nowMs: number): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    switch (ev.type) {
      case 'slash': {
        actionCounts.slash += 1;
        const label = `${ev.baseDamage} 顺劈`;
        damageNumbers.spawnText(label, '#ffffff', false, nowMs);
        pushRecentText(label);
        audio.playHit(false);
        stumpFlashUntilMs = Math.max(stumpFlashUntilMs, nowMs + 60);
        break;
      }
      case 'saw': {
        actionCounts.saw += 1;
        const label = `${ev.baseDamage}`;
        damageNumbers.spawnText(label, '#ffd166', false, nowMs);
        pushRecentText(label);
        audio.playHit(false);
        stumpFlashUntilMs = Math.max(stumpFlashUntilMs, nowMs + 50);
        break;
      }
      case 'rip': {
        actionCounts.rip += 1;
        const label = `${ev.baseDamage} CRIT 拔刀!`;
        damageNumbers.spawnText(label, '#ff3b3b', true, nowMs);
        pushRecentText('CRIT');
        audio.playHit(true);
        stumpFlashUntilMs = Math.max(stumpFlashUntilMs, nowMs + 100);
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + 80);
        break;
      }
      case 'discharge': {
        actionCounts.discharge += 1;
        const label = `${ev.baseDamage} LIGHTNING 过载紫电!`;
        damageNumbers.spawnText(label, '#c084fc', true, nowMs);
        pushRecentText('LIGHTNING');
        audio.playHit(true);
        stumpFlashUntilMs = Math.max(stumpFlashUntilMs, nowMs + 120);
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + 100);
        break;
      }
      case 'seam_arc': {
        actionCounts.seamArc += 1;
        const label = `${ev.baseDamage} LIGHTNING`;
        damageNumbers.spawnText(label, '#c084fc', false, nowMs);
        pushRecentText('LIGHTNING');
        audio.playHit(false);
        break;
      }
      case 'burnout': {
        actionCounts.burnout += 1;
        damageNumbers.spawnText('BURNOUT 肌腱烧断!', '#ff4444', true, nowMs);
        pushRecentText('BURNOUT');
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + 120);
        break;
      }
    }
  }
}

if (isDebug && latency) {
  window.__nj = {
    snapshot(): NjDebugSnapshot {
      const nowPerf = performance.now();
      const stats = latency.stats();
      const topRects = getTopHudRects(layout);
      const burnoutRem = state.burnoutActive
        ? Math.max(0, state.heatState.burnoutUntilMs - nowPerf)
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
        hitsPerSec: hitsPerSecond(state, nowPerf),
        grabbing: state.grabbing,
        peakDbfs: audio.peakDbfs,
        audioDriftFrames: audio.driftFrames,
        latencyP50: stats.p50,
        latencyP95: stats.p95,
        latencyMax: stats.max,
        drawP95: stats.drawP95,

        runPhase,
        omega: state.omega,
        motorActive: runPhase === 'playing' && !state.grabbing,
        sector: sectorIdOfFrame(state.frameIndex),
        grabSource,
        isParrying: state.isParrying,
        sawEmbedded: state.sawEmbedded,
        heat: state.heatState.heat,
        maxHeat: state.heatState.maxHeat,
        burnoutActive: state.burnoutActive,
        burnoutRemainingMs: burnoutRem,
        stridePx: state.stridePx,
        musicMuted: audio.musicMuted,
        audioState: audio.ctx?.state ?? null,
        workletSyncCount: audio.workletSyncCount,
        actionCounts: { ...actionCounts },
        recentTexts: [...recentTexts],

        wave: 1,
        zombie: {
          hp: 100,
          maxHp: 100,
          x: state.x,
          dodgeCritReady: false,
        },
        enemy: null,
        draftChoices: null,
        equippedPatches: [],
        sfxCounts: {
          parry: 0,
          deflect: 0,
          shatter: 0,
          overload: actionCounts.discharge,
          burnout: actionCounts.burnout,
        },
        vfxCounts: {
          sparks: 0,
          lightningBolts: 0,
          shatterParticles: 0,
          smokeParticles: 0,
        },
        stats: {
          elapsedActiveMs,
          maxStreak: state.hitsNormal + state.hitsCrit,
          parries: actionCounts.parry,
          rips: actionCounts.rip,
          overloads: actionCounts.discharge,
          creditShown: false,
          restartUnlocked: false,
        },
        viewport: {
          w: layout.W,
          h: layout.H,
          bfH: layout.bfH,
          attackRangePx: Math.round(0.36 * layout.Hz),
        },
        disc: {
          cx: layout.disc.cx,
          cy: layout.disc.cy,
          R: layout.disc.R,
        },
        uiRects: {
          muteBtn: topRects.muteBtn,
          hudWave: topRects.hudWave,
          hudHp: topRects.hudHp,
          hudPatches: [],
          draftCards: [],
          endModal: null,
          restartBtn: null,
        },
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
  canGrab(x: number, y: number): boolean {
    if (runPhase !== 'playing') return false;
    return y >= layout.bfH && !inRect(x, y, getMuteButtonRect(layout));
  },
  onGrab(e: PointerEvent | WheelEvent): void {
    const isWheel = 'deltaY' in e;
    grabSource = isWheel ? 'wheel' : 'pointer';
    state.grabbing = true;
    const grabTs = e.timeStamp > 0 ? e.timeStamp : performance.now();
    beginGrab(state, grabTs);
    audio.start();
    audio.syncTarget(state.T);
    audio.duck(true);
    ensureMusicPlaying();
  },
  onSample(dTheta: number, time: number): void {
    const sampleTs = time > 0 ? time : performance.now();
    const events = applyDemoRotation(state, dTheta, sampleTs);
    handleActions(events, performance.now());
  },
  onSampleBatchEnd(time: number): void {
    if (state.grabbing) {
      audio.setTarget(state.T);
    }
    latency?.markInput(time);
  },
  onRelease(): void {
    endGrab(state);
    grabSource = 'none';
    audio.release();
    audio.duck(false);
  },
  onPointerDownElsewhere(x: number, y: number): void {
    const btn = getMuteButtonRect(layout);
    if (inRect(x, y, btn)) {
      audio.start();
      ensureMusicPlaying();
      audio.toggleMusicMute();
    }
  },
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'm' || e.key === 'M') {
    audio.start();
    ensureMusicPlaying();
    audio.toggleMusicMute();
  } else if (isDebug && (e.key === 'p' || e.key === 'P')) {
    audio.start();
    if (audio.ctx) {
      audio.playMusic(audio.ctx.currentTime + 0.1);
    }
  }
});

if (isDebug) {
  if (
    autoParam === 'forward' ||
    autoParam === 'reverse' ||
    autoParam === 'baby' ||
    autoParam === 'draw-slash' ||
    autoParam === 'overload'
  ) {
    startAutoScratch(canvas, () => layout, autoParam as AutoScratchMode);
  }
}

function frame(now: number): void {
  const dt =
    lastFrameMs > 0 ? Math.min(0.05, Math.max(0, (now - lastFrameMs) / 1000)) : 0;
  lastFrameMs = now;

  audio.samplePeak(now);

  if (runPhase === 'playing') {
    elapsedActiveMs += dt * 1000;
    const motorEvents = tickMotor(state, dt, now, false);
    if (motorEvents.length > 0) {
      handleActions(motorEvents, now);
    }
  }

  const shake =
    now < shakeUntilMs
      ? {
          x: (Math.random() * 2 - 1) * SHAKE_PX,
          y: (Math.random() * 2 - 1) * SHAKE_PX,
        }
      : { x: 0, y: 0 };

  const renderState = {
    turntableView: {
      heat: state.heatState.heat,
      maxHeat: state.heatState.maxHeat,
      burnoutActive: state.burnoutActive,
      isParrying: state.isParrying,
      sawEmbedded: state.sawEmbedded,
      grabbing: state.grabbing,
      nowMs: now,
    },
    shake,
    stumpFlashing: now < stumpFlashUntilMs,
    songLoading,
  };

  if (latency && hud) {
    const t0 = performance.now();
    draw(ctx, layout, state, damageNumbers, audio, now, renderState);
    hud.draw(ctx, state, audio, latency, now, layout.W, {
      omega: state.omega,
      sector: sectorIdOfFrame(state.frameIndex),
      heat: state.heatState.heat,
      maxHeat: state.heatState.maxHeat,
      isParrying: state.isParrying,
      burnoutActive: state.burnoutActive,
      sawEmbedded: state.sawEmbedded,
      motorActive: runPhase === 'playing' && !state.grabbing,
      measuredDownbeatS,
    });
    const drawMs = performance.now() - t0;
    latency.markFrameDrawn(drawMs);
  } else {
    draw(ctx, layout, state, damageNumbers, audio, now, renderState);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
