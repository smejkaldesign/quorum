// vindex.js: the watcher names paths, and syncPaths re-reads only those; a folder change still walks the vault
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createVaultIndex } from '../vindex.js';

let vault;
const write = (rel, text) => { const abs = path.join(vault, rel); mkdirSync(path.dirname(abs), { recursive: true }); writeFileSync(abs, text); utimesSync(abs, new Date(), new Date(Date.now() + 1000)); };
const open = (opts = {}) => {
  const index = createVaultIndex({ vault, isExcludedPath: () => false, isExcludedText: () => false, redact: (t) => t, onChange: () => {}, ...opts });
  index.sync();
  return index;
};
// the index once its link paths are read, so a link that opens nothing counts as missing (vaultPaths.js)
const openReady = async (opts = {}) => { const index = open(opts); await index.refreshPaths(); return index; };

afterEach(() => { if (vault) rmSync(vault, { recursive: true, force: true }); vault = null; });

describe('start', () => {
  it('reads the vault in batches, yielding between them, and reports every note once', async () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    for (let i = 0; i < 450; i++) write(`n-${i}.md`, `# N${i}\n\n[[n-${(i + 1) % 450}]]\n`);
    const changes = [];
    let yields = 0;
    const index = createVaultIndex({ vault, isExcludedPath: () => false, isExcludedText: () => false, redact: (t) => t, onChange: (rels) => changes.push(rels) });
    // counts the event loop turns the build lets through: one per batch boundary
    let probing = true;
    const probe = () => { if (!probing) return; yields++; setImmediate(probe); };
    setImmediate(probe);
    await index.start();
    probing = false;
    index.stop();
    expect(index.size()).toBe(450);
    expect(changes.length).toBe(1);
    expect(changes[0].length).toBe(450);
    expect(index.backlinks('n-0.md').map((b) => b.rel)).toEqual(['n-449.md']);
    // 450 notes in batches of 200 give the event loop at least two turns
    expect(yields).toBeGreaterThanOrEqual(2);
  });
});

describe('syncPaths', () => {
  it('re-reads only the named file and relinks what points at it', () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    write('a.md', '# A\n\n[[b]]\n');
    write('b.md', '# B\n');
    write('c.md', '# C\n');
    const index = open();
    expect(index.backlinks('b.md').map((b) => b.rel)).toEqual(['a.md']);
    write('c.md', '# C\n\n[[b]] now\n');
    expect(index.syncPaths(['c.md'])).toEqual(['c.md']);
    expect(index.backlinks('b.md').map((b) => b.rel).sort()).toEqual(['a.md', 'c.md']);
    // an unchanged file named by a noisy watcher costs a stat and nothing else
    expect(index.syncPaths(['a.md'])).toEqual([]);
  });

  it('drops a removed file and skips dot folders, non-notes and excluded paths', () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    write('a.md', '# A\n');
    write('private/p.md', '# P\n');
    write('.sessions/t.json', '{}');
    write('notes.txt', 'plain');
    const index = open({ isExcludedPath: (rel) => rel.startsWith('private/') });
    expect(index.rels()).toEqual(['a.md']);
    rmSync(path.join(vault, 'a.md'));
    expect(index.syncPaths(['a.md', '.sessions/t.json', 'notes.txt', 'private/p.md'])).toEqual(['a.md']);
    expect(index.rels()).toEqual([]);
  });

  it('walks the whole vault when a folder appears or goes away', () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    write('a.md', '# A\n');
    const index = open();
    write('topics/t1.md', '# T1\n');
    write('topics/t2.md', '# T2\n');
    expect(index.syncPaths(['topics']).sort()).toEqual(['topics/t1.md', 'topics/t2.md']);
    // a note edited in the same burst as the folder move is still reported, once
    write('a.md', '# A edited\n');
    rmSync(path.join(vault, 'topics'), { recursive: true });
    expect(index.syncPaths(['a.md', 'topics']).sort()).toEqual(['a.md', 'topics/t1.md', 'topics/t2.md']);
    expect(index.rels()).toEqual(['a.md']);
    expect(index.note('a.md').title).toBe('A edited');
  });
});

