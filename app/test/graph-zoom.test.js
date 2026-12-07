import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, MIN_ZOOM, PINCH_BOOST, wheelZoom, zoomRate } from '../src/graphZoom';

describe('graph wheel zoom', () => {
  it('defaults to normal, 2.5 times the old rate of 0.0015', () => {
    expect(zoomRate(undefined)).toBe(zoomRate('normal'));
    expect(zoomRate('normal') / 0.0015).toBeCloseTo(2.5);
    expect(zoomRate('slow')).toBe(0.0015);
    expect(zoomRate('fast')).toBeGreaterThan(zoomRate('normal'));
  });

  it('zooms in on a negative delta and out on a positive one', () => {
    expect(wheelZoom(1, -100, 'normal')).toBeCloseTo(Math.exp(0.375));
    expect(wheelZoom(1, 100, 'normal')).toBeCloseTo(Math.exp(-0.375));
  });

  it('gives a pinch a larger step than a scroll of the same delta', () => {
    expect(wheelZoom(1, -10, 'normal', true)).toBeCloseTo(Math.exp(10 * 0.00375 * PINCH_BOOST));
    // a mouse wheel step with ctrl held is a full step, which keeps the plain rate
    expect(wheelZoom(1, -100, 'normal', true)).toBeCloseTo(Math.exp(100 * 0.00375));
    expect(wheelZoom(1, -10, 'normal', true)).toBeGreaterThan(wheelZoom(1, -10, 'normal'));
  });

  it('keeps the scale inside its limits', () => {
    expect(wheelZoom(5, -100000, 'fast')).toBe(MAX_ZOOM);
    expect(wheelZoom(0.05, 100000, 'fast')).toBe(MIN_ZOOM);
  });
});
