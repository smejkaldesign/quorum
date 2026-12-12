// A burst of vault-changed events becomes one read, once the burst settles.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../src/settle.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('settle', () => {
  it('runs once, 500 ms after the last of a burst', () => {
    let runs = 0;
    const s = settle(() => { runs += 1; }, 500);
    for (let i = 0; i < 20; i++) { s.poke(); vi.advanceTimersByTime(100); }
    expect(runs).toBe(0);
    vi.advanceTimersByTime(399);
    expect(runs).toBe(0);
    vi.advanceTimersByTime(1);
    expect(runs).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(runs).toBe(1);
  });
  it('runs again for a later burst', () => {
    let runs = 0;
    const s = settle(() => { runs += 1; }, 500);
    s.poke(); vi.advanceTimersByTime(500);
    s.poke(); vi.advanceTimersByTime(500);
    expect(runs).toBe(2);
  });
  it('drops a waiting run on cancel', () => {
    let runs = 0;
    const s = settle(() => { runs += 1; }, 500);
    s.poke(); s.cancel();
    vi.advanceTimersByTime(1000);
    expect(runs).toBe(0);
  });
});
