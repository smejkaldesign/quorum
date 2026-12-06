// Every shimmer (and skeleton) animation on screen runs on one clock: each one starts its cycle at the same moment of the
// document timeline, so text shimmering across several rows moves together however late a row appeared. A new
// animation is found after the DOM changes, once per frame
const SYNCED = new Set(['shimmer', 'sk-shimmer', 'sofar-breathe']);

export function syncAnimations(list: Animation[]) {
  for (const a of list) {
    const name = (a as CSSAnimation).animationName;
    // a looping animation only: a one-time one (a saved mark) set to the start of the clock would already be over
    const loops = a.effect?.getTiming?.().iterations === Infinity;
    if (SYNCED.has(name) && loops && a.startTime !== 0) a.startTime = 0;
  }
}

export function installShimmerSync() {
  if (typeof document.getAnimations !== 'function') return;
  let queued = false;
  const run = () => { queued = false; syncAnimations(document.getAnimations()); };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  later();
}
