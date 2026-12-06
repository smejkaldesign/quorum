import { describe, expect, it } from 'vitest';
import { syncAnimations } from '../src/shimmerSync.ts';

describe('shimmer sync', () => {
  it('starts every shimmer and skeleton animation at the same moment, and leaves other animations alone', () => {
    const list = [{ animationName: 'shimmer', startTime: 812 }, { animationName: 'sk-shimmer', startTime: 40 }, { animationName: 'wave-pulse', startTime: 300 }, { animationName: 'shimmer', startTime: 0 }];
    syncAnimations(list);
    expect(list.map((a) => a.startTime)).toEqual([0, 0, 300, 0]);
  });
});
