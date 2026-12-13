// Runs fn once, ms after the last poke: a burst of vault-changed events becomes one read after it settles.
// cancel drops a run still waiting (an unmounted component)
export function settle(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    poke: () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; fn(); }, ms);
    },
    cancel: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
