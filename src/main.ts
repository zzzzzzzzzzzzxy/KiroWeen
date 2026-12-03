import { AudioEngine } from './audio/audio-engine';
import {
  createSfxCounts,
  sfxCuesForAction,
  sfxCuesForFeedback,
  tallySfx,
  type SfxCounts,
  type SfxCue,
} from './audio/combat-sfx';
import { mulberry32 } from './audio/sample-gen';
import { loadSong } from './audio/song';
import {
  applyPlayerActions,
  chooseSplice,
  createBattle,
  isDrafting,
  resizeBattle,
  tickBattle,
  type BattleFeedback,
  type BattleState,
  type EnemyState,
} from './combat/enemy';
import {
  computeModifiers,
  SPLICE_DEFS,
  type SpliceId,
} from './combat/roguelike';
import { applyParryHeat, zombieCombatView } from './combat-wiring';
import { RESULT_LOCK_MS, SHAKE_PX, START_LEAD_MS } from './config';
import {
  applyDemoRotation,
  beginGrab,
  clearForDrafting,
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
import { sectorIdOfFrame, type SectorId } from './record/sector';
import {
  backdropSnapshot,
  computeWaveBannerState,
  type BackdropSnapshot,
  type WaveBannerSnapshot,
  type WaveBannerView,
} from './render/backdrop';
import {
  computeEnemyOverheadLayout,
  computeEnemyTopY,
} from './render/battle-view';
import {
  computeEndModalLayout,
  computeSpliceBadgeRects,
  isRestartPress,
} from './render/combat-hud';
import { DamageNumbers } from './render/damage-numbers';
import { computeLayout, type Layout } from './render/layout';
import {
  computeEnemyPose,
  computeZombiePose,
  createPoseMemory,
  recordPoseActions,
  recordPoseFeedbacks,
  resetPoseMemoryForWave,
  type EnemyPose,
  type ZombiePose,
} from './render/poses';
import {
  draw,
  getMuteButtonRect,
  getTopHudRects,
  resetBattleVisualPulse,
  vfxAnchors,
  type EndModalView,
  type Rect,
} from './render/renderer';
import { computeDraftCardRects, hitTestDraftCard } from './render/splice-picker';
import { computeTitleLayout } from './render/title-view';
import {
  Vfx,
  type VfxCounts,
  vfxCuesForAction,
  vfxCuesForFeedback,
  type VfxCue,
} from './render/vfx';
import {
  advanceActive,
  createRunStats,
  recordFeedback,
} from './run-stats';
import {
  advanceTutorial,
  createTutorialState,
  endFirstRun,
  skipTutorial,
  tutorialSnapshot,
  type TutorialHintSnapshot,
  type TutorialState,
} from './tutorial';
import { SHAKE_MS, STUMP_FLASH_MS, VFX_SEED, WAVE_BANNER } from './tuning';

type RunPhase = 'title' | 'playing' | 'drafting' | 'victory' | 'defeat';
type GrabSource = 'none' | 'pointer' | 'wheel';

interface ActionCounts {
  slash: number;
  saw: number;
  rip: number;
  overload: number;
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
  audioMuted: boolean;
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
  enemy: EnemyState | null;
  draftChoices: { id: SpliceId; name: string; sector: SectorId }[];
  equippedSplices: string[];
  sfxCounts: SfxCounts;
  vfxCounts: VfxCounts;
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
  backdrop: BackdropSnapshot;
  waveBanner: WaveBannerSnapshot;
  enemyPose: EnemyPose;
  zombiePose: ZombiePose;
  tutorialHint: TutorialHintSnapshot;
  uiRects: {
    muteBtn: Rect;
    hudWave: Rect;
    hudHp: Rect;
    hudSplices: Rect[];
    nameplate: Rect | null;
    title: Rect | null;
    draftCards: Rect[];
    endModal: Rect | null;
    restartBtn: Rect | null;
  };
}

interface NjInjection {
  feedbacks?: BattleFeedback[];
  actions?: ActionEvent[];
}

declare global {
  interface Window {
    __nj?: {
      snapshot(): NjDebugSnapshot;
      inject(input: NjInjection): void;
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
function newBattle(): BattleState {
  return createBattle({
    attackRangePx: layout.attackRangePx,
    enemySpawnX: layout.enemySpawnX,
  });
}

let state = createGameState(layout);
let battle = newBattle();
const audio = new AudioEngine();
let damageNumbers = new DamageNumbers();
let vfx = new Vfx(mulberry32(VFX_SEED));
let runStats = createRunStats();

const params = new URLSearchParams(window.location.search);
const isDebug = params.get('debug') === '1';
const autoParam = isDebug ? params.get('auto') : null;

let songLoading = true;
let measuredDownbeatS: number | null = null;
let runPhase: RunPhase = 'title';
let grabSource: GrabSource = 'none';
let lastFrameMs = 0;
let resultSinceMs: number | null = null;
let stumpFlashUntilMs = 0;
let shakeUntilMs = 0;
let waveBannerStartMs: number | null = null;
let modifiers = computeModifiers(battle.equipped);
let lastDodgeCritReady = false;
let poseMemory = createPoseMemory(battle.wave);
let tutorial: TutorialState = createTutorialState();

const sfxCounts = createSfxCounts();

function fireSfx(cues: readonly SfxCue[]): void {
  for (let i = 0; i < cues.length; i++) {
    tallySfx(sfxCounts, cues[i]);
    audio.playSfx(cues[i]);
  }
}

function currentEnemyPose(nowMs: number): EnemyPose {
  return computeEnemyPose(
    battle.enemy,
    nowMs,
    poseMemory,
    null,
    runStats.elapsedActiveMs,
  );
}

function currentZombiePose(nowMs: number): ZombiePose {
  return computeZombiePose(
    state,
    runPhase,
    battle.outcome,
    nowMs,
    poseMemory,
  );
}

function currentVfxAnchors(nowMs: number = performance.now()) {
  return vfxAnchors(
    layout,
    state.frameIndex,
    state.x,
    battle.enemy.x,
    currentZombiePose(nowMs),
  );
}

function fireVfx(cues: readonly VfxCue[]): void {
  if (cues.length === 0) return;
  const anchors = currentVfxAnchors();
  for (let i = 0; i < cues.length; i++) {
    vfx.spawn(cues[i], anchors);
  }
}

const actionCounts: ActionCounts = {
  slash: 0,
  saw: 0,
  rip: 0,
  overload: 0,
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
    runPhase !== 'title' &&
    !autoParam &&
    audio.hasSong &&
    audio.ctx &&
    audio.ctx.state === 'running' &&
    !audio.isMusicPlaying
  ) {
    audio.playMusic(audio.ctx.currentTime + START_LEAD_MS / 1000);
  }
}

function startFromTitle(nowMs: number): void {
  if (runPhase !== 'title') return;
  runPhase = 'playing';
  waveBannerStartMs = nowMs;
  audio.start();
  ensureMusicPlaying();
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
const hud = isDebug && params.get('hud') !== '0' ? new DebugHud() : null;

function endOutcome(): 'victory' | 'defeat' | null {
  return runPhase === 'victory' || runPhase === 'defeat' ? runPhase : null;
}

function isRestartUnlocked(nowMs: number): boolean {
  return (
    endOutcome() !== null &&
    resultSinceMs !== null &&
    nowMs - resultSinceMs >= RESULT_LOCK_MS
  );
}

function endModalView(nowMs: number): EndModalView | undefined {
  const outcome = endOutcome();
  if (outcome === null) return undefined;
  return {
    outcome,
    stats: runStats,
    wave: battle.wave,
    zombieHp: battle.zombie.hp,
    zombieMaxHp: battle.zombie.maxHp,
    restartUnlocked: isRestartUnlocked(nowMs),
  };
}

function currentWaveBannerView(nowMs: number): WaveBannerView | undefined {
  if (runPhase !== 'playing' || waveBannerStartMs === null) return undefined;
  const startedAtMs =
    nowMs < waveBannerStartMs && waveBannerStartMs - nowMs <= 50
      ? nowMs
      : waveBannerStartMs;
  return {
    wave: battle.wave,
    enemyName: battle.enemy.name,
    startedAtMs,
    durationMs: WAVE_BANNER.durationMs,
  };
}

function restartRun(): void {
  state = createGameState(layout);
  battle = newBattle();
  modifiers = computeModifiers(battle.equipped);
  runStats = createRunStats();
  damageNumbers = new DamageNumbers();
  vfx = new Vfx(mulberry32(VFX_SEED));
  resetBattleVisualPulse();
  poseMemory = createPoseMemory(battle.wave);
  tutorial = endFirstRun(tutorial);
  runPhase = 'playing';
  resultSinceMs = null;
  grabSource = 'none';
  stumpFlashUntilMs = 0;
  shakeUntilMs = 0;
  waveBannerStartMs = performance.now();
  lastDodgeCritReady = false;
  audio.release();
  audio.duck(false);
  audio.start();
  ensureMusicPlaying();
}

function enterDrafting(): void {
  runPhase = 'drafting';
  vfx.setEmitting(false);
  clearForDrafting(state);
  grabSource = 'none';
  audio.release();
  audio.duck(false);
}

function trackEvadeBuff(): void {
  if (battle.dodgeCritReady && !lastDodgeCritReady) {
    actionCounts.evadeBuff += 1;
  }
  lastDodgeCritReady = battle.dodgeCritReady;
}

function pickDraftCard(x: number, y: number): boolean {
  const index = hitTestDraftCard(
    computeDraftCardRects(layout, battle.draftChoices.length),
    x,
    y,
  );
  if (index < 0) return false;
  chooseSplice(battle, battle.draftChoices[index]);
  modifiers = computeModifiers(battle.equipped);
  poseMemory = resetPoseMemoryForWave(poseMemory, battle.wave);
  runPhase = 'playing';
  waveBannerStartMs = performance.now();
  vfx.setEmitting(true);
  lastDodgeCritReady = battle.dodgeCritReady;
  return true;
}

function handleBattleFeedback(
  feedbacks: readonly BattleFeedback[],
  nowMs: number,
  fromPlayer = false,
): void {
  poseMemory = recordPoseFeedbacks(poseMemory, feedbacks, nowMs, battle.wave);
  tutorial = advanceTutorial(tutorial, {
    runPhase,
    wave: battle.wave,
    feedbacks,
    fromPlayer,
  });
  for (let i = 0; i < feedbacks.length; i++) {
    const fb = feedbacks[i];
    recordFeedback(runStats, fb);
    fireSfx(sfxCuesForFeedback(fb));
    fireVfx(vfxCuesForFeedback(fb));
    switch (fb.type) {
      case 'hit': {
        if (fb.actionType === 'slash') {
          const label = `${fb.hpDamage} 顺劈`;
          damageNumbers.spawnText(label, '#ffffff', false, nowMs);
          pushRecentText(label);
          audio.playHit(false);
          stumpFlashUntilMs = Math.max(
            stumpFlashUntilMs,
            nowMs + STUMP_FLASH_MS.slash,
          );
        } else if (fb.actionType === 'saw') {
          const label = `${fb.hpDamage}`;
          damageNumbers.spawnText(label, '#ffd166', false, nowMs);
          pushRecentText(label);
          audio.playHit(false);
          stumpFlashUntilMs = Math.max(
            stumpFlashUntilMs,
            nowMs + STUMP_FLASH_MS.saw,
          );
        } else if (fb.actionType === 'rip') {
          const label = `${fb.hpDamage} CRIT 拔刀!`;
          damageNumbers.spawnText(label, '#ff3b3b', true, nowMs);
          pushRecentText('CRIT');
          audio.playHit(true);
          stumpFlashUntilMs = Math.max(
            stumpFlashUntilMs,
            nowMs + STUMP_FLASH_MS.rip,
          );
          shakeUntilMs = Math.max(shakeUntilMs, nowMs + SHAKE_MS.rip);
        } else if (fb.actionType === 'overload') {
          const label = `${fb.hpDamage} LIGHTNING 过载紫电!`;
          damageNumbers.spawnText(label, '#c084fc', true, nowMs);
          pushRecentText('LIGHTNING');
          stumpFlashUntilMs = Math.max(
            stumpFlashUntilMs,
            nowMs + STUMP_FLASH_MS.overload,
          );
          shakeUntilMs = Math.max(shakeUntilMs, nowMs + SHAKE_MS.overload);
        } else if (fb.actionType === 'seam_arc') {
          const label = `${fb.hpDamage} LIGHTNING`;
          damageNumbers.spawnText(label, '#c084fc', false, nowMs);
          pushRecentText('LIGHTNING');
        }
        break;
      }
      case 'whiff': {
        actionCounts.whiff += 1;
        damageNumbers.spawnText('MISS', '#9ca3af', false, nowMs, true);
        pushRecentText('MISS');
        break;
      }
      case 'deflect': {
        actionCounts.deflect += 1;
        const label = `${fb.damage} 弹刀`;
        damageNumbers.spawnText(label, '#94a3b8', false, nowMs);
        pushRecentText('DEFLECT');
        break;
      }
      case 'shatter': {
        actionCounts.shatter += 1;
        const label = `${fb.hpDamage} SHATTER 破盾!`;
        damageNumbers.spawnText(label, '#38bdf8', true, nowMs);
        pushRecentText('SHATTER');
        stumpFlashUntilMs = Math.max(
          stumpFlashUntilMs,
          nowMs + STUMP_FLASH_MS.shatter,
        );
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + SHAKE_MS.shatter);
        break;
      }
      case 'perfect_parry': {
        actionCounts.parry += 1;
        applyParryHeat(state, fb);
        damageNumbers.spawnText('PARRY!', '#79c0ff', true, nowMs);
        pushRecentText('PARRY');
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + SHAKE_MS.parry);
        break;
      }
      case 'zombie_hit': {
        damageNumbers.spawnText(
          `-${fb.damage}`,
          '#ef4444',
          true,
          nowMs,
          false,
          state.x,
        );
        pushRecentText(`-${fb.damage}`);
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + SHAKE_MS.zombieHit);
        break;
      }
      case 'heal_interrupted': {
        damageNumbers.spawnText('打断!', '#fbbf24', true, nowMs);
        pushRecentText('INTERRUPTED');
        break;
      }
      case 'wave_cleared': {
        if (isDrafting(battle)) {
          enterDrafting();
        }
        break;
      }
      case 'victory': {
        runPhase = 'victory';
        resultSinceMs = nowMs;
        vfx.setEmitting(false);
        endGrab(state);
        grabSource = 'none';
        audio.release();
        audio.duck(false);
        break;
      }
      case 'defeat': {
        runPhase = 'defeat';
        resultSinceMs = nowMs;
        vfx.setEmitting(false);
        endGrab(state);
        grabSource = 'none';
        audio.release();
        audio.duck(false);
        break;
      }
    }
  }
}

function reactToActions(
  events: readonly ActionEvent[],
  nowMs: number,
  fromPlayer = false,
): void {
  poseMemory = recordPoseActions(poseMemory, events, nowMs);
  if (fromPlayer) {
    tutorial = advanceTutorial(tutorial, {
      runPhase,
      wave: battle.wave,
      actions: events,
    });
  }
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    fireSfx(sfxCuesForAction(ev));
    fireVfx(vfxCuesForAction(ev));
    switch (ev.type) {
      case 'slash': {
        actionCounts.slash += 1;
        break;
      }
      case 'saw': {
        actionCounts.saw += 1;
        break;
      }
      case 'rip': {
        actionCounts.rip += 1;
        break;
      }
      case 'overload': {
        actionCounts.overload += 1;
        break;
      }
      case 'seam_arc': {
        actionCounts.seamArc += 1;
        break;
      }
      case 'burnout': {
        actionCounts.burnout += 1;
        damageNumbers.spawnText('BURNOUT 肌腱烧断!', '#ff4444', true, nowMs);
        pushRecentText('BURNOUT');
        shakeUntilMs = Math.max(shakeUntilMs, nowMs + SHAKE_MS.burnout);
        break;
      }
    }
  }
}