describe('graph cluster names', () => {
  it('names a cluster by its folder in plain words and keeps a rename over the generated name', () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'];
    days.forEach((d, i) => write(`01-daily/${d}.md`, `# ${d}\n\n[[${days[(i + 1) % days.length]}]]\n`));
    for (const n of ['a', 'b', 'c', 'd', 'e']) write(`00-inbox/${n}.md`, `# ${n}\n`);
    const node = (g) => g.nodes.find((n) => n.id === '01-daily/2026-11-01.md');
    let renamed = {};
    const index = open({ renamed: () => renamed });
    expect(node(index.graph())).toMatchObject({ cluster: 'Daily', clusterKey: 'folder:01-daily', clusterPath: '01-daily' });
    renamed = { 'folder:01-daily': 'Journal' };
    expect(node(index.graph()).cluster).toBe('Journal');
    index.sync();
    expect(node(index.graph()).cluster).toBe('Journal');
  });

  it('drops a kept name whose cluster is gone, once the vault has been read', () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    for (const n of ['a', 'b', 'c']) write(`work/${n}.md`, `# ${n}\n\n[[a]] [[b]] [[c]]\n`);
    for (const n of ['p', 'q', 'r', 's']) write(`${n}.md`, `# ${n}\n`);
    const renamed = { 'folder:work': 'Desk', 'folder:gone': 'Old' };
    const forgotten = [];
    const index = open({ renamed: () => renamed, forget: (keys) => forgotten.push(...keys) });
    expect(index.graph().nodes.find((n) => n.id === 'work/a.md').cluster).toBe('Desk');
    expect(forgotten).toEqual(['folder:gone']);
  });
});

describe('graph reuse', () => {
  it('hands back the same graph until a note, the graph settings or a cluster name changes', () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    write('a.md', '# a\n\n[[b]]\n');
    write('b.md', '# b\n');
    let renamed = {};
    const index = open({ renamed: () => renamed });
    const first = index.graph();
    expect(index.graph()).toBe(first);
    expect(index.sync()).toEqual([]);
    expect(index.graph()).toBe(first);

    write('c.md', '# c\n\n[[a]]\n');
    index.syncPaths(['c.md']);
    const second = index.graph();
    expect(second).not.toBe(first);
    expect(second.nodes.map((n) => n.id).sort()).toEqual(['a.md', 'b.md', 'c.md']);
    expect(second.links).toHaveLength(2);

    write('.obsidian/graph.json', JSON.stringify({ colorGroups: [{ query: 'path:a', color: { rgb: 16711680 } }] }));
    const third = index.graph();
    expect(third).not.toBe(second);
    expect(third.groups).toEqual([{ query: 'path:a', color: '#ff0000' }]);

    renamed = { 'folder:': 'Root' };
    expect(index.graph()).not.toBe(third);

    write('b.md', '# b\n\n[[nowhere]]\n');
    index.syncPaths(['b.md']);
    expect(index.graph().nodes.find((n) => n.id === 'b.md')).toBeTruthy();
    rmSync(path.join(vault, 'c.md'));
    index.syncPaths(['c.md']);
    expect(index.graph().nodes.map((n) => n.id).filter((id) => !id.startsWith('?')).sort()).toEqual(['a.md', 'b.md']);
  });
});

describe('linkHealth', () => {
  it('keeps its answer until the index changes, then reflects edits and deletes', async () => {
    vault = mkdtempSync(path.join(tmpdir(), 'vindex-'));
    write('a.md', '# A\n\n[[missing-one]]\n');
    const index = await openReady();
    const first = index.linkHealth();
    expect(first.map((m) => m.target)).toEqual(['missing-one']);
    expect(index.linkHealth()).toBe(first);
    write('b.md', '# B\n\n[[missing-two]]\n');
    index.syncPaths(['b.md']);
    expect(index.linkHealth().map((m) => m.target).sort()).toEqual(['missing-one', 'missing-two']);
    rmSync(path.join(vault, 'b.md'));
    index.syncPaths(['b.md']);
    expect(index.linkHealth().map((m) => m.target)).toEqual(['missing-one']);
    write('missing-one.md', '# Found\n');
    index.sync();
    expect(index.linkHealth()).toEqual([]);
  });
});
