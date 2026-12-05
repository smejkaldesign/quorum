// Background imports, one at a time per source. A running one can be cancelled: its work gets an AbortSignal, each
// progress call after the cancel throws, and the job stays running (cancelling) until the work has stopped, so no second
// run starts beside it. It then ends as cancelled with what it had done kept. The renderer gets every change on 'source-job' so a card can show
// progress while the user is elsewhere, and the finished state (counts, failures) stays until the next run.
export function createJobs({ emit = () => {}, now = () => Date.now() } = {}) {
  const jobs = {};
  const promises = {};
  const controllers = {};
  const publish = (job) => { emit({ ...job, failed: [...job.failed] }); };
  const end = (job) => { job.status = 'cancelled'; job.cancelling = false; job.finishedAt = now(); publish(job); };
  const snapshot = (id) => (jobs[id] ? { ...jobs[id], failed: [...jobs[id].failed] } : null);
  return {
    snapshot,
    all: () => Object.fromEntries(Object.keys(jobs).map((id) => [id, snapshot(id)])),
    running: (id) => jobs[id]?.status === 'running',
    // fn gets progress(patch) and runs to completion; its return value becomes job.result
    run: (id, label, fn) => {
      if (jobs[id]?.status === 'running') return promises[id];
      const job = { id, label, status: 'running', done: 0, total: null, message: null, error: null, failed: [], result: null, startedAt: now(), finishedAt: null };
      jobs[id] = job;
      publish(job);
      const ctl = new AbortController();
      controllers[id] = ctl;
      const progress = (patch) => { if (ctl.signal.aborted) throw new Error('Cancelled.'); Object.assign(job, patch); publish(job); };
      promises[id] = Promise.resolve()
        .then(() => fn(progress, ctl.signal))
        .then((result) => { if (job.cancelling) { end(job); return result; } job.status = 'done'; job.result = result ?? null; job.finishedAt = now(); publish(job); return result; })
        .catch((err) => { if (job.cancelling) { end(job); return null; } job.status = 'failed'; job.error = err?.message ?? String(err); job.finishedAt = now(); publish(job); throw err; });
      return promises[id];
    },
    // stops a running job; false when none runs
    cancel: (id) => {
      const job = jobs[id];
      if (job?.status !== 'running' || job.cancelling) return false;
      job.cancelling = true; job.message = 'Cancelling…'; publish(job);
      controllers[id]?.abort();
      return true;
    },
  };
}