function handleActions(
  events: ActionEvent[],
  nowMs: number,
  fromPlayer = false,
): void {
  reactToActions(events, nowMs, fromPlayer);
  const feedbacks = applyPlayerActions(
    battle,
    events,
    zombieCombatView(state),
    nowMs,
  );
  trackEvadeBuff();
  if (feedbacks.length > 0) {
    handleBattleFeedback(feedbacks, nowMs, fromPlayer);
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
        audioMuted: audio.audioMuted,
        audioState: audio.ctx?.state ?? null,
        workletSyncCount: audio.workletSyncCount,
        actionCounts: { ...actionCounts },
        recentTexts: [...recentTexts],

        wave: battle.wave,
        zombie: {
          hp: battle.zombie.hp,
          maxHp: battle.zombie.maxHp,
          x: state.x,
          dodgeCritReady: battle.dodgeCritReady,
        },
        enemy: {
          ...battle.enemy,
          aoeZone: battle.enemy.aoeZone ? { ...battle.enemy.aoeZone } : null,
        },
        draftChoices: battle.draftChoices.map((id) => ({
          id,
          name: SPLICE_DEFS[id].name,
          sector: SPLICE_DEFS[id].sector,
        })),
        equippedSplices: [...battle.equipped],
        sfxCounts: { ...sfxCounts },

        vfxCounts: vfx.counts(),
        stats: {
          elapsedActiveMs: runStats.elapsedActiveMs,
          maxStreak: runStats.maxStreak,
          parries: runStats.parries,
          rips: runStats.rips,
          overloads: runStats.overloads,
          creditShown: endOutcome() !== null,
          restartUnlocked: isRestartUnlocked(nowPerf),
        },
        viewport: {
          w: layout.W,
          h: layout.H,
          bfH: layout.bfH,
          attackRangePx: Math.round(layout.attackRangePx),
        },
        disc: {
          cx: layout.disc.cx,
          cy: layout.disc.cy,
          R: layout.disc.R,
        },
        backdrop: backdropSnapshot(battle.wave, layout),
        waveBanner: computeWaveBannerState(
          layout,
          currentWaveBannerView(nowPerf),
          nowPerf,
          battle.wave,
          battle.enemy.name,
        ),
        enemyPose: currentEnemyPose(nowPerf),
        zombiePose: currentZombiePose(nowPerf),
        tutorialHint: tutorialSnapshot(tutorial, layout, runPhase, battle.wave),
        uiRects: {
          muteBtn: topRects.muteBtn,
          hudWave: topRects.hudWave,
          hudHp: topRects.hudHp,
          hudSplices: computeSpliceBadgeRects(
            topRects.hudWave,
            battle.equipped,
          ),
          nameplate:
            runPhase === 'playing'
              ? computeEnemyOverheadLayout(
                  layout,
                  battle.enemy,
                  battle.enemy.x,
                  computeEnemyTopY(layout, battle.enemy),
                ).nameplate
              : null,
          title:
            runPhase === 'title' ? computeTitleLayout(layout).panel : null,
          draftCards:
            runPhase === 'drafting'
              ? computeDraftCardRects(layout, battle.draftChoices.length)
              : [],
          endModal:
            endOutcome() !== null ? computeEndModalLayout(layout).modal : null,
          restartBtn:
            endOutcome() !== null
              ? computeEndModalLayout(layout).restartBtn
              : null,
        },
      };
    },
    inject(input: NjInjection): void {
      const nowMs = performance.now();
      if (input.actions) {
        reactToActions(input.actions, nowMs, true);
      }
      if (input.feedbacks) {
        handleBattleFeedback(input.feedbacks, nowMs, true);
      }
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

  const prevLayout = layout;
  layout = computeLayout(w, h);
  setBounds(state, layout);
  resizeBattle(
    battle,
    { xMin: prevLayout.xMin, enemySpawnX: prevLayout.enemySpawnX },
    {
      xMin: layout.xMin,
      enemySpawnX: layout.enemySpawnX,
      attackRangePx: layout.attackRangePx,
    },
    state.x,
  );
}

