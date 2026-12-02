import { ReviewDetails } from './NotificationsView';
import type { MemoryDraft, MemoryFinding } from './quorum';
import { DraftEvidence } from './MemoryDraft';

// The review rules' findings in Memory health (rules/index.js): stale notes, duplicates, frontmatter, confidential
// marks, secrets, oversized and orphan notes. They list in Memory health's one list with the same row as every other
// item (LinkHealth.tsx); each row names its rule, and the Type filter narrows the list by rule (memoryHealth.js
// typeOptions). Approve runs the finding's fix or the change its rule allows, or keeps the note as it is
// (reviewApprove.js); View opens the note; Archive sets the finding aside until its evidence changes. A grouped finding
// (fix.pick: one type for a folder's notes) lists its notes with a tick each in its details; Approve runs on the ticked ones.
export const openNote = (abs: string) => window.dispatchEvent(new CustomEvent('quorum:open-memory', { detail: abs }));
export const findingId = (key: string) => `r:find:${key}`;
// what Approve does on a finding, in one line: a fix the agent drafted, its own fix, the change its rule allows, or keep as is
export const findingSays = (f: MemoryFinding, drafts: Record<string, MemoryDraft>) => (drafts[findingId(f.key)]
  ? `Run the fix the agent drafted: ${drafts[findingId(f.key)].line ?? ''}`
  : f.approve?.says ?? (f.fix ? f.proposal : 'Keep the note as it is and mark the item done.'));

// a finding's details, folded open under its row: what Approve does, the problem, the evidence, the ticks of a grouped
// finding and the agent's draft
export function FindingDetails({ finding: f, drafts, archived, ticked, onTick }: {
  finding: MemoryFinding; drafts: Record<string, MemoryDraft>; archived: boolean; ticked: string[]; onTick: (rel: string) => void;
}) {
  const draft = drafts[findingId(f.key)];
  return (
    <>
      <ReviewDetails recommendation={findingSays(f, drafts)} problem={f.problem} solution={f.proposal}
        meta={[...f.evidence.map((e, i) => [i ? `Evidence ${i + 1}` : 'Evidence', e] as [string, string]), ...f.meta]} />
      {f.fix?.pick && !archived && (
        <fieldset className="mh-picks">
          <legend>Approve sets it on the ticked notes ({ticked.length} of {f.notes.length})</legend>
          {f.notes.map((rel) => (
            <label key={rel} className="mh-pick"><input type="checkbox" checked={ticked.includes(rel)} onChange={() => onTick(rel)} /><span>{rel}</span></label>
          ))}
        </fieldset>
      )}
      {draft && <DraftEvidence draft={draft} />}
    </>
  );
}
