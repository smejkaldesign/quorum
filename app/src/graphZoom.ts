export type ZoomSpeed = 'slow' | 'normal' | 'fast';

// zoom per pixel of wheel delta; slow is the old default, normal is 2.5 times that
export const ZOOM_RATES: Record<ZoomSpeed, number> = { slow: 0.0015, normal: 0.00375, fast: 0.006 };
// a trackpad pinch arrives as a ctrl wheel event with small deltas, so it gets a larger rate. A mouse wheel with ctrl
// held sends a full step (about 100), which keeps the plain rate
export const PINCH_BOOST = 4;
const PINCH_MAX_DELTA = 15;
export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 6;

export const zoomRate = (speed: ZoomSpeed | undefined) => ZOOM_RATES[speed ?? 'normal'] ?? ZOOM_RATES.normal;

// the camera scale after one wheel event
export function wheelZoom(k: number, deltaY: number, speed: ZoomSpeed | undefined, pinch = false) {
  const rate = zoomRate(speed) * (pinch && Math.abs(deltaY) < PINCH_MAX_DELTA ? PINCH_BOOST : 1);
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, k * Math.exp(-deltaY * rate)));
}
