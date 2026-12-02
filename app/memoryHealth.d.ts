import type { MissingLink } from './src/quorum';

export type HealthCategory = 'missing' | 'alias' | 'similar' | 'unlink' | 'outside' | 'elsewhere';
export type HealthAction = 'create' | 'alias' | 'relink' | 'unlink' | 'leave';
export type Issue = {
  key: string; target: string; category: HealthCategory; title: string; fix: string; problem: string; effect: string; recommend: string; solution: string; value: string; decline: string; action: HealthAction; next: HealthAction | null; sources: string[]; contexts: { rel: string; title?: string; text: string }[]; createIn: string;
  candidate: (MissingLink['candidates'][number] & { folder?: boolean }) | null; path: string; reviewOnly: boolean; found: MissingLink['found'] | null; confidential: string | null; links: number; notes: number;
  folder: { folder: string; count: number } | null; lastAt: number | null;
  group?: LineGroup;
};
// the dead links one line holds, as one issue (groupByLine)
export type LineGroup = { rel: string; line: number; targets: string[] };
export type CategoryCount = { id: HealthCategory | 'left'; label: string; count: number };
export const CATEGORIES: { id: HealthCategory; label: string }[];
export const RULE_TYPE: 'rule:';
export function typeOptions(findings?: { ruleId: string; rule: string; archived?: boolean }[], opts?: { archived?: boolean | null }): [string, string][];
export function keepPicked(picked?: string[], options?: [string, string][]): string[];
export function shownFindings<F extends { ruleId: string; rule: string; title: string; notes?: string[]; archived?: boolean }>(findings?: F[], opts?: { archived?: boolean; q?: string; picked?: string[] }): F[];
export function archiveAllPlan<I, F, O>(parts?: { issues?: I[]; findings?: F[]; others?: O[] }): { issues: I[]; findings: F[]; others: O[]; count: number };
export function pickedTypes(picked?: string[]): { any: boolean; links: HealthCategory[]; rules: string[]; issues: boolean; finding: (f: { ruleId: string }) => boolean };
export const LEFT_LABEL: string;
export function categoryOf(m: MissingLink): HealthCategory;
export function topFolder(sources: string[]): { folder: string; count: number } | null;
export function issueOf(m: MissingLink): Issue;
export function categoryCounts(items: MissingLink[], left?: Set<string>): CategoryCount[];
export function countsLine(counts: CategoryCount[]): string;
export function footerFacts(issue: Issue, opts?: { date?: (t: number) => string }): string[];
export function fileIssues(lines: { target: string; line: number }[], items: MissingLink[], left?: Set<string>): { line: number; issue: Issue }[];
export function healthMarks(items: MissingLink[], left?: Set<string>): { files: Record<string, number>; folders: Record<string, number> };
export type HealthSort = 'links' | 'recent' | 'az';
export const HEALTH_SORTS: [HealthSort, string][];
export function healthList(items: MissingLink[], opts?: { tab?: 'open' | 'left'; categories?: HealthCategory[]; q?: string; sort?: HealthSort; left?: Set<string> }): Issue[];
export const ENTRY_ID: { issue: 'r:link:'; finding: 'r:find:'; run: 'f:' };
type RunLike = { id: string; key: string; kind?: 'batch'; status: 'queued' | 'running' | 'success' | 'error'; items?: { id: string; itemAt?: number | null }[]; itemAt?: number | null; endedAt: number | null; queuedAt: number; undoneAt?: number | null; target?: string };
type FindingLike = { key: string; at: number; title: string };
type OtherLike = { id: string; at: number; summary?: { line: string }; review?: { kind: string } };
export type HealthEntry<R, F, O> =
  | { kind: 'issue'; id: string; at: number; name: string; links: number; issue: Issue }
  | { kind: 'run'; id: string; at: number; name: string; links: number; run: R }
  | { kind: 'finding'; id: string; at: number; name: string; links: number; finding: F }
  | { kind: 'other'; id: string; at: number; name: string; links: number; row: O };
export function runItemIds(r: RunLike): string[];
export function runAt(r: RunLike): number;
export function runsShown<R extends RunLike>(runs?: R[], present?: Set<string>): R[];
export function healthEntries<R extends RunLike, F extends FindingLike, O extends OtherLike>(parts?: { issues?: Issue[]; runs?: R[]; findings?: F[]; others?: O[]; sort?: HealthSort }): HealthEntry<R, F, O>[];
export function bulkParts<R extends RunLike, F extends FindingLike, O extends OtherLike>(entries?: HealthEntry<R, F, O>[], picked?: Set<string>, opts?: { live?: Set<string>; archived?: boolean }): {
  picked: number; issues: Extract<HealthEntry<R, F, O>, { kind: 'issue' }>[]; runs: Extract<HealthEntry<R, F, O>, { kind: 'run' }>[]; findings: Extract<HealthEntry<R, F, O>, { kind: 'finding' }>[]; others: Extract<HealthEntry<R, F, O>, { kind: 'other' }>[];
  archive: HealthEntry<R, F, O>[]; archiveSkipped: number; approve: HealthEntry<R, F, O>[]; approveSkipped: number; planned: HealthEntry<R, F, O>[]; back: HealthEntry<R, F, O>[];
};
export function optionsOf(m: MissingLink): HealthAction[];
export function contextWords(m: MissingLink): number;
export function issueMeta(issue: Issue, opts?: { date?: (t: number) => string }): [string, string][];
export const LINE_KEY: string;
export const MIN_LINE: number;
export function groupByLine(items: MissingLink[], opts?: { left?: Set<string>; declined?: Record<string, string[]> }): MissingLink[];
export function lineKey(rel: string, targets: string[]): string;
