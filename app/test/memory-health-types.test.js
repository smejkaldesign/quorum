import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATEGORIES, RULE_TYPE, archiveAllPlan, keepPicked, pickedTypes, shownFindings, typeOptions } from '../memoryHealth.js';

const f = (ruleId, rule) => ({ ruleId, rule });
const FINDINGS = [f('note.stale', 'Notes that look out of date'), f('note.orphans', 'Notes nothing links to'), f('note.stale', 'Notes that look out of date')];

describe('the Memory health Type filter (#220)', () => {
  it('lists the link categories, then one entry per review rule that has findings', () => {
    const opts = typeOptions(FINDINGS);
    expect(opts.slice(0, CATEGORIES.length)).toEqual(CATEGORIES.map((c) => [c.id, c.label]));
    expect(opts.slice(CATEGORIES.length)).toEqual([[`${RULE_TYPE}note.orphans`, 'Notes nothing links to'], [`${RULE_TYPE}note.stale`, 'Notes that look out of date']]);
    expect(typeOptions([])).toHaveLength(CATEGORIES.length);
  });
  it('shows everything with nothing picked', () => {
    const t = pickedTypes([]);
    expect(t.issues).toBe(true);
    expect(FINDINGS.every(t.finding)).toBe(true);
  });
  it('narrows findings to the picked rules and hides link issues when only rules are picked', () => {
    const t = pickedTypes([`${RULE_TYPE}note.stale`]);
    expect(t.issues).toBe(false);
    expect(FINDINGS.filter(t.finding).map((x) => x.ruleId)).toEqual(['note.stale', 'note.stale']);
  });
  it('narrows link issues to the picked categories and hides findings when only categories are picked', () => {
    const t = pickedTypes(['missing']);
    expect(t.issues).toBe(true);
    expect(t.links).toEqual(['missing']);
    expect(FINDINGS.filter(t.finding)).toEqual([]);
  });
  it('takes both kinds at once', () => {
    const t = pickedTypes(['unlink', `${RULE_TYPE}note.orphans`]);
    expect(t.links).toEqual(['unlink']);
    expect(t.rules).toEqual(['note.orphans']);
    expect(t.issues).toBe(true);
    expect(FINDINGS.filter(t.finding).map((x) => x.ruleId)).toEqual(['note.orphans']);
  });
});

describe('the Type filter after review fixes (#223)', () => {
  const F = [
    { ruleId: 'note.stale', rule: 'Notes that look out of date', title: 'Areas/hiring.md has not changed', notes: ['Areas/hiring.md'], archived: false, key: 's1' },
    { ruleId: 'note.orphans', rule: 'Notes nothing links to', title: 'Inbox/capture.md has no links', notes: ['Inbox/capture.md'], archived: true, key: 'o1' },
    { ruleId: 'note.stale', rule: 'Notes that look out of date', title: 'Projects/old.md has not changed', notes: ['Projects/old.md'], archived: false, key: 's2' },
  ];
  it('offers only the rules with findings on the current tab', () => {
    const open = typeOptions(F, { archived: false }).slice(CATEGORIES.length).map(([id]) => id);
    const archived = typeOptions(F, { archived: true }).slice(CATEGORIES.length).map(([id]) => id);
    expect(open).toEqual([`${RULE_TYPE}note.stale`]);
    expect(archived).toEqual([`${RULE_TYPE}note.orphans`]);
  });
  it('drops a pick that is no longer offered and keeps the rest, the same array when nothing changes', () => {
    const opts = typeOptions(F, { archived: false });
    const picked = ['missing', `${RULE_TYPE}note.stale`];
    expect(keepPicked(picked, opts)).toBe(picked);
    expect(keepPicked(['missing', `${RULE_TYPE}note.orphans`], opts)).toEqual(['missing']);
    // the last stale finding approved: its pick goes, so no chip reads rule:note.stale
    expect(keepPicked([`${RULE_TYPE}note.stale`], typeOptions([], { archived: false }))).toEqual([]);
  });
  it('lists the findings a tab shows, by side, type and search words', () => {
    expect(shownFindings(F, { archived: false }).map((f) => f.key)).toEqual(['s1', 's2']);
    expect(shownFindings(F, { archived: true }).map((f) => f.key)).toEqual(['o1']);
    expect(shownFindings(F, { archived: false, q: 'hiring' }).map((f) => f.key)).toEqual(['s1']);
    expect(shownFindings(F, { archived: false, picked: ['missing'] })).toEqual([]);
  });
  it('Archive all N shown takes every shown item, on every page, and counts them', () => {
    const issues = Array.from({ length: 60 }, (_, i) => ({ key: `l${i}` }));
    const plan = archiveAllPlan({ issues, findings: shownFindings(F, { archived: false }), others: [{ id: 'r:pastfix:1' }] });
    expect(plan.count).toBe(63);
    expect(plan.findings.map((f) => f.key)).toEqual(['s1', 's2']);
    expect(archiveAllPlan({}).count).toBe(0);
  });
  it('confirms with the count before it archives', () => {
    const tsx = readFileSync(path.join(import.meta.dirname, '..', 'src/LinkHealth.tsx'), 'utf8');
    expect(tsx).toContain('Archive all {allShown.count} shown');
    expect(tsx).toContain('title={`Archive all ${allShown.count} shown?`}');
    expect(tsx).toMatch(/onDone=\{\(ok\) => \{ if \(ok\) archiveAll\(\); else setConfirmAll\(false\); \}\}/);
  });
});

// the list itself: one flat list with no section per rule, and rows that may shrink so they never scroll sideways
describe('the Needs review list layout (#220)', () => {
  const src = (rel) => readFileSync(path.join(import.meta.dirname, '..', rel), 'utf8');
  it('renders every kind in one flat list with one row', () => {
    const tsx = src('src/LinkHealth.tsx');
    // one list, and no second list for findings or for the past fixes below the Show more button
    expect(tsx.match(/className="nf-list"/g)).toHaveLength(1);
    expect(tsx).not.toMatch(/<MemoryFindings|<FeedItem|<RunRow|mh-findings/);
    expect(src('src/MemoryFindings.tsx')).not.toMatch(/<section|mh-group|<h3>|nf-list|nf-row/);
  });
  it('keeps View, the status and the chevron in place on every row', () => {
    const tsx = src('src/LinkHealth.tsx');
    // View sits outside the hover swap, so hovering a row never adds or removes it; a row with no note keeps its place
    expect(tsx).toMatch(/onView \? <ViewButton[^\n]*: <span className="mh-view-gap"/);
    expect(tsx).not.toMatch(/mh-hover[^\n]*<ViewButton/);
    expect(src('src/styles.css')).toMatch(/\.mh-view-gap \{ flex: none; width: 32px; height: 32px; \}/);
  });
  it('lets every row box shrink and ends long titles in an ellipsis', () => {
    const css = src('src/styles.css');
    expect(css).not.toMatch(/\.mh-findings\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/\.mh-page \.nf-row \{ min-width: 0; max-width: 100%; \}/);
    expect(css).toMatch(/\.mh-row \.nf-line, \.mh-row \.nf-head \{ min-width: 0; \}/);
    expect(css).toMatch(/\.mh-row \.nf-title \{[^}]*text-overflow: ellipsis/);
  });
});
