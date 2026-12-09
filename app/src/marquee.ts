// Text cut off with an ellipsis scrolls sideways while the pointer rests on it, so the whole line can be read: after a
// short wait it moves at a reading pace and holds at the end; on leave it slides back quickly. One listener for the
// window finds any element whose computed style truncates (text-overflow: ellipsis, overflow hidden) and whose text is
// wider than its box. The element's own scroll position moves, so the layout never changes
const READ_PX_PER_S = 45;
const BACK_MS = 220;
const START_DELAY_MS = 350;

const frames = new WeakMap<HTMLElement, number>();
const saved = new WeakMap<HTMLElement, string>();
// text painted through its background (background-clip: text, the shimmer) draws twice once its box scrolls: once where
// it moved and once where it was. While such a line moves it paints in plain text colour; its inline style comes back
// when it slides home
const painted = new WeakMap<HTMLElement, string>();
const clipsText = (el: HTMLElement) => { const cs = getComputedStyle(el); return cs.backgroundClip === 'text' || cs.getPropertyValue('-webkit-background-clip') === 'text'; };
function plain(el: HTMLElement) {
  if (painted.has(el) || !clipsText(el)) return;
  painted.set(el, el.getAttribute('style') ?? '');
  el.style.background = 'none';
  el.style.animation = 'none';
  el.style.color = 'var(--text)';
}
function unplain(el: HTMLElement) {
  if (!painted.has(el)) return;
  const was = painted.get(el)!;
  painted.delete(el);
  const overflow = el.style.textOverflow;
  if (was) el.setAttribute('style', was); else el.removeAttribute('style');
  el.style.textOverflow = overflow;
}
let current: HTMLElement | null = null;
let timer = 0;

function truncated(el: HTMLElement) {
  const cs = getComputedStyle(el);
  return cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1;
}

function findTarget(from: EventTarget | null): HTMLElement | null {
  let el = from instanceof HTMLElement ? from : null;
  for (let i = 0; el && el !== document.body && i < 4; el = el.parentElement, i++) if (truncated(el)) return el;
  return null;
}

// moves the element's scroll to `to` over `ms`; eased out on the way back, steady on the way forward
function slide(el: HTMLElement, to: number, ms: number, back: boolean, done?: () => void) {
  cancelAnimationFrame(frames.get(el) ?? 0);
  const from = el.scrollLeft;
  const t0 = performance.now();
  const step = (now: number) => {
    const p = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
    el.scrollLeft = from + (to - from) * (back ? 1 - (1 - p) * (1 - p) : p);
    if (p < 1) frames.set(el, requestAnimationFrame(step));
    else { frames.delete(el); done?.(); }
  };
  frames.set(el, requestAnimationFrame(step));
}

function leave() {
  clearTimeout(timer);
  const el = current;
  current = null;
  if (!el) return;
  slide(el, 0, BACK_MS, true, () => { if (current !== el) { unplain(el); if (saved.has(el)) { el.style.textOverflow = saved.get(el)!; saved.delete(el); } } });
}

function enter(el: HTMLElement) {
  leave();
  current = el;
  timer = window.setTimeout(() => {
    if (current !== el) return;
    // the ellipsis would ride along at the end of the moving text, so the line clips while it moves
    if (!saved.has(el)) saved.set(el, el.style.textOverflow);
    el.style.textOverflow = 'clip';
    plain(el);
    const distance = el.scrollWidth - el.clientWidth;
    slide(el, distance, (distance / READ_PX_PER_S) * 1000, false);
  }, START_DELAY_MS);
}

export function installMarquee() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('mouseover', (e) => {
    const el = findTarget(e.target);
    if (el === current) return;
    if (el) enter(el); else leave();
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', leave, { passive: true });
}
