// The local chat store keeps parsed chats in memory and reads a file again only when it changed on disk.
import { chmodSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chatStore } from '../store/local.js';

let dir;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'qchats-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const chat = (id, title, turns = 1) => ({ id, title, createdAt: '2026-12-01T10:00:00.000Z', turns: Array.from({ length: turns }, (_, i) => ({ q: `q${i}`, a: `a${i}` })) });

describe('chatStore', () => {
  it('lists, reads, writes and removes chats', () => {
    const s = chatStore(dir);
    expect(s.list()).toEqual([]);
    s.write(chat('chat-1', 'One'));
    s.write(chat('chat-2', 'Two', 2));
    expect(s.list().map((c) => c.title).sort()).toEqual(['One', 'Two']);
    expect(s.read('chat-2').turns).toHaveLength(2);
    expect(JSON.parse(readFileSync(path.join(dir, 'chat-1.json'), 'utf8')).title).toBe('One');
    s.remove('chat-1');
    expect(s.list().map((c) => c.title)).toEqual(['Two']);
    expect(s.read('chat-1')).toBeNull();
  });

  it('hands back the same parsed chat while the file is unchanged', () => {
    const s = chatStore(dir);
    writeFileSync(path.join(dir, 'chat-1.json'), JSON.stringify(chat('chat-1', 'One')));
    const first = s.list()[0];
    expect(s.list()[0]).toBe(first);
    expect(s.read('chat-1')).toBe(first);
  });

  it('reads a file again after it changed outside the store', () => {
    const s = chatStore(dir);
    const file = path.join(dir, 'chat-1.json');
    writeFileSync(file, JSON.stringify(chat('chat-1', 'One')));
    expect(s.read('chat-1').title).toBe('One');
    writeFileSync(file, JSON.stringify(chat('chat-1', 'Renamed outside')));
    // the same size and a later mtime still counts as a change
    const later = new Date(Date.now() + 5000);
    utimesSync(file, later, later);
    expect(s.read('chat-1').title).toBe('Renamed outside');
  });

  it('drops a chat whose file was deleted or added outside the store', () => {
    const s = chatStore(dir);
    s.write(chat('chat-1', 'One'));
    writeFileSync(path.join(dir, 'chat-2.json'), JSON.stringify(chat('chat-2', 'Two')));
    expect(s.list()).toHaveLength(2);
    rmSync(path.join(dir, 'chat-1.json'));
    expect(s.list().map((c) => c.title)).toEqual(['Two']);
    rmSync(dir, { recursive: true, force: true });
    expect(s.list()).toEqual([]);
  });

  it('shows what is on disk after a write fails, not the change the caller made first', () => {
    const s = chatStore(dir);
    s.write(chat('chat-1', 'One'));
    const c = s.read('chat-1');
    const file = path.join(dir, 'chat-1.json');
    chmodSync(file, 0o444);
    c.turns.push({ q: 'unsaved', a: 'unsaved' });
    expect(() => s.write(c)).toThrow();
    chmodSync(file, 0o644);
    expect(s.read('chat-1').turns).toHaveLength(1);
    expect(s.list()[0].turns).toHaveLength(1);
  });

  it('skips a file that is not valid JSON', () => {
    const s = chatStore(dir);
    writeFileSync(path.join(dir, 'broken.json'), '{');
    s.write(chat('chat-1', 'One'));
    expect(s.list().map((c) => c.title)).toEqual(['One']);
    expect(s.read('broken')).toBeNull();
  });
});
