import {
  HYBRID_EDGE_SPAN,
  HYBRID_EDGE_START,
  HYBRID_X_SCALE,
  HYBRID_Y_SCALE,
  WHEEL_RELEASE_MS,
  WHEEL_SENSITIVITY_PX,
} from '../config';
import type { Layout } from '../render/layout';

export interface TurntableInputHandlers {
  canGrab?(x: number, y: number): boolean;
  onGrab(e: PointerEvent | WheelEvent): void;
  onSample(dTheta: number, time: number): void;
  onSampleBatchEnd(time: number): void;
  onRelease(): void;
  onPointerDownElsewhere(x: number, y: number): void;
}

/**
 * Horizontal-primary + edge-weighted vertical hybrid scratch angular delta.
 * Rightward drag always rotates clockwise (+), leftward always counter-clockwise (-);
 * outer edges smoothly blend vertical tangential motion.
 */
export function computeHybridDeltaTheta(
  x: number,
  dx: number,
  dy: number,
  cx: number,
  R: number,
): number {
  if (R <= 0) return 0;
  const relX = x - cx;
  const rawEdge =
    (Math.abs(relX) - HYBRID_EDGE_START * R) / (HYBRID_EDGE_SPAN * R);
  const wEdge = Math.max(0, Math.min(1, rawEdge));
  return (
    dx / (HYBRID_X_SCALE * R) +
    Math.sign(relX) * (dy / (HYBRID_Y_SCALE * R)) * wEdge
  );
}

/**
 * Convert trackpad/mouse wheel delta into scratch angular delta.
 */
export function computeWheelDeltaTheta(
  deltaX: number,
  deltaY: number,
  deltaMode: number,
): number {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  return ((-deltaX + deltaY) * unit) / WHEEL_SENSITIVITY_PX;
}

export function attachTurntableInput(
  canvas: HTMLCanvasElement,
  getLayout: () => Layout,
  handlers: TurntableInputHandlers,
): () => void {
  let rectLeft = 0;
  let rectTop = 0;

  const updateRect = (): void => {
    const rect = canvas.getBoundingClientRect();
    rectLeft = rect.left;
    rectTop = rect.top;
  };
  updateRect();

  let activePointerId: number | null = null;
  let lastX = 0;
  let lastY = 0;
  let wheelActive = false;
  let wheelTimer: ReturnType<typeof setTimeout> | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    if (activePointerId !== null) return;
    updateRect();

    const x = e.clientX - rectLeft;
    const y = e.clientY - rectTop;
    const layout = getLayout();
    const allowed = handlers.canGrab ? handlers.canGrab(x, y) : true;

    if (y < layout.bfH || !allowed) {
      handlers.onPointerDownElsewhere(x, y);
      return;
    }

    if (wheelTimer !== null) {
      globalThis.clearTimeout(wheelTimer);
      wheelTimer = null;
    }
    const wasGrabbing = wheelActive;
    wheelActive = false;

    activePointerId = e.pointerId;
    lastX = x;
    lastY = y;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic PointerEvents may throw on setPointerCapture; safe to ignore.
    }
    if (!wasGrabbing) {
      handlers.onGrab(e);
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== activePointerId) return;

    const coalesced = e.getCoalescedEvents?.();
    const samples = coalesced && coalesced.length > 0 ? coalesced : [e];
    const { cx, R } = getLayout().disc;

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      const x = sample.clientX - rectLeft;
      const y = sample.clientY - rectTop;
      const dx = x - lastX;
      const dy = y - lastY;
      lastX = x;
      lastY = y;

      const dTheta = computeHybridDeltaTheta(x, dx, dy, cx, R);
      const ts = sample.timeStamp === 0 ? e.timeStamp : sample.timeStamp;
      handlers.onSample(dTheta, ts);
    }

    handlers.onSampleBatchEnd(e.timeStamp);
  };

  const endGrab = (e: PointerEvent): void => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    if (!wheelActive) {
      handlers.onRelease();
    }
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    updateRect();

    const x = e.clientX - rectLeft;
    const y = e.clientY - rectTop;
    if (handlers.canGrab && !handlers.canGrab(x, y)) return;
    if (activePointerId !== null) return;

    const dTheta = computeWheelDeltaTheta(e.deltaX, e.deltaY, e.deltaMode);
    if (dTheta === 0 || !Number.isFinite(dTheta)) return;

    if (!wheelActive) {
      wheelActive = true;
      handlers.onGrab(e);
    }

    handlers.onSample(dTheta, e.timeStamp);
    handlers.onSampleBatchEnd(e.timeStamp);

    if (wheelTimer !== null) {
      globalThis.clearTimeout(wheelTimer);
    }
    wheelTimer = globalThis.setTimeout(() => {
      wheelTimer = null;
      if (!wheelActive) return;
      wheelActive = false;
      if (activePointerId === null) {
        handlers.onRelease();
      }
    }, WHEEL_RELEASE_MS);
  };

  const opts: AddEventListenerOptions = { passive: true };
  canvas.addEventListener('pointerdown', onPointerDown, opts);
  canvas.addEventListener('pointermove', onPointerMove, opts);
  canvas.addEventListener('pointerup', endGrab, opts);
  canvas.addEventListener('pointercancel', endGrab, opts);
  canvas.addEventListener('lostpointercapture', endGrab, opts);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', updateRect, opts);

  return () => {
    if (wheelTimer !== null) {
      globalThis.clearTimeout(wheelTimer);
      wheelTimer = null;
    }
    wheelActive = false;
    activePointerId = null;
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', endGrab);
    canvas.removeEventListener('pointercancel', endGrab);
    canvas.removeEventListener('lostpointercapture', endGrab);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('resize', updateRect);
  };
}
