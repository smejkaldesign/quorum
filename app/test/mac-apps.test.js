// macApps.js: meeting app icons and versions, read with sips and defaults in the background and kept.
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMacApps } from '../macApps.js';

let dir, iconDir, calls;
const PLIST = '<plist><dict><key>CFBundleIconFile</key>\n<string>AppIcon</string></dict></plist>';
const makeApp = (name) => {
  const appPath = path.join(dir, `${name}.app`);
  mkdirSync(path.join(appPath, 'Contents/Resources'), { recursive: true });
  writeFileSync(path.join(appPath, 'Contents/Info.plist'), PLIST);
  writeFileSync(path.join(appPath, 'Contents/Resources/AppIcon.icns'), 'icns');
  return appPath;
};
// sips writes the PNG it was asked for; defaults answers a version
const exec = (bin, args, _opts, cb) => {
  calls.push({ bin, args });
  setTimeout(() => {
    if (bin === '/usr/bin/sips') { writeFileSync(args[args.indexOf('--out') + 1], `png of ${path.basename(args[5])}`); cb(null, ''); }
    else if (bin === '/usr/bin/defaults') cb(null, '6.2.1\n');
    else cb(new Error('unexpected'));
  }, 0);
};

beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'qapps-')); iconDir = path.join(dir, 'icons'); calls = []; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('createMacApps', () => {
  it('converts each installed app icon once and gives null for an app that is not there', async () => {
    const zoom = makeApp('zoom');
    const apps = createMacApps({ iconDir, exec });
    const icons = await apps.icons({ zoom, gone: path.join(dir, 'Gone.app') });
    expect(icons.zoom).toBe(`data:image/png;base64,${Buffer.from('png of AppIcon.icns').toString('base64')}`);
    expect(icons.gone).toBeNull();
    expect(calls.filter((c) => c.bin === '/usr/bin/sips')).toHaveLength(1);
    expect(await apps.icons({ zoom })).toBe(icons);
    expect(calls).toHaveLength(1);
  });

  it('converts again when an update brings an icon with an older time, and removes the old PNG', async () => {
    const zoom = makeApp('zoom');
    await createMacApps({ iconDir, exec }).icons({ zoom });
    const older = new Date(Date.now() - 86400000);
    writeFileSync(path.join(zoom, 'Contents/Resources/AppIcon.icns'), 'icns, version two');
    utimesSync(path.join(zoom, 'Contents/Resources/AppIcon.icns'), older, older);
    await createMacApps({ iconDir, exec }).icons({ zoom });
    expect(calls).toHaveLength(2);
    expect(readdirSync(iconDir)).toHaveLength(1);
  });

  it('reuses the PNG a past launch converted until the app icon changes', async () => {
    const zoom = makeApp('zoom');
    await createMacApps({ iconDir, exec }).icons({ zoom });
    expect(calls).toHaveLength(1);
    await createMacApps({ iconDir, exec }).icons({ zoom });
    expect(calls).toHaveLength(1);
    const later = new Date(Date.now() + 60000);
    utimesSync(path.join(zoom, 'Contents/Resources/AppIcon.icns'), later, later);
    await createMacApps({ iconDir, exec }).icons({ zoom });
    expect(calls).toHaveLength(2);
  });

  it('reads an app version once until its Info.plist changes', async () => {
    const zoom = makeApp('zoom');
    const apps = createMacApps({ iconDir, exec });
    expect(await apps.version(zoom)).toBe('6.2.1');
    expect(await apps.version(zoom)).toBe('6.2.1');
    expect(calls).toEqual([{ bin: '/usr/bin/defaults', args: ['read', `${zoom}/Contents/Info`, 'CFBundleShortVersionString'] }]);
    const later = new Date(Date.now() + 60000);
    utimesSync(path.join(zoom, 'Contents/Info.plist'), later, later);
    await apps.version(zoom);
    expect(calls).toHaveLength(2);
    expect(await apps.version(path.join(dir, 'Gone.app'))).toBeNull();
  });
});
