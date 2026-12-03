import type { BattleFeedback } from './combat/enemy';
import type { ActionEvent } from './core/game-state';
import type { SectorId } from './record/sector';
import type { Rect } from './render/battle-view';
import type { Layout } from './render/layout';
import { TUTORIAL_STYLE } from './tuning';

export type TutorialStepId = 'scratch' | 'parry' | 'rip';

export interface TutorialStepDef {
  readonly id: TutorialStepId;
  readonly chipText: string;
  readonly sector: SectorId;
  readonly text: string;
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: 'scratch',
    chipText: '1/3 搓盘',
    sector: 'move',
    text: '按住下半屏左右搓盘：绿区前进，红区斩击',
  },
  {
    id: 'parry',
    chipText: '2/3 弹反',
    sector: 'parry',
    text: '敌人黄条蓄力时，停在蓝区(5-6)完美弹反',
  },
  {
    id: 'rip',
    chipText: '3/3 拔刀',
    sector: 'attack',
    text: '红区推过 7.8 再拉回 6.2 使出逆向拔刀',
  },
];

export interface TutorialState {
  readonly firstRun: boolean;
  readonly stepIndex: number;
  readonly completed: boolean;
  readonly skipped: boolean;
  readonly scratchRad: number;
}

export interface TutorialSignal {
  readonly runPhase?: string;
  readonly wave?: number;
  readonly actions?: readonly Pick<ActionEvent, 'type'>[];
  readonly feedbacks?: readonly Pick<BattleFeedback, 'type'>[];
  readonly playerScratchDeltaRad?: number;
  readonly fromPlayer?: boolean;
}

export interface TutorialHintLayout {
  rect: Rect;
  chipRect: Rect;
  textRect: Rect;
  skipRect: Rect;
}

export interface TutorialHintSnapshot {
  visible: boolean;
  step: TutorialStepId | null;
  stepIndex: number;
  totalSteps: number;
  completed: boolean;
  skipped: boolean;
  chipText: string;
  sector: SectorId | null;
  text: string;
  rect: Rect | null;
  skipRect: Rect | null;
}

export function createTutorialState(): TutorialState {
  return {
    firstRun: true,
    stepIndex: 0,
    completed: false,
    skipped: false,
    scratchRad: 0,
  };
}

export function endFirstRun(state: TutorialState): TutorialState {
  if (!state.firstRun) return state;
  return { ...state, firstRun: false };
}

export function skipTutorial(state: TutorialState): TutorialState {
  if (state.completed && state.skipped) return state;
  return {
    ...state,
    completed: true,
    skipped: true,
  };
}

export function currentTutorialStep(state: TutorialState): TutorialStepId | null {
  if (!state.firstRun || state.completed || state.skipped) return null;
  const spec = TUTORIAL_STEPS[state.stepIndex];
  return spec ? spec.id : null;
}

export function isTutorialVisible(
  state: TutorialState,
  runPhase: string,
  wave: number,
): boolean {
  return (
    state.firstRun &&
    !state.completed &&
    !state.skipped &&
    runPhase === 'playing' &&
    wave === 1 &&
    state.stepIndex < TUTORIAL_STEPS.length
  );
}

function hasScratchAdvance(
  nextScratchRad: number,
  actions: readonly Pick<ActionEvent, 'type'>[],
  feedbacks: readonly Pick<BattleFeedback, 'type'>[],
): boolean {
  if (nextScratchRad >= TUTORIAL_STYLE.scratchMinRad) return true;
  for (let i = 0; i < actions.length; i++) {
    if (actions[i].type !== 'burnout') return true;
  }
  for (let i = 0; i < feedbacks.length; i++) {
    const t = feedbacks[i].type;
    if (t === 'hit' || t === 'whiff' || t === 'deflect' || t === 'shatter') {
      return true;
    }
  }
  return false;
}

function hasParryAdvance(feedbacks: readonly Pick<BattleFeedback, 'type'>[]): boolean {
  for (let i = 0; i < feedbacks.length; i++) {
    if (feedbacks[i].type === 'perfect_parry') return true;
  }
  return false;
}

function hasRipAdvance(
  actions: readonly Pick<ActionEvent, 'type'>[],
  feedbacks: readonly Pick<BattleFeedback, 'type'>[],
): boolean {
  for (let i = 0; i < actions.length; i++) {
    if (actions[i].type === 'rip') return true;
  }
  for (let i = 0; i < feedbacks.length; i++) {
    const fb = feedbacks[i];
    if (fb.type === 'shatter') return true;
    if (
      fb.type === 'hit' &&
      'actionType' in fb &&
      (fb as { actionType?: string }).actionType === 'rip'
    ) {
      return true;
    }
  }
  return false;
}