window.addEventListener('resize', resize);
resize();

attachTurntableInput(canvas, () => layout, {
  canGrab(x: number, y: number): boolean {
    if (runPhase !== 'playing') return false;
    return y >= layout.bfH && !inRect(x, y, getMuteButtonRect(layout));
  },
  onGrab(e: PointerEvent | WheelEvent): void {
    if (runPhase !== 'playing') return;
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
    if (runPhase !== 'playing' || !state.grabbing) return;
    const sampleTs = time > 0 ? time : performance.now();
    const events = applyDemoRotation(state, dTheta, sampleTs, modifiers);
    tutorial = advanceTutorial(tutorial, {
      runPhase,
      wave: battle.wave,
      playerScratchDeltaRad: dTheta,
    });
    handleActions(events, performance.now(), true);
  },
  onSampleBatchEnd(time: number): void {
    if (runPhase !== 'playing' || !state.grabbing) return;
    audio.setTarget(state.T);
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
      if (runPhase !== 'title') {
        audio.start();
        ensureMusicPlaying();
      }
      audio.toggleAudioMute();
      return;
    }
    if (runPhase === 'title') {
      startFromTitle(performance.now());
      return;
    }
    if (runPhase === 'playing') {
      const tutHint = tutorialSnapshot(tutorial, layout, runPhase, battle.wave);
      if (tutHint.visible && tutHint.skipRect && inRect(x, y, tutHint.skipRect)) {
        tutorial = skipTutorial(tutorial);
        return;
      }
    }
    if (runPhase === 'drafting' && pickDraftCard(x, y)) return;
    if (
      isRestartUnlocked(performance.now()) &&
      isRestartPress(layout, computeEndModalLayout(layout).restartBtn, x, y)
    ) {
      restartRun();
    }
  },
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'm' || e.key === 'M') {
    if (runPhase !== 'title') {
      audio.start();
      ensureMusicPlaying();
    }
    audio.toggleAudioMute();
  } else if (
    runPhase === 'title' &&
    !e.repeat &&
    (e.key === 'Enter' || e.key === ' ' || e.code === 'Space')
  ) {
    e.preventDefault();
    startFromTitle(performance.now());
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
    advanceActive(runStats, dt * 1000);
    const motorEvents = tickMotor(state, dt, now, false, modifiers);
    if (motorEvents.length > 0) {
      handleActions(motorEvents, now);
    }
    if (runPhase === 'playing') {
      const battleFeedbacks = tickBattle(
        battle,
        dt * 1000,
        zombieCombatView(state),
        now,
      );
      trackEvadeBuff();
      if (battleFeedbacks.length > 0) {
        handleBattleFeedback(battleFeedbacks, now);
      }
    }
  }

  if (runPhase === 'playing' && state.burnoutActive) {
    vfx.emitSmoke(currentVfxAnchors(now).hand, dt * 1000, layout.Hz);
  }
  vfx.update(dt * 1000);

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
      hasSecondSawLine: modifiers.hasSecondSawLine,
      splices: battle.equipped,
    },
    shake,
    stumpFlashing: now < stumpFlashUntilMs,
    songLoading,
    vfx,
    draftChoices: runPhase === 'drafting' ? battle.draftChoices : undefined,
    battle: {
      wave: battle.wave,
      zombieHp: battle.zombie.hp,
      zombieMaxHp: battle.zombie.maxHp,
      enemy: battle.enemy,
      enemyFlashing: now < stumpFlashUntilMs,
      outcome: battle.outcome,
      equipped: battle.equipped,
      dodgeCritReady: battle.dodgeCritReady,
    },
    endModal: endModalView(now),
    waveBanner: currentWaveBannerView(now),
    enemyPose: currentEnemyPose(now),
    zombiePose: currentZombiePose(now),
    titleVisible: runPhase === 'title',
    tutorialHint: tutorialSnapshot(tutorial, layout, runPhase, battle.wave),
  };

  if (latency) {
    const t0 = performance.now();
    draw(ctx, layout, state, damageNumbers, audio, now, renderState);
    if (hud && runPhase === 'playing') {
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
    }
    const drawMs = performance.now() - t0;
    latency.markFrameDrawn(drawMs);
  } else {
    draw(ctx, layout, state, damageNumbers, audio, now, renderState);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
