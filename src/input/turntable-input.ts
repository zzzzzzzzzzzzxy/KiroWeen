import { DEADZONE_R, GRAB_R_MAX, GRAB_R_MIN } from '../config';
import { normalizeDelta } from '../core/timeline';
import type { Layout } from '../render/layout';

export interface TurntableInputHandlers {
  onGrab(e: PointerEvent): void;
  onSample(dTheta: number, time: number): void;
  onSampleBatchEnd(time: number): void;
  onRelease(): void;
  onPointerDownElsewhere(x: number, y: number): void;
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
  let lastPhi = 0;

  const onPointerDown = (e: PointerEvent): void => {
    if (activePointerId !== null) return;

    const x = e.clientX - rectLeft;
    const y = e.clientY - rectTop;
    const { cx, cy, R } = getLayout().disc;
    const dx = x - cx;
    const dy = y - cy;
    const r = Math.hypot(dx, dy);

    if (r < GRAB_R_MIN * R || r > GRAB_R_MAX * R) {
      handlers.onPointerDownElsewhere(x, y);
      return;
    }

    activePointerId = e.pointerId;
    lastPhi = Math.atan2(dy, dx);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic PointerEvents may throw on setPointerCapture; safe to ignore.
    }
    handlers.onGrab(e);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== activePointerId) return;

    const coalesced = e.getCoalescedEvents?.();
    const samples = coalesced && coalesced.length > 0 ? coalesced : [e];
    const { cx, cy, R } = getLayout().disc;
    const deadzoneR = DEADZONE_R * R;

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      const x = sample.clientX - rectLeft;
      const y = sample.clientY - rectTop;
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const phi = Math.atan2(dy, dx);
      const dTheta = r < deadzoneR ? 0 : normalizeDelta(phi - lastPhi);
      lastPhi = phi;
      const ts = sample.timeStamp === 0 ? e.timeStamp : sample.timeStamp;
      handlers.onSample(dTheta, ts);
    }

    handlers.onSampleBatchEnd(e.timeStamp);
  };

  const endGrab = (e: PointerEvent): void => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    handlers.onRelease();
  };

  const opts: AddEventListenerOptions = { passive: true };
  canvas.addEventListener('pointerdown', onPointerDown, opts);
  canvas.addEventListener('pointermove', onPointerMove, opts);
  canvas.addEventListener('pointerup', endGrab, opts);
  canvas.addEventListener('pointercancel', endGrab, opts);
  canvas.addEventListener('lostpointercapture', endGrab, opts);
  window.addEventListener('resize', updateRect, opts);

  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', endGrab);
    canvas.removeEventListener('pointercancel', endGrab);
    canvas.removeEventListener('lostpointercapture', endGrab);
    window.removeEventListener('resize', updateRect);
  };
}