export function advanceTutorial(
  state: TutorialState,
  signal: TutorialSignal,
): TutorialState {
  if (!state.firstRun || state.completed || state.skipped) return state;
  if (signal.runPhase !== undefined && signal.runPhase !== 'playing') return state;
  if (signal.wave !== undefined && signal.wave !== 1) return state;

  const current = TUTORIAL_STEPS[state.stepIndex];
  if (!current) return state;

  const actions = signal.actions ?? [];
  const feedbacks = signal.feedbacks ?? [];
  const fromPlayer = signal.fromPlayer !== false;
  const deltaRad = Math.abs(signal.playerScratchDeltaRad ?? 0);
  const nextScratchRad =
    current.id === 'scratch' && fromPlayer && Number.isFinite(deltaRad)
      ? state.scratchRad + deltaRad
      : state.scratchRad;

  let shouldAdvance = false;
  if (current.id === 'scratch') {
    shouldAdvance =
      fromPlayer && hasScratchAdvance(nextScratchRad, actions, feedbacks);
  } else if (current.id === 'parry') {
    shouldAdvance = hasParryAdvance(feedbacks);
  } else if (current.id === 'rip') {
    shouldAdvance = fromPlayer && hasRipAdvance(actions, feedbacks);
  }

  if (shouldAdvance) {
    const nextIndex = state.stepIndex + 1;
    return {
      ...state,
      stepIndex: nextIndex,
      completed: nextIndex >= TUTORIAL_STEPS.length,
      scratchRad: 0,
    };
  }

  if (nextScratchRad !== state.scratchRad) {
    return { ...state, scratchRad: nextScratchRad };
  }

  return state;
}

export function computeTutorialHintLayout(layout: Layout): TutorialHintLayout {
  const { W, bfH, groundY } = layout;
  const side = TUTORIAL_STYLE.sideMarginPx;
  const w = Math.min(TUTORIAL_STYLE.maxWidthPx, Math.max(180, W - 2 * side));
  const x = Math.round((W - w) / 2);

  const bandTop = Math.ceil(groundY) + TUTORIAL_STYLE.topGapPx;
  const bandBottom = bfH - TUTORIAL_STYLE.bottomGapPx;
  const rawAvail = bandBottom - bandTop;
  const h = Math.min(
    TUTORIAL_STYLE.maxHeightPx,
    Math.max(TUTORIAL_STYLE.minHeightPx, rawAvail),
  );
  const maxY = Math.max(74, bfH - h - TUTORIAL_STYLE.bottomGapPx);
  const y = Math.min(maxY, Math.max(74, Math.round(bandTop + Math.max(0, rawAvail - h) / 2)));

  const narrow = W < 520;
  const chipW = narrow
    ? TUTORIAL_STYLE.chipWidthMobilePx
    : TUTORIAL_STYLE.chipWidthDesktopPx;
  const skipW = narrow
    ? TUTORIAL_STYLE.skipWidthMobilePx
    : TUTORIAL_STYLE.skipWidthDesktopPx;
  const skipH = Math.min(TUTORIAL_STYLE.skipHeightPx, Math.max(24, h - 10));

  const chipRect: Rect = {
    x: x + 6,
    y: y + 6,
    w: chipW,
    h: h - 12,
  };
  const skipRect: Rect = {
    x: x + w - skipW - 6,
    y: Math.round(y + (h - skipH) / 2),
    w: skipW,
    h: skipH,
  };
  const textX = chipRect.x + chipRect.w + 8;
  const textRect: Rect = {
    x: textX,
    y: y + 4,
    w: Math.max(40, skipRect.x - textX - 8),
    h: h - 8,
  };

  return {
    rect: { x, y, w, h },
    chipRect,
    textRect,
    skipRect,
  };
}

export function tutorialSnapshot(
  state: TutorialState,
  layout: Layout,
  runPhase: string,
  wave: number,
): TutorialHintSnapshot {
  const visible = isTutorialVisible(state, runPhase, wave);
  if (!visible) {
    return {
      visible: false,
      step: null,
      stepIndex: state.completed ? TUTORIAL_STEPS.length : state.stepIndex,
      totalSteps: TUTORIAL_STEPS.length,
      completed: state.completed,
      skipped: state.skipped,
      chipText: '',
      sector: null,
      text: '',
      rect: null,
      skipRect: null,
    };
  }
  const spec = TUTORIAL_STEPS[state.stepIndex];
  const geom = computeTutorialHintLayout(layout);
  return {
    visible: true,
    step: spec.id,
    stepIndex: state.stepIndex + 1,
    totalSteps: TUTORIAL_STEPS.length,
    completed: state.completed,
    skipped: state.skipped,
    chipText: spec.chipText,
    sector: spec.sector,
    text: spec.text,
    rect: geom.rect,
    skipRect: geom.skipRect,
  };
}
