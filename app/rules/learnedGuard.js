// Learned facts already written that the keeper's guard would now hold (cli/factGuard.mjs), citation included: lines in
// the facts file, or in a quorum:learned block an earlier version left in a file of the person's, that read as
// instructions to an agent or carry a link, a code span, a shell command, a path outside the vault, a tool name or hidden
// characters. One finding per file lists each line with its reason. There is no fix: which lines go, or how to reword them, is the person's
// call, and Archive keeps them as they are
import { KEEP_RE, isFactsFile, keeperBlock, learnedLines } from '../cli/learned.mjs';
import { finding, plural, quote, skipped } from './common.js';
import { factProblem } from '../cli/factGuard.mjs';

export const rule = { id: 'note.learned-guard', version: 1, label: 'Learned facts that read as instructions to an agent' };

export function run({ notes }) {
  const out = [];
  for (const n of notes) {
    if (!isFactsFile(n.text) && (skipped(n) || !keeperBlock(n.text))) continue;
    const bad = learnedLines(n.text).map((l) => ({ l, why: factProblem(l, { keep: KEEP_RE }) })).filter((x) => x.why);
    if (!bad.length) continue;
    const what = plural(bad.length, 'learned fact');
    out.push(finding(rule, {
      key: n.rel, target: n.rel, notes: [n.rel],
      title: `${quote(n.rel)} holds ${what} Quorum would no longer write`,
      problem: `Learned facts come from meeting notes, which other people can write in, and agents read them. ${bad.length === 1 ? 'This line fails' : 'These lines fail'} the check Quorum now runs before it writes a fact.`,
      proposal: `Open ${quote(n.rel)} and remove or reword ${bad.length === 1 ? 'the line' : 'the lines'}. Archive keeps ${bad.length === 1 ? 'it' : 'them'} as ${bad.length === 1 ? 'it is' : 'they are'}.`,
      evidence: bad.map((x) => `${x.l.replace(/^-\s*/, '')} (${x.why.replace(/\.$/, '')})`),
      meta: [['File', n.rel]],
    }));
  }
  return out;
}
