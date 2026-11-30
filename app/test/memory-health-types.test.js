import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATEGORIES, RULE_TYPE, pickedTypes, typeOptions } from '../memoryHealth.js';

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

// the list itself: one flat list with no section per rule, and rows that may shrink so they never scroll sideways
describe('the Needs review list layout (#220)', () => {
  const src = (rel) => readFileSync(path.join(import.meta.dirname, '..', rel), 'utf8');
  it('renders findings as one flat list', () => {
    const tsx = src('src/MemoryFindings.tsx');
    expect(tsx).not.toMatch(/<section|mh-group|<h3>/);
    expect(tsx).toContain('className="nf-list mh-findings"');
  });
  it('lets every row box shrink and ends long titles in an ellipsis', () => {
    const css = src('src/styles.css');
    expect(css).not.toMatch(/\.mh-findings\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/\.mh-page \.nf-row \{ min-width: 0; max-width: 100%; \}/);
    expect(css).toMatch(/\.mh-row \.nf-line, \.mh-row \.nf-head \{ min-width: 0; \}/);
    expect(css).toMatch(/\.mh-row \.nf-title \{[^}]*text-overflow: ellipsis/);
  });
});
