import { describe, expect, it } from 'vitest';
import { syncAnimations } from '../src/shimmerSync.ts';

describe('shimmer sync', () => {
  it('starts every shimmer and skeleton animation at the same moment, and leaves other animations alone', () => {
    const loop = { getTiming: () => ({ iterations: Infinity }) };
    const once = { getTiming: () => ({ iterations: 1 }) };
    const list = [{ animationName: 'shimmer', startTime: 812, effect: loop }, { animationName: 'sk-shimmer', startTime: 40, effect: loop }, { animationName: 'wave-pulse', startTime: 300, effect: loop }, { animationName: 'sofar-breathe', startTime: 90, effect: once }];
    syncAnimations(list);
    // a one-time animation (the saved mark) keeps its own start, or it would be over before it showed
    expect(list.map((a) => a.startTime)).toEqual([0, 0, 300, 90]);
  });
});
